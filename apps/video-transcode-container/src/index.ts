import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import {
  VideoTranscodeContainerCancelPayloadSchema,
  VideoTranscodeContainerTrackPayloadSchema,
  VideoTranscodeContainerTrackResultSchema,
  VideoTranscodeContainerTranscodePayloadSchema,
  type VideoTranscodeResult,
} from "@repo/contracts/schemas/video-transcode";
import { S3 } from "@repo/services/s3/s3";
import { S3Error } from "@repo/services/s3/s3-errors";
import { VideoPipeline } from "@repo/services/video/video-pipeline";
import { VideoValidator } from "@repo/services/video/video-validator";

import { Cause, Context, Effect, Exit, Fiber, Layer, Stream } from "effect";
import { HttpRouter } from "effect/http";
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
} from "effect/http-api";

type TranscodeState =
  | { status: "IN_PROGRESS"; fiber: Fiber.Fiber<unknown, unknown> }
  | { status: "COMPLETE"; result: VideoTranscodeResult };

type AttemptId = string;
type AssetId = string;
type ExecutionId = string;
type TranscodeKey = `${AssetId}_${AttemptId}_${ExecutionId}`;
type TranscodeMap = Map<TranscodeKey, TranscodeState>;

export class TranscodeStateService extends Context.Service<
  TranscodeStateService,
  { map: TranscodeMap }
>()("TranscodeStateService", {
  make: Effect.gen(function* () {
    return {
      map: new Map(),
    };
  }),
}) {
  static readonly Layer = Layer.effect(this, this.make);
}

const Api = HttpApi.make("api").add(
  HttpApiGroup.make("transcode").add(
    HttpApiEndpoint.post("transcode", "/transcode", {
      payload: VideoTranscodeContainerTranscodePayloadSchema,
    }),
    HttpApiEndpoint.post("track", "/track", {
      payload: VideoTranscodeContainerTrackPayloadSchema,
      success: VideoTranscodeContainerTrackResultSchema,
    }),
    HttpApiEndpoint.post("cancel", "/cancel", {
      payload: VideoTranscodeContainerCancelPayloadSchema,
    }),
  ),
);

const ApiLayer = HttpApiBuilder.group(
  Api,
  "transcode",
  Effect.fn(function* (handlers) {
    const pipeline = yield* VideoPipeline;
    const transcodeStateService = yield* TranscodeStateService;
    return handlers.handleAll({
      transcode: Effect.fn(function* ({ payload }) {
        const key =
          `${payload.assetId}_${payload.attemptId}_${payload.executionId}` as const;
        const exists = transcodeStateService.map.has(key);

        if (exists) return;

        // start the background transcode
        const fiber = yield* Effect.forkDetach(
          pipeline.processVideo({
            metadata: payload.metadata,
            assetId: payload.assetId,
            attemptId: payload.attemptId,
            url: payload.url,
          }),
        );

        transcodeStateService.map.set(key, {
          status: "IN_PROGRESS",
          fiber: fiber,
        });

        fiber.addObserver((exit) => {
          if (Exit.isSuccess(exit)) {
            transcodeStateService.map.set(key, {
              status: "COMPLETE",
              result: {
                success: true,
                values: exit.value,
              },
            });
          } else if (Cause.hasInterruptsOnly(exit.cause)) {
            transcodeStateService.map.set(key, {
              status: "COMPLETE",
              result: {
                success: false,
                reason: "Cancelled",
                retryable: false,
              },
            });
          } else {
            transcodeStateService.map.set(key, {
              status: "COMPLETE",
              result: {
                success: false,
                reason: Cause.pretty(exit.cause),
                retryable: Cause.hasDies(exit.cause),
              },
            });
          }
        });
        return;
      }),
      track: Effect.fn(function* ({ payload }) {
        const key =
          `${payload.assetId}_${payload.attemptId}_${payload.executionId}` as const;
        const state = transcodeStateService.map.get(key);

        if (!state) {
          return { status: "not-found" };
        }

        switch (state.status) {
          case "COMPLETE":
            return { status: "completed", result: state.result };
          case "IN_PROGRESS":
            return { status: "running" };
        }
      }),
      cancel: Effect.fn(function* ({ payload }) {
        const key =
          `${payload.assetId}_${payload.attemptId}_${payload.executionId}` as const;
        const state = transcodeStateService.map.get(key);
        if (!state) return;

        if (state.status === "IN_PROGRESS") {
          yield* Fiber.interrupt(state.fiber);
        }
        return;
      }),
    });
  }),
);

const S3Layer = Layer.succeed(S3, {
  getPresignedUrl: () => Effect.die("Not implemented"),
  deleteFile: () => Effect.die("Not implemented"),
  getFile: () => Stream.die("Not implemented"),
  uploadFile: Effect.fn(function* <E, R>({
    bucket,
    file,
    key,
    size,
  }: {
    key: string;
    file: Stream.Stream<Uint8Array, E, R> | Uint8Array;
    bucket: string;
    size?: bigint;
  }) {
    const readableStream = yield* Stream.toReadableStreamEffect(
      Stream.isStream(file) ? file : Stream.fromArray([file]),
    );
    yield* Effect.tryPromise({
      try: async () => {
        const res = await fetch(`http://r2.put/${key}`, {
          method: "PUT",
          body: readableStream,
          headers: { "content-length": String(size) },
        });
        if (!res.ok) {
          throw new Error(`R2 upload failed ${res.status}`);
        }
      },
      catch: (e) => new S3Error({ cause: e, message: "S3Error" }),
    });
  }),
});

const ServerLayer = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(ApiLayer),
  Layer.provide(VideoValidator.Layer),
  Layer.provide(VideoPipeline.Layer),
  Layer.provide(S3Layer),
  HttpRouter.serve,
  Layer.provide(BunHttpServer.layer({ port: 8080 })),
  Layer.provide(TranscodeStateService.Layer),
);

Layer.launch(ServerLayer).pipe(BunRuntime.runMain);
