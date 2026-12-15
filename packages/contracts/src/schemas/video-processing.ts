import { SchemaFalse, SchemaTrue } from '@repo/domain/shared/schema';
import { VideoMetadataValidatedSchema } from '@repo/domain/video/video-metadata';
import { VideoProcessingOutputSchema } from '@repo/domain/video/video-processing';
import { Schema } from 'effect';

export const VideoProcessingResultSchema = Schema.Union([
  Schema.Struct({
    success: SchemaTrue,
    values: VideoProcessingOutputSchema,
  }),
  Schema.Struct({
    success: SchemaFalse,
    reason: Schema.String,
    retryable: Schema.Boolean,
  }),
]);

export type VideoProcessingResult = typeof VideoProcessingResultSchema.Type;

export const VideoProcessingContainerProcessPayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
  url: Schema.String,
  metadata: VideoMetadataValidatedSchema,
});

export const VideoProcessingContainerCancelPayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
});

export const VideoProcessingContainerTrackPayloadSchema = Schema.Struct({
  assetId: Schema.String,
  attemptId: Schema.String,
  executionId: Schema.String,
});

export const VideoProcessingContainerTrackResultSchema = Schema.Union([
  Schema.Struct({
    status: Schema.Literal('completed'),
    result: VideoProcessingResultSchema,
  }),
  Schema.Struct({
    status: Schema.Literal('running'),
  }),
  Schema.Struct({
    status: Schema.Literal('not-found'),
  }),
]);
