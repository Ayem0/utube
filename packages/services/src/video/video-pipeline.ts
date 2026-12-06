import type {
  VideoMetadataValidated,
  VideoProcessingResultSuccess,
} from "@repo/types/effect/schemas";
import {
  Context,
  Effect,
  Layer,
  Queue,
  Schedule,
  Stream,
  type Cause,
} from "effect";
import { FileSystem } from "effect/FileSystem";
import type { PlatformError } from "effect/PlatformError";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { S3 } from "../s3/s3";
import type { S3Error } from "../s3/s3-errors";
import type { VideoStoryboardError, VideoTranscodeError } from "./video-errors";
import { VideoStoryboardGenerator } from "./video-storyboard-generator";
import { VideoTranscoder } from "./video-transcoder";

export interface VideoPipelineApi {
  processVideo(data: {
    url: string;
    assetId: string;
    attemptId: string;
    metadata: VideoMetadataValidated;
  }): Effect.Effect<
    VideoProcessingResultSuccess,
    VideoTranscodeError | PlatformError | VideoStoryboardError | S3Error,
    ChildProcessSpawner
  >;
}

const INIT_PATTERN = /^cmaf\/\d+\/init\.m4s$/;
const MEDIA_PATTERN = /^dash\/media_\d+\.m3u8$/; // ffmpeg stores media files using the provided manifest dir which is baseDir/dash/manifest.mpd

const MASTER_PATTERN = /^hls\/master\.m3u8$/;
const MANIFEST_PATTERN = /^dash\/manifest\.mpd$/;
const STORYBOARD_PATTERN = /^storyboard\/.+$/;
const FINAL_CHUNK_PATTERN = /^cmaf\/\d+\/chunk_\d+\.m4s$/;

export class VideoPipeline extends Context.Service<
  VideoPipeline,
  VideoPipelineApi
>()("VideoPipeline", {
  make: Effect.gen(function* () {
    const fs = yield* FileSystem;
    const s3 = yield* S3;
    const storyboardGenerator = yield* VideoStoryboardGenerator;
    const transcoder = yield* VideoTranscoder;

    return {
      processVideo: Effect.fn(function* ({
        url,
        assetId,
        attemptId,
        metadata,
      }) {
        const tempdir = yield* fs.makeTempDirectoryScoped({
          prefix: `video_${assetId}_${attemptId}`,
        });
        const storagePrefix = `${assetId}/${attemptId}`;

        const queue = yield* Queue.unbounded<string, Cause.Done>();

        const uploadAndDelete = Effect.fnUntraced(function* (
          relativePath: string,
        ) {
          const absolutePath = `${tempdir}/${relativePath}`;

          yield* Effect.gen(function* () {
            const { size } = yield* fs.stat(absolutePath);
            const stream = fs.stream(absolutePath);

            const path = MEDIA_PATTERN.test(relativePath)
              ? `${storagePrefix}/${relativePath.replace("dash", "hls")}`
              : `${storagePrefix}/${relativePath}`;

            yield* s3.uploadFile({
              key: path,
              file: stream,
              bucket: "videos",
              size: size,
            });
          }).pipe(
            Effect.retry({
              times: 3,
              schedule: Schedule.exponential("200 millis"),
            }),
          );

          yield* fs.remove(absolutePath, { force: true }).pipe(
            Effect.retry({
              times: 3,
              schedule: Schedule.exponential("100 millis"),
            }),
            Effect.catch((cause) =>
              Effect.logError(
                `Error removing file at path '${absolutePath}'`,
                cause,
              ),
            ),
          );
        });

        const scheduled = new Set<string>();

        const enqueueChunk = (path: string) =>
          Effect.uninterruptible(
            Effect.suspend(() => {
              if (FINAL_CHUNK_PATTERN.test(path) && !scheduled.has(path)) {
                scheduled.add(path);
                return Queue.offer(queue, path);
              }
              return Effect.void;
            }),
          );

        const watcher = Stream.runForEach(
          fs.watch(tempdir, { recursive: true }),
          (event) =>
            Effect.gen(function* () {
              yield* Effect.logInfo("Received watcher event", event);
              if (event._tag === "Create") {
                yield* enqueueChunk(event.path);
              }
            }),
        ).pipe(
          Effect.retry({
            times: 3,
            schedule: Schedule.exponential("100 millis"),
          }),
          Effect.catch((cause) =>
            Effect.logWarning(
              "Watcher failed, relying on period reconciliation",
              cause,
            ),
          ),
          Effect.andThen(Effect.never),
        );

        const reconcileChunks = fs
          .readDirectory(tempdir, { recursive: true })
          .pipe(
            Effect.flatMap(
              Effect.forEach(enqueueChunk, {
                discard: true,
              }),
            ),
            Effect.retry({
              times: 3,
              schedule: Schedule.exponential("100 millis"),
            }),
          );

        const reconciler = reconcileChunks.pipe(
          Effect.andThen(Effect.sleep("5 seconds")),
          Effect.forever,
        );

        const producer = Effect.gen(function* () {
          const renditions = yield* Effect.raceFirst(
            transcoder.transcode({
              input: url,
              outputDir: tempdir,
              metadata: metadata,
            }),
            Effect.raceFirst(watcher, reconciler),
          );

          yield* reconcileChunks;

          yield* storyboardGenerator.generate({
            url: url,
            outputDir: tempdir,
            duration: metadata.format.duration,
          });

          // Read all the remaining media, init, master, manifest, storyboard files
          yield* fs.readDirectory(tempdir, { recursive: true }).pipe(
            Effect.flatMap(
              Effect.forEach(
                (path) =>
                  Effect.gen(function* () {
                    yield* Effect.logDebug(
                      "Found file in final reconciliation ",
                      path,
                    );
                    if (
                      INIT_PATTERN.test(path) ||
                      MEDIA_PATTERN.test(path) ||
                      MASTER_PATTERN.test(path) ||
                      MANIFEST_PATTERN.test(path) ||
                      STORYBOARD_PATTERN.test(path)
                    ) {
                      yield* Queue.offer(queue, path);
                    } else {
                      yield* Effect.logError(
                        `Unrecognized file '${path}' should not be present`,
                      );
                    }
                  }),
                { concurrency: 3, discard: true },
              ),
            ),
          );

          yield* Queue.end(queue);
          return renditions;
        });

        // consumes the queue
        const consumer = Stream.fromQueue(queue).pipe(
          Stream.mapEffect(uploadAndDelete, {
            concurrency: 3,
            unordered: true,
          }),
          Stream.runDrain,
        );

        const [renditions] = yield* Effect.all([producer, consumer], {
          concurrency: 2,
        });

        return {
          renditions: renditions,
          dashManifestKey: `${storagePrefix}/dash/manifest.mpd`,
          hlsMasterKey: `${storagePrefix}/hls/master.m3u8`,
          storyboardKey: `${storagePrefix}/storyboard/storyboard.vtt`,
        } satisfies VideoProcessingResultSuccess;
      }, Effect.scoped),
    };
  }),
}) {
  static Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(VideoTranscoder.Layer),
    Layer.provide(VideoStoryboardGenerator.Layer),
  );
}
