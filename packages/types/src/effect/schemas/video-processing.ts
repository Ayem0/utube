import { Schema } from "effect";
import { SchemaFalse, SchemaTrue } from "./schema";
import { VideoRenditionsSchema } from "./video-renditions";

export const VideoProcessingResultFailure = Schema.Struct({
  success: SchemaFalse,
  reason: Schema.String,
  retryable: Schema.Boolean,
});

export type VideoProcessingResultFailure =
  typeof VideoProcessingResultFailure.Type;

export const VideoProcessingResultSuccess = Schema.Struct({
  hlsMasterKey: Schema.String,
  dashManifestKey: Schema.String,
  renditions: VideoRenditionsSchema,
  storyboardKey: Schema.String,
});

export type VideoProcessingResultSuccess =
  typeof VideoProcessingResultSuccess.Type;

export const VideoProcessingResultSchema = Schema.Union([
  Schema.Struct({
    success: SchemaTrue,
    values: VideoProcessingResultSuccess,
  }),
  VideoProcessingResultFailure,
]);

export type VideoProcessingResult = typeof VideoProcessingResultSchema.Type;
