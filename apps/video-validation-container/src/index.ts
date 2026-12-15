import { BunHttpServer, BunRuntime } from '@effect/platform-bun';
import {
  VideoValidateContainerValidatePayloadSchema,
  VideoValidateResultSchema,
  type VideoValidateResult,
} from '@repo/contracts/schemas/video-validate';
import { VideoValidator } from '@repo/services/video/video-validator';
import { Effect, Layer } from 'effect';
import { HttpRouter } from 'effect/http';
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
} from 'effect/http-api';

const Api = HttpApi.make('api').add(
  HttpApiGroup.make('validate').add(
    HttpApiEndpoint.post('validate', '/validate', {
      payload: VideoValidateContainerValidatePayloadSchema,
      success: VideoValidateResultSchema,
      error: HttpApiError.InternalServerError,
    }),
  ),
);

const ApiLayer = HttpApiBuilder.group(
  Api,
  'validate',
  Effect.fn(function* (handlers) {
    const validator = yield* VideoValidator;
    return handlers.handleAll({
      validate: Effect.fn('api.validate')(
        function* ({ payload }) {
          return yield* validator.validateVideo(payload.url).pipe(
            Effect.map((metadata) => ({ valid: true, metadata }) satisfies VideoValidateResult),
            Effect.catchTag('VideoValidationError', (cause) =>
              Effect.succeed({ valid: false, reason: cause.message } satisfies VideoValidateResult),
            ),
          );
        },
        Effect.tapError((cause) => Effect.logError('Error in validate :', cause)),
        Effect.catch(() => new HttpApiError.InternalServerError()),
      ),
    });
  }),
);

const ServerLayer = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(ApiLayer),
  Layer.provide(VideoValidator.Layer),
  HttpRouter.serve,
  Layer.provide(BunHttpServer.layer({ port: 8080 })),
);

Layer.launch(ServerLayer).pipe(BunRuntime.runMain);
