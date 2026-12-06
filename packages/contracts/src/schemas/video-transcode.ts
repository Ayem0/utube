import { VideoProcessingResultSchema } from "@repo/types/effect/schemas";
import { SchemaFalse, SchemaTrue } from "@repo/types/effect/schemas/schema";
import { VideoRenditionsSchema } from "@repo/types/effect/schemas/video-renditions";
import { Schema } from "effect";
import { VideoMetadataValidatedSchema } from "./video-metadata";

export const VideoTranscodeResultFailure = Schema.Struct({
  success: SchemaFalse,
  reason: Schema.String,
  retryable: Schema.Boolean,
});

export type VideoTranscodeResultFailure =
  typeof VideoTranscodeResultFailure.Type;

export const VideoTranscodeResultSuccess = Schema.Struct({
  hlsMasterKey: Schema.String,
  dashManifestKey: Schema.String,
  renditions: VideoRenditionsSchema,
  storyboardKey: Schema.String,
});

export type VideoTranscodeResultSuccess =
  typeof VideoTranscodeResultSuccess.Type;

export const VideoTranscodeResultSchema = Schema.Union([
  Schema.Struct({
    success: SchemaTrue,
    values: VideoTranscodeResultSuccess,
  }),
  VideoTranscodeResultFailure,
]);

export type VideoTranscodeResult = typeof VideoTranscodeResultSchema.Type;

export const VideoTranscodeContainerTranscodePayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
  url: Schema.String,
  metadata: VideoMetadataValidatedSchema,
});

export const VideoTranscodeContainerCancelPayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
});

export const VideoTranscodeContainerTrackPayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
});

export const VideoTranscodeContainerTrackResultSchema = Schema.Union([
  Schema.Struct({
    status: Schema.Literal("completed"),
    result: VideoProcessingResultSchema,
  }),
  Schema.Struct({
    status: Schema.Literal("running"),
  }),
  Schema.Struct({
    status: Schema.Literal("not-found"),
  }),
]);
