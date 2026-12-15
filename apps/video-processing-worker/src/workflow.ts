import * as Cloudflare from '@alchemy.run/cloudflare';
import type { VideoProcessingResult } from '@repo/contracts/schemas/video-processing';
import { VideoValidateResultSchema } from '@repo/contracts/schemas/video-validate';
import { VideoProcessingDO, VideoValidationDO } from '@repo/infra/dos';
import { Hyperdrive } from '@repo/infra/ressources';
import { WSDO, WSWorker } from '@repo/infra/workers';
import {
  VideoProcessingResultDeferred,
  VideoProcessingWorkflow,
  VideoProcessingWorkflowError,
  WithWorkflowError,
} from '@repo/infra/workflows';
import { DBConfig } from '@repo/services/db/db';
import * as Workflows from 'alchemy/Workflows';
import { Duration, Effect, Layer, Option, Schedule, Schema } from 'effect';
import { Activity, DurableClock, type DurableDeferred } from 'effect/workflow';
import VideoProcessingDOLayer from './dos/video-processing-do';
import VideoValidationDOLayer from './dos/video-validation-do';
import { failValidation, finishAttempt, startAttempt, startValidation } from './processing-state';

const MAX_ATTEMPTS = 3;
const retryOptions = {
  times: 2,
  schedule: Schedule.exponential('10 seconds'),
};

export const waitForEvent = <T = unknown>(
  name: string,
  options: Cloudflare.Workflows.WorkflowWaitForEventOptions,
) =>
  Effect.gen(function* () {
    const step = yield* Effect.serviceOption(Cloudflare.Workflows.WorkflowStep);

    if (Option.isNone(step)) {
      return yield* Effect.die(
        new Error('waitForEvent requires the Cloudflare NativeEngine runtime'),
      );
    }

    return yield* step.value.waitForEvent<T>(name, options);
  });

export const awaitWithTimeout = <S extends Schema.Constraint, E extends Schema.Constraint>(
  deferred: DurableDeferred.DurableDeferred<S, E>,
  timeout: Cloudflare.Workflows.WorkflowWaitForEventOptions['timeout'],
) => {
  const codec = Schema.toCodecJson(
    Schema.Exit(deferred.successSchema, deferred.errorSchema, Schema.Defect()),
  );

  return waitForEvent<unknown>(deferred.name, {
    type: deferred.name,
    timeout,
  }).pipe(
    Effect.flatMap(({ payload }) =>
      typeof payload === 'string'
        ? Schema.decodeEffect(Schema.fromJsonString(codec))(payload)
        : Schema.decodeUnknownEffect(codec)(payload),
    ),
    Effect.flatten,
  );
};

const isTimeoutError = (defect: unknown) => {
  if (defect instanceof Error) {
    return (
      defect.name === 'WorkflowTimeoutError' ||
      defect.message.startsWith('WorkflowTimeoutError:') ||
      /^Execution timed out after \d+ms$/.test(defect.message)
    );
  }
  return false;
};

export const VideoProcessingWorkflowLayer = Workflows.layer(
  VideoProcessingWorkflow,
  Effect.gen(function* () {
    const videoProcessingDO = yield* VideoProcessingDO;
    const videoValidationDO = yield* VideoValidationDO;
    const wsDO = yield* WSDO.from(WSWorker);
    const hd = yield* Cloudflare.Hyperdrive.Connect(Hyperdrive);
    const DBConfigLive = Layer.effect(
      DBConfig,
      hd.connectionString.pipe(Effect.map((url) => ({ url }))),
    );

    return Effect.fn(function* (
      { workflowKey, assetId }: { workflowKey: string; assetId: string },
      executionId: string,
    ) {
      const notify = (params: { userId: string; channelId: string; videoId: string }) =>
        Effect.suspend(() =>
          wsDO.getByName(params.userId).send({
            type: 'video.upload.updated',
            channelId: params.channelId,
            videoId: params.videoId,
          }),
        ).pipe(Effect.timeout('3 seconds'), Effect.ignoreCause({ log: 'Warn' }));

      const context = yield* Activity.make({
        name: `start-validation-${workflowKey}`,
        error: VideoProcessingWorkflowError,
        success: Schema.Struct({
          assetKey: Schema.String,
          userId: Schema.String,
          channelId: Schema.String,
          videoId: Schema.String,
          active: Schema.Boolean,
        }),
        execute: startValidation(assetId).pipe(
          Effect.retry(retryOptions),
          Effect.tap(notify),
          Effect.provide(DBConfigLive),
        ),
      });
      if (!context.active) return;

      const { assetKey } = context;
      const notifyUpdate = notify(context);

      // Validate the video
      const validation = yield* Activity.make({
        name: `validate-video-${workflowKey}`,
        success: VideoValidateResultSchema,
        error: VideoProcessingWorkflowError,
        execute: Effect.suspend(() => videoValidationDO.getByName(assetId).validate(assetKey)).pipe(
          Effect.retry(retryOptions),
          WithWorkflowError('validate-video'),
          Effect.tapError((err) => Effect.logError(err)),
        ),
      });

      // Invalid file, mark asset failed, notify and return
      if (!validation.valid) {
        yield* Activity.make({
          name: `asset-validation-failed-${workflowKey}`,
          error: VideoProcessingWorkflowError,
          execute: failValidation(assetId).pipe(
            Effect.retry(retryOptions),
            Effect.tap(notifyUpdate),
            Effect.provide(DBConfigLive),
          ),
        });

        return;
      }

      // cloudflare container max inactivityTimeout is 6 hours
      const cfMax = 60 * 60 * 6;
      // TODO later use video metadata codec... to calculate an accurate timeout
      const waitTimeoutSeconds = Math.min(
        cfMax,
        Math.max(60 * 5, validation.metadata.format.duration * 2),
      );

      for (let attemptNumber = 1; attemptNumber <= MAX_ATTEMPTS; attemptNumber++) {
        const attemptKey = `${workflowKey}-${attemptNumber}`;

        const attempt = yield* Activity.make({
          name: `start-attempt-${attemptKey}`,
          success: Schema.Union([
            Schema.Struct({ action: Schema.Literal('run'), attemptId: Schema.String }),
            Schema.Struct({ action: Schema.Literal('skip') }),
            Schema.Struct({ action: Schema.Literal('stop') }),
          ]),
          error: VideoProcessingWorkflowError,
          execute: startAttempt({ assetId, attemptNumber, executionId }).pipe(
            Effect.retry(retryOptions),
            Effect.tap(notifyUpdate),
            Effect.provide(DBConfigLive),
          ),
        });
        if (attempt.action === 'stop') return;
        if (attempt.action === 'skip') continue;

        const { attemptId } = attempt;
        yield* Activity.make({
          name: `start-transcode-${attemptKey}`,
          error: VideoProcessingWorkflowError,
          execute: Effect.suspend(() =>
            videoProcessingDO.getByName(attemptId).process({
              assetId,
              assetKey,
              executionId,
              attemptId,
              metadata: validation.metadata,
              deadlineAt: waitTimeoutSeconds * 1000 + Date.now(),
            }),
          ).pipe(Effect.retry(retryOptions), WithWorkflowError('start-processing')),
        });

        const result = yield* awaitWithTimeout(
          VideoProcessingResultDeferred(attemptId),
          `${waitTimeoutSeconds} seconds`,
        ).pipe(
          Effect.catchDefect((defect) =>
            isTimeoutError(defect)
              ? Effect.succeed({
                  success: false,
                  reason: 'TIMEOUT',
                  retryable: true,
                } satisfies VideoProcessingResult)
              : Effect.die(defect),
          ),
          WithWorkflowError('wait-for-processing-result'),
        );

        const shouldRetry = yield* Activity.make({
          name: `finish-attempt-${attemptKey}`,
          success: Schema.Boolean,
          error: VideoProcessingWorkflowError,
          execute: finishAttempt({
            assetId,
            attemptId,
            result,
            lastAttempt: attemptNumber === MAX_ATTEMPTS,
          }).pipe(
            Effect.retry(retryOptions),
            Effect.tap(notifyUpdate),
            Effect.provide(DBConfigLive),
          ),
        });
        if (!shouldRetry) return;

        yield* DurableClock.sleep({
          name: `wait-before-retry-${attemptId}`,
          duration: Duration.seconds(5 * 2 ** (attemptNumber - 1)),
          inMemoryThreshold: 0,
        });
      }
    });
  }).pipe(Effect.provide(Cloudflare.Hyperdrive.ConnectBinding)),
).pipe(Layer.provide([VideoValidationDOLayer, VideoProcessingDOLayer]));
