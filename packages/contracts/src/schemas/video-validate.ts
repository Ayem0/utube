import { SchemaFalse, SchemaTrue } from '@repo/domain/shared/schema';
import { VideoMetadataValidatedSchema } from '@repo/domain/video/video-metadata';
import { Schema } from 'effect';

export const VideoValidateSuccess = Schema.Struct({
  valid: SchemaTrue,
  metadata: VideoMetadataValidatedSchema,
});

export const VideoValidateFailure = Schema.Struct({
  valid: SchemaFalse,
  reason: Schema.String,
});

export const VideoValidateResultSchema = Schema.Union([VideoValidateFailure, VideoValidateSuccess]);
export type VideoValidateResult = typeof VideoValidateResultSchema.Type;

export const VideoValidateContainerValidatePayloadSchema = Schema.Struct({
  url: Schema.String,
});
