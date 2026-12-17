import type { VideoMetadataValidated } from '@repo/domain/video/video-metadata';
import {
  VideoMetadataAudioStreamSchema,
  VideoMetadataSchema,
  VideoMetadataVideoStreamSchema,
  type VideoMetadataVideoStream,
  type VideoMetadata,
  type VideoMetadataAudioStream,
  type VideoMetadataFormat,
  type VideoMetadataFormatValidated,
} from '@repo/domain/video/video-metadata';

import { Array, Context, Effect, Layer, Schema, Stream } from 'effect';
import type { PlatformError } from 'effect/PlatformError';
import { ChildProcess } from 'effect/process';
import type { ChildProcessSpawner } from 'effect/process/ChildProcessSpawner';
import { MediaValidatorConfig } from '../media/media-validator-config';
import { VideoValidationError } from './video-errors';

interface VideoValidatorService {
  validateVideo: (
    input: string,
  ) => Effect.Effect<
    VideoMetadataValidated,
    PlatformError | VideoValidationError,
    ChildProcessSpawner
  >;
}
export class VideoValidator extends Context.Service<
  VideoValidator,
  VideoValidatorService
>()('VideoValidator', {
  make: Effect.gen(function* () {
    const mediaConfig = yield* MediaValidatorConfig;
    const findValidVideoStream = Effect.fn(function* (
      streams: VideoMetadataVideoStream[],
    ) {
      const validStreams = streams
        .filter(validateVideoStream)
        .sort((a, b) => b.width * b.height - a.height * a.width);

      const stream =
        validStreams.find((s) => s.disposition?.default === true) ??
        validStreams[0];
      if (!stream) {
        return yield* new VideoValidationError({
          cause: 'No valid video stream found.',
          message: 'No valid video stream found.',
        });
      }
      return stream;
    });

    // TODO see if i should validate more
    const validateVideoStream = (stream: VideoMetadataVideoStream) => {
      if (!mediaConfig.allowedVideoCodecs.includes(stream.codec_name)) {
        return false;
      }

      if (
        stream.width < mediaConfig.minVideoWidth ||
        stream.height < mediaConfig.minVideoHeight
      ) {
        return false;
      }
      const dimensions: [number, number] = [stream.width, stream.height];

      const [shortSide, longSide] = dimensions.sort((a, b) => a - b);

      if (
        shortSide > mediaConfig.maxVideoHeight ||
        longSide > mediaConfig.maxVideoWidth
      ) {
        return false;
      }

      if (stream.fps > mediaConfig.maxVideoFps) {
        return false;
      }

      return true;
    };

    const validateAudioStream = (stream: VideoMetadataAudioStream) => {
      if (!mediaConfig.allowedAudioCodecs.includes(stream.codec_name)) {
        return false;
      }

      if (stream.channels > mediaConfig.maxChannels) return false;

      if (
        stream.sample_rate > mediaConfig.maxSampleRate ||
        stream.sample_rate < mediaConfig.minSampleRate
      )
        return false;

      return true;
    };

    const findValidAudioStream = Effect.fn(function* (
      streams: VideoMetadataAudioStream[],
    ) {
      const validStreams = streams
        .filter(validateAudioStream)
        .sort((a, b) => b.channels - a.channels);
      const stream =
        validStreams.find((s) => s.disposition?.default === true) ??
        validStreams[0];
      if (streams.length > 0 && !stream) {
        return yield* new VideoValidationError({
          cause: 'No valid audio stream found.',
          message: 'No valid audio stream found.',
        });
      }
      return stream;
    });

    const validateMetadata: (
      metadata: VideoMetadata,
    ) => Effect.Effect<VideoMetadataValidated, VideoValidationError> =
      Effect.fn(function* (metadata: VideoMetadata) {
        if (!metadata.streams || !metadata.format)
          return yield* new VideoValidationError({
            cause: 'Invalid file metadata.',
            message: 'Invalid file metadata.',
          });

        const format = yield* validateVideoMetadataFormat(metadata.format);

        const videoStreams = yield* Effect.forEach(metadata.streams, (stream) =>
          Schema.decodeUnknownEffect(VideoMetadataVideoStreamSchema)(
            stream,
          ).pipe(Effect.option),
        ).pipe(Effect.map(Array.getSomes));

        const videoStream = yield* findValidVideoStream(videoStreams);

        const audioStreams = yield* Effect.forEach(metadata.streams, (stream) =>
          Schema.decodeUnknownEffect(VideoMetadataAudioStreamSchema)(
            stream,
          ).pipe(Effect.option),
        ).pipe(Effect.map(Array.getSomes));

        const audioStream = yield* findValidAudioStream(audioStreams);

        return {
          videoStream,
          audioStream,
          format,
        };
      });

    const validateVideoMetadataFormat: (
      format: VideoMetadataFormat,
    ) => Effect.Effect<VideoMetadataFormatValidated, VideoValidationError> =
      Effect.fn(function* (format: VideoMetadataFormat) {
        if (!format.format_name) {
          return yield* new VideoValidationError({
            cause: 'No video format found.',
            message: 'No video format found.',
          });
        }
        const formats = format.format_name.split(',');
        if (!formats.some((f) => mediaConfig.allowedVideoFormats.includes(f))) {
          return yield* new VideoValidationError({
            cause: 'Formats not supported.',
            message: 'Formats not supported.',
          });
        }

        if (
          format.duration > mediaConfig.maxVideoSeconds ||
          format.duration < mediaConfig.minVideoSeconds
        ) {
          return yield* new VideoValidationError({
            cause: 'Invalid video duration',
            message: 'Invalid video duration',
          });
        }

        if (!format.size || format.size > mediaConfig.maxVideoBytes) {
          return yield* new VideoValidationError({
            cause: 'Couldnt read video size or too large.',
            message: 'Couldnt read video size or too large.',
          });
        }

        return {
          size: format.size,
          duration: format.duration,
          format_name: format.format_name,
          bit_rate: format.bit_rate,
        };
      });

    return {
      validateVideo: Effect.fn('VideoValidator.validateVideo')(function* (
        input,
      ) {
        const spawn = yield* ChildProcess.make(
          'ffprobe',
          [
            '-v',
            'error',
            '-print_format',
            'json',
            '-show_streams',
            '-show_format',
            input,
          ],
          {
            stderr: 'pipe',
            stdout: 'pipe',
          },
        );
        const [exitCode, stdout, stderr] = yield* Effect.all(
          [
            spawn.exitCode,
            spawn.stdout.pipe(Stream.decodeText, Stream.mkString),
            spawn.stderr.pipe(Stream.decodeText, Stream.mkString),
          ],
          { concurrency: 'unbounded' },
        );

        if (exitCode !== 0) {
          yield* Effect.log('Error probing video :', stderr);
          return yield* new VideoValidationError({
            cause: stderr,
            message: 'Error reading file metadata.',
          });
        }

        const metadata = yield* Schema.decodeEffect(
          Schema.fromJsonString(VideoMetadataSchema),
        )(stdout).pipe(
          Effect.catch(
            (cause) =>
              new VideoValidationError({
                cause,
                message: 'Error reading file metadata.',
              }),
          ),
        );

        return yield* validateMetadata(metadata);
      }, Effect.scoped),
    };
  }),
}) {
  static Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(MediaValidatorConfig.Layer),
  );
}
