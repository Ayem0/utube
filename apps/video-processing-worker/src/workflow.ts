import * as Cloudflare from "@alchemy.run/cloudflare";
import { VideoTranscodeDO, VideoValidationDO } from "@repo/infra/dos";
import { Hyperdrive } from "@repo/infra/ressources";
import {
  VideoProcessingResultDeferred,
  VideoProcessingWorkflow,
  VideoProcessingWorkflowError,
  WithWorkflowError,
} from "@repo/infra/workflows";
import { AssetRepository } from "@repo/services/asset/asset-repository";
import { DB, DBConfig } from "@repo/services/db/db";
import { VideoPlaybackRepository } from "@repo/services/video/video-playback-repository";
import { VideoProcessingAttemptRepository } from "@repo/services/video/video-processing-attempt-repository";
import { VideoRepository } from "@repo/services/video/video-repository";

import { VideoValidateResultSchema } from "@repo/contracts/schemas/video-validate";

import { type VideoTranscodeResult } from "@repo/contracts/schemas/video-transcode";
import * as Worfklows from "alchemy/Workflows";
import { Duration, Effect, Layer, Option, Schedule, Schema } from "effect";
import { Activity, DurableClock, type DurableDeferred } from "effect/workflow";
import VideoTranscodeDOLive from "./dos/video-transcode-do";
import VideoValidationDOLive from "./dos/video-validation-do";

const MAX_ATTEMPTS = 3;

export const waitForEvent = <T = unknown>(
  name: string,
  options: Cloudflare.Workflows.WorkflowWaitForEventOptions,
) =>
  Effect.gen(function* () {
    const step = yield* Effect.serviceOption(Cloudflare.Workflows.WorkflowStep);

    if (Option.isNone(step)) {
      return yield* Effect.die(
        new Error("waitForEvent requires the Cloudflare NativeEngine runtime"),
      );
    }

    return yield* step.value.waitForEvent<T>(name, options);
  });

export const awaitWithTimeout = <
  S extends Schema.Constraint,
  E extends Schema.Constraint,
>(
  deferred: DurableDeferred.DurableDeferred<S, E>,
  timeout: Cloudflare.Workflows.WorkflowWaitForEventOptions["timeout"],
) => {
  const codec = Schema.toCodecJson(
    Schema.Exit(deferred.successSchema, deferred.errorSchema, Schema.Defect()),
  );

  return waitForEvent<unknown>(deferred.name, {
    type: deferred.name,
    timeout,
  }).pipe(
    Effect.flatMap(({ payload }) =>
      typeof payload === "string"
        ? Schema.decodeUnknownEffect(Schema.fromJsonString(codec))(payload)
        : Schema.decodeUnknownEffect(codec)(payload),
    ),
    Effect.flatMap((exit) => exit),
  );
};

const isTimeoutError = (defect: unknown) => {
  if (defect instanceof Error) {
    return (
      defect.name === "WorkflowTimeoutError" ||
      defect.message.startsWith("WorkflowTimeoutError:") ||
      /^Execution timed out after \d+ms$/.test(defect.message)
    );
  }
  return false;
};
export const VideoProcessingWorkflowLive = Worfklows.layer(
  VideoProcessingWorkflow,
  Effect.gen(function* () {
    const videoTranscodeDO = yield* VideoTranscodeDO;
    const videoValidationDO = yield* VideoValidationDO;
    const hd = yield* Cloudflare.Hyperdrive.Connect(Hyperdrive);
    const DBConfigLive = Layer.effect(
      DBConfig,
      hd.connectionString.pipe(Effect.map((url) => ({ url }))),
    );

    const LayerLive = Layer.provideMerge(
      Layer.mergeAll(
        AssetRepository.Layer,
        VideoPlaybackRepository.Layer,
        VideoProcessingAttemptRepository.Layer,
        VideoRepository.Layer,
      ),
      Layer.provideMerge(DB.Layer, DBConfigLive),
    );

    return Effect.fn(function* (
      { workflowKey, assetId }: { workflowKey: string; assetId: string },
      executionId: string,
    ) {
      // Update asset to validating
      const assetKey = yield* Activity.make({
        name: `asset-validating-${workflowKey}`,
        error: VideoProcessingWorkflowError,
        success: Schema.String,
        execute: Effect.gen(function* () {
          const assetRepo = yield* AssetRepository;
          const asset = yield* assetRepo.updateAssetStatus({
            id: assetId,
            status: "validating",
          });
          return asset.key;
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("10 seconds"),
          }),
          Effect.provide(LayerLive),
          WithWorkflowError("asset-validating"),
        ),
      });

      // Validate the video
      const validation = yield* Activity.make({
        name: `validate-video-${workflowKey}`,
        success: VideoValidateResultSchema,
        error: VideoProcessingWorkflowError,
        execute: Effect.gen(function* () {
          return yield* videoValidationDO.getByName(assetId).validate(assetKey);
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("10 seconds"),
          }),
          Effect.provide(LayerLive),
          WithWorkflowError("validate-video"),
          Effect.tapError((err) => Effect.logError(err)),
        ),
      });

      // Invalid file, mark asset failed and return
      if (!validation.valid) {
        yield* Activity.make({
          name: `asset-failed-${workflowKey}`,
          error: VideoProcessingWorkflowError,
          execute: Effect.gen(function* () {
            const assetRepo = yield* AssetRepository;
            yield* assetRepo.updateAssetStatus({
              id: assetId,
              status: "failed",
            });
          }).pipe(
            Effect.retry({
              times: 2,
              schedule: Schedule.exponential("10 seconds"),
            }),
            Effect.provide(LayerLive),
            WithWorkflowError("asset-failed"),
          ),
        });

        return;
      }

      yield* Activity.make({
        name: `asset-processing-${workflowKey}`,
        error: VideoProcessingWorkflowError,
        execute: Effect.gen(function* () {
          const assetRepo = yield* AssetRepository;
          yield* assetRepo.updateAssetStatus({
            id: assetId,
            status: "processing",
          });
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("10 seconds"),
          }),
          Effect.provide(LayerLive),
          WithWorkflowError("asset-processing"),
        ),
      });

      // cloudflare container max inactivityTimeout is 6 hours
      const cfMax = 60 * 60 * 6;
      // TODO later use video metadata codec... to calculate an accurate timeout
      const waitTimeoutSeconds = Math.min(
        cfMax,
        Math.max(60 * 5, validation.metadata.format.duration * 2),
      );

      for (
        let attemptNumber = 1;
        attemptNumber <= MAX_ATTEMPTS;
        attemptNumber++
      ) {
        const attemptKey = `${workflowKey}-${attemptNumber}`;

        // Create or get the video processing attempt row
        const attemptId = yield* Activity.make({
          name: `create-video-processing-attempt-${attemptKey}`,
          success: Schema.String,
          error: VideoProcessingWorkflowError,
          execute: Effect.gen(function* () {
            const attemptRepo = yield* VideoProcessingAttemptRepository;
            const attempt = yield* attemptRepo.getOrCreate({
              assetId: assetId,
              attemptNumber,
              executionId,
            });
            return attempt.id;
          }).pipe(
            Effect.retry({
              times: 2,
              schedule: Schedule.exponential("10 seconds"),
            }),
            Effect.provide(LayerLive),
            WithWorkflowError("create-video-processing-attempt"),
          ),
        });

        const doInstance = videoTranscodeDO.getByName(attemptId);

        // Start transcode
        yield* Activity.make({
          name: `start-transcode-${attemptKey}`,
          error: VideoProcessingWorkflowError,
          execute: Effect.gen(function* () {
            yield* doInstance.transcode({
              assetId,
              assetKey,
              executionId,
              attemptId,
              metadata: validation.metadata,
              deadlineAt: waitTimeoutSeconds * 1000 + Date.now(),
            });
          }).pipe(WithWorkflowError("start-transcode")),
        });

        const result = yield* awaitWithTimeout(
          VideoProcessingResultDeferred(attemptId),
          `${waitTimeoutSeconds} seconds`,
        ).pipe(
          Effect.catchDefect((defect) =>
            isTimeoutError(defect)
              ? Effect.succeed({
                  success: false,
                  reason: "TIMEOUT",
                  retryable: true,
                } satisfies VideoTranscodeResult)
              : Effect.die(defect),
          ),
          WithWorkflowError("wait-for-transcode-result"),
        );

        yield* Effect.log("Transcode result:", result);

        if (result.success) {
          yield* Activity.make({
            name: `transcode-success-${attemptKey}`,
            error: VideoProcessingWorkflowError,
            execute: Effect.gen(function* () {
              const db = yield* DB;
              const attemptRepo = yield* VideoProcessingAttemptRepository;
              const playbackRepo = yield* VideoPlaybackRepository;
              const videoRepo = yield* VideoRepository;
              const assetRepo = yield* AssetRepository;
              yield* db.withTransaction(
                Effect.gen(function* () {
                  yield* attemptRepo.update({
                    id: attemptId,
                    values: {
                      status: "succeeded",
                      completedAt: new Date(),
                    },
                  });

                  yield* assetRepo.updateAssetStatus({
                    id: assetId,
                    status: "ready",
                  });

                  const playback = yield* playbackRepo.getOrCreate({
                    attemptId,
                    dashManifestKey: result.values.dashManifestKey,
                    hlsMasterKey: result.values.hlsMasterKey,
                    renditions: result.values.renditions,
                    storyboardKey: result.values.storyboardKey,
                  });

                  yield* videoRepo.setPlaybackIdByAssetId({
                    assetId,
                    playbackId: playback.id,
                  });
                }),
              );
            }).pipe(
              Effect.retry({
                times: 2,
                schedule: Schedule.exponential("10 seconds"),
              }),
              Effect.provide(LayerLive),
              WithWorkflowError("transcode-success"),
            ),
          });

          return;
        }

        // set attempt to failed
        yield* Activity.make({
          name: `transcode-failed-${attemptKey}`,
          error: VideoProcessingWorkflowError,
          execute: Effect.gen(function* () {
            const attemptRepo = yield* VideoProcessingAttemptRepository;
            yield* attemptRepo.update({
              id: attemptId,
              values: {
                status: "failed",
                completedAt: new Date(),
                retryable: result.retryable,
                failureMessage: result.reason,
              },
            });
          }).pipe(
            Effect.retry({
              times: 2,
              schedule: Schedule.exponential("10 seconds"),
            }),
            Effect.provide(LayerLive),
            WithWorkflowError("transcode-failed"),
          ),
        });

        if (!result.retryable || attemptNumber === MAX_ATTEMPTS) {
          break;
        }

        yield* DurableClock.sleep({
          name: `wait-before-retry-${attemptId}`,
          duration: Duration.seconds(5 * 2 ** (attemptNumber - 1)),
          inMemoryThreshold: 0,
        });
      }

      // set asset status to failed
      yield* Activity.make({
        name: `asset-failed-${workflowKey}`,
        error: VideoProcessingWorkflowError,
        execute: Effect.gen(function* () {
          const assetRepo = yield* AssetRepository;
          yield* assetRepo.updateAssetStatus({
            id: assetId,
            status: "failed",
          });
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("10 seconds"),
          }),
          Effect.provide(LayerLive),
          WithWorkflowError("asset-failed"),
        ),
      });
    });
  }).pipe(Effect.provide(Cloudflare.Hyperdrive.ConnectBinding)),
).pipe(Layer.provide([VideoValidationDOLive, VideoTranscodeDOLive]));
