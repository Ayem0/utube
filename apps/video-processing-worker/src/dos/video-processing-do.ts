import * as Cloudflare from '@alchemy.run/cloudflare';
import type { VideoMetadataValidated } from '@repo/domain/video/video-metadata';
import {
  VideoProcessingContainerTrackPayloadSchema,
  VideoProcessingContainerTrackResultSchema,
  VideoProcessingContainerProcessPayloadSchema,
} from '@repo/contracts/schemas/video-processing';
import type { VideoProcessingResult } from '@repo/contracts/schemas/video-processing';
import { VideoProcessingContainer } from '@repo/infra/containers';
import { VideoProcessingDO } from '@repo/infra/dos';
import { UploadsBucket, VideosBucket } from '@repo/infra/ressources';
import {
  VideoProcessingResultDeferred,
  VideoProcessingWorkflow,
} from '@repo/infra/workflows';
import * as Alchemy from 'alchemy';
import { Cause, Clock, Duration, Effect, Schedule, Stream } from 'effect';
import {
  HttpBody,
  HttpClientRequest,
  HttpClientResponse,
  HttpServerRequest,
  HttpServerResponse,
} from 'effect/http';
import { DurableDeferred, WorkflowEngine } from 'effect/workflow';

const STORAGE_KEY = 'attempt';

type State = {
  assetId: string;
  attemptId: string;
  executionId: string;
  assetKey: string;
  metadata: VideoMetadataValidated;
  deadlineAt: number;
  revision: number;
} & (
  | {
      status: 'COMPLETED';
      result: VideoProcessingResult;
    }
  | {
      status: 'DELIVERED';
      result: VideoProcessingResult;
    }
  | {
      status: 'CANCELLING';
    }
  | {
      status: 'RUNNING';
    }
  | {
      status: 'STARTING';
    }
);

const VideoProcessingDOLayer = VideoProcessingDO.make(
  Effect.gen(function* () {
    const container = yield* VideoProcessingContainer;
    const state = yield* Cloudflare.DurableObjectState;
    const env = yield* Cloudflare.WorkerEnvironment;
    const uploadsBucket = yield* Cloudflare.R2.ReadBucket(UploadsBucket);
    const videosBucket = yield* Cloudflare.R2.WriteBucket(VideosBucket);
    const workflowEngine = yield* WorkflowEngine.WorkflowEngine;

    return Effect.gen(function* () {
      const self = Cloudflare.fromCloudflareFetcher(
        env.VideoProcessingDO.get(state.id),
      );
      const { fetch } = yield* container.getTcpPort(8080);

      const getState = state.storage.get<State>(STORAGE_KEY);
      const putState = (value: State) => state.storage.put(STORAGE_KEY, value);

      const completeJob = Effect.fn(function* (
        state: Extract<
          State,
          { status: 'RUNNING' | 'STARTING' | 'CANCELLING' }
        >,
        result: VideoProcessingResult,
      ) {
        yield* Effect.log(
          'Complete job sucess:',
          result.success,
          result.success ? result.values : result.reason,
        );
        return yield* transition({
          expectedRevision: state.revision,
          after: 0,
          newState: { ...state, status: 'COMPLETED', result },
        });
      });

      const reconcile = Effect.fn(function* () {
        const state = yield* getState;
        if (!state) return;

        if (state.status === 'RUNNING' || state.status === 'STARTING') {
          const now = yield* Clock.currentTimeMillis;
          if (now > state.deadlineAt) {
            return yield* completeJob(state, {
              success: false,
              reason: 'TIMEOUT',
              retryable: true,
            });
          }
        }

        switch (state.status) {
          case 'STARTING':
            return yield* reconcileStarting(state, transition);
          case 'RUNNING':
            return yield* reconcileRunning(state, transition);
          case 'CANCELLING':
            return yield* reconcileCancelling(state);
          case 'COMPLETED':
            return yield* reconcileCompleted(state, transition);
          case 'DELIVERED':
            return yield* reconcileDelivered();
        }
      });

      // definition to avoid type inference loop because its recursive
      // {} to avoid unknow by default
      let reconcileCb: Alchemy.Callback<{}>;
      reconcileCb = yield* Alchemy.makeCallback('reconcile', reconcile);

      const transition = Effect.fn(function* ({
        expectedRevision,
        after,
        newState,
      }: {
        expectedRevision: number;
        newState: State;
        after: Duration.Input;
      }) {
        yield* state.storage.transaction(
          Effect.gen(function* () {
            const current = yield* getState;
            if (!current || current.revision !== expectedRevision) {
              return;
            }
            const revision = current.revision + 1;
            yield* putState({ ...newState, revision });
            const now = yield* Clock.currentTimeMillis;

            const active =
              newState.status === 'RUNNING' || newState.status === 'STARTING';

            const nextAt = Duration.toMillis(after) + now;
            yield* reconcileCb.schedule('job', {
              at: active ? Math.min(newState.deadlineAt, nextAt) : nextAt,
              progress: revision,
              payload: {},
            });
          }),
        );
      });

      type TransitionFn = typeof transition;

      const reconcileStarting = Effect.fn(function* (
        state: Extract<State, { status: 'STARTING' }>,
        transitionFn: TransitionFn,
      ) {
        yield* container.interceptAllOutboundHttp(self);
        yield* container.start({ enableInternet: false });
        const body = yield* HttpBody.jsonSchema(
          VideoProcessingContainerProcessPayloadSchema,
        )({
          assetId: state.assetId,
          attemptId: state.attemptId,
          executionId: state.executionId,
          metadata: state.metadata,
          url: `http://r2.get/${state.assetKey}`,
        });

        yield* fetch(
          HttpClientRequest.post('http://container/process', { body }),
        ).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.timeout('10 seconds'),
          Effect.tapCause((cause) =>
            Effect.logError('Transcode request failed', {
              isDefect: Cause.hasDies(cause),
              isInterrupted: Cause.hasInterruptsOnly(cause),
              cause: Cause.pretty(cause),
            }),
          ),
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential('5 seconds'),
          }),
        );

        yield* transitionFn({
          expectedRevision: state.revision,
          after: '1 minute',
          newState: { ...state, status: 'RUNNING' },
        });
      });

      const reconcileRunning = Effect.fn(function* (
        state: State & { status: 'RUNNING' },
        transitionFn: TransitionFn,
      ) {
        const running = yield* container.running;
        if (!running) {
          return yield* completeJob(state, {
            success: false,
            reason: 'Container stopped',
            retryable: true,
          });
        }

        const body = yield* HttpBody.jsonSchema(
          VideoProcessingContainerTrackPayloadSchema,
        )({
          attemptId: state.attemptId,
          assetId: state.assetId,
          executionId: state.executionId,
        });
        const trackResponse = yield* fetch(
          HttpClientRequest.post('http://container/track', { body }),
        ).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(
            HttpClientResponse.schemaBodyJson(
              VideoProcessingContainerTrackResultSchema,
            ),
          ),
          Effect.timeout('10 seconds'),
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential('5 seconds'),
          }),
        );

        switch (trackResponse.status) {
          case 'not-found':
            return yield* completeJob(state, {
              reason: 'Container lost the transcoding',
              success: false,
              retryable: true,
            });
          case 'completed':
            return yield* completeJob(state, trackResponse.result);
          case 'running':
            return yield* transitionFn({
              expectedRevision: state.revision,
              newState: state,
              after: '1 minute',
            });
        }
      });

      const reconcileCancelling = Effect.fn(function* (
        state: State & { status: 'CANCELLING' },
      ) {
        yield* completeJob(state, {
          success: false,
          reason: 'Canceled',
          retryable: false,
        });
      });

      const reconcileCompleted = Effect.fn(
        function* (
          state: State & { status: 'COMPLETED' },
          transitionFn: TransitionFn,
        ) {
          yield* Effect.log('Completed');
          const deferred = VideoProcessingResultDeferred(state.attemptId);
          const token = DurableDeferred.tokenFromExecutionId(deferred, {
            workflow: VideoProcessingWorkflow,
            executionId: state.executionId,
          });

          yield* DurableDeferred.succeed(deferred, {
            token,
            value: state.result,
          });

          yield* Effect.log('Notified workflow');

          yield* transitionFn({
            expectedRevision: state.revision,
            newState: { ...state, status: 'DELIVERED' },
            after: 0,
          });
        },
        Effect.provideService(WorkflowEngine.WorkflowEngine, workflowEngine),
      );

      const reconcileDelivered = Effect.fn(function* () {
        yield* Effect.log('Delivered');
        if (yield* container.running) {
          yield* container.destroy();
        }
      });

      return {
        fetch: Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const { hostname, pathname } = new URL(request.originalUrl);

          switch (hostname) {
            case 'r2.get': {
              const key = pathname.slice(1);
              const rangeHeader = request.headers['range'];
              const obj = yield* uploadsBucket.get(key, {
                range: rangeHeader
                  ? new Headers({ range: rangeHeader })
                  : undefined,
              });

              if (!obj) return HttpServerResponse.empty({ status: 404 });

              const headers: Record<string, string> = {
                'accept-ranges': 'bytes',
                'content-type':
                  obj.httpMetadata?.contentType ?? 'application/octet-stream',
                etag: obj.httpEtag,
              };

              let status = 200;
              let contentLength = obj.size;

              const range = obj.range;

              if (
                range &&
                'offset' in range &&
                typeof range.offset === 'number' &&
                typeof range.length === 'number' &&
                range.length > 0 &&
                range.length < obj.size
              ) {
                const start = range.offset;
                const end = start + range.length - 1;

                status = 206;
                contentLength = range.length;

                headers['content-range'] = `bytes ${start}-${end}/${obj.size}`;
              }

              // Prefer the native R2 stream.
              if (obj.readable) {
                return HttpServerResponse.raw(obj.readable, {
                  status,
                  headers,
                  contentLength,
                });
              }

              // Preserve Content-Length when using an Effect Stream.
              const { readable, writable } = new FixedLengthStream(
                contentLength,
              );

              void Stream.toReadableStream(obj.body)
                .pipeTo(writable)
                .catch(() => {
                  // Pipe failures propagate to the readable stream.
                });

              return HttpServerResponse.raw(readable, {
                status,
                headers,
                contentLength,
              });
            }
            case 'r2.put': {
              yield* videosBucket.put(pathname.substring(1), request.stream, {
                contentLength: Number(request.headers['content-length']),
              }); // remove first "/" from "/:videoId/..."
              return HttpServerResponse.empty();
            }
            default:
              return HttpServerResponse.empty({ status: 404 });
          }
        }),
        cancel: Effect.fn(function* () {
          yield* state.storage.transaction(
            Effect.gen(function* () {
              const current = yield* getState;
              if (
                !current ||
                current.status === 'COMPLETED' ||
                current.status === 'DELIVERED' ||
                current.status === 'CANCELLING'
              ) {
                return;
              }

              yield* putState({
                ...current,
                revision: current.revision + 1,
                status: 'CANCELLING',
              });
              yield* reconcileCb.schedule('job', {
                after: 0,
                progress: current.revision + 1,
                payload: {},
              });
            }),
          );
        }),

        process: Effect.fn(function* ({
          executionId,
          assetId,
          assetKey,
          attemptId,
          metadata,
          deadlineAt,
        }: {
          assetKey: string;
          metadata: VideoMetadataValidated;
          attemptId: string;
          executionId: string;
          assetId: string;
          deadlineAt: number;
        }) {
          return yield* state.storage.transaction(
            Effect.gen(function* () {
              const current = yield* getState;

              if (current) return { started: true };

              yield* putState({
                assetId,
                attemptId,
                deadlineAt,
                metadata,
                executionId,
                assetKey,
                revision: 0,
                status: 'STARTING',
              });
              yield* reconcileCb.schedule('job', {
                after: 0,
                payload: {},
                progress: 0,
              });

              return { started: true };
            }),
          );
        }),
      };
    });
  }).pipe(
    Effect.provide([
      Cloudflare.R2.ReadBucketBinding,
      Cloudflare.R2.WriteBucketBinding,
      Cloudflare.Workflows.NativeEngine,
    ]),
  ),
);

export default VideoProcessingDOLayer;
