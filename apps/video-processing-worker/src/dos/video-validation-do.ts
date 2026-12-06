import * as Cloudflare from "@alchemy.run/cloudflare";
import {
  VideoValidateContainerValidatePayloadSchema,
  VideoValidateResultSchema,
} from "@repo/contracts/schemas/video-validate";
import { VideoValidationContainer } from "@repo/infra/containers";
import { VideoValidationDO } from "@repo/infra/dos";
import { UploadsBucket } from "@repo/infra/ressources";
import { Effect, Stream } from "effect";
import {
  HttpBody,
  HttpClientRequest,
  HttpClientResponse,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

const VideoValidationDOLive = VideoValidationDO.make(
  Effect.gen(function* () {
    const container = yield* VideoValidationContainer;
    const state = yield* Cloudflare.DurableObjectState;
    const env = yield* Cloudflare.WorkerEnvironment;
    const uploadsBucket = yield* Cloudflare.R2.ReadBucket(UploadsBucket);

    return Effect.gen(function* () {
      const self = Cloudflare.fromCloudflareFetcher(
        env.VideoValidationDO.get(state.id),
      );
      const { fetch } = yield* container.getTcpPort(8080);
      return {
        fetch: Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const { hostname, pathname } = new URL(request.originalUrl);

          switch (hostname) {
            case "r2.get": {
              const key = pathname.slice(1);
              const rangeHeader = request.headers["range"];
              const obj = yield* uploadsBucket.get(key, {
                range: rangeHeader
                  ? new Headers({ range: rangeHeader })
                  : undefined,
              });

              if (!obj) return HttpServerResponse.empty({ status: 404 });

              const headers: Record<string, string> = {
                "accept-ranges": "bytes",
                "content-type":
                  obj.httpMetadata?.contentType ?? "application/octet-stream",
                etag: obj.httpEtag,
              };

              let status = 200;
              let contentLength = obj.size;

              const range = obj.range;

              if (
                range &&
                "offset" in range &&
                typeof range.offset === "number" &&
                typeof range.length === "number" &&
                range.length > 0 &&
                range.length < obj.size
              ) {
                const start = range.offset;
                const end = start + range.length - 1;

                status = 206;
                contentLength = range.length;

                headers["content-range"] = `bytes ${start}-${end}/${obj.size}`;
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
            default:
              return HttpServerResponse.empty({ status: 404 });
          }
        }),
        validate: Effect.fn(function* (assetKey: string) {
          yield* container.interceptAllOutboundHttp(self);
          const body = yield* HttpBody.jsonSchema(
            VideoValidateContainerValidatePayloadSchema,
          )({
            url: `http://r2.get/${assetKey}`,
          });

          return yield* container
            .start({ enableInternet: false })
            .pipe(
              Effect.andThen(
                fetch(
                  HttpClientRequest.post("http://container/validate", { body }),
                ),
              ),
            )
            .pipe(
              Effect.flatMap(
                HttpClientResponse.schemaBodyJson(VideoValidateResultSchema),
              ),
              Effect.timeout("5 minutes"),
            );
        }),
      };
    });
  }).pipe(Effect.provide(Cloudflare.R2.ReadBucketBinding)),
);

export default VideoValidationDOLive;
