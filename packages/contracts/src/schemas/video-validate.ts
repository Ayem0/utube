import { SchemaFalse, SchemaTrue } from "@repo/types/effect/schemas/schema";
import { VideoMetadataValidated } from "@repo/types/effect/schemas/video-metadata";
import { Schema } from "effect";

export const VideoValidateSuccess = Schema.Struct({
  valid: SchemaTrue,
  metadata: VideoMetadataValidated,
});

export const VideoValidateFailure = Schema.Struct({
  valid: SchemaFalse,
  reason: Schema.String,
});

export const VideoValidateResultSchema = Schema.Union([
  VideoValidateFailure,
  VideoValidateSuccess,
]);
export type VideoValidateResultSchema = typeof VideoValidateResultSchema.Type;

export const VideoValidateContainerValidatePayloadSchema = Schema.Struct({
  url: Schema.String,
});
