import { allOf } from '@repo/utils';
import { Schema } from 'effect';
import type { VideoVisibility } from './video-visibility';

export const CreateVideoSchema = Schema.Struct({
  filename: Schema.String,
  mimeType: Schema.String,
  sizeBytes: Schema.Union([Schema.FiniteFromString, Schema.Finite]).check(
    Schema.isGreaterThan(0),
  ),
});

export const CreateVideoSchemaValidator =
  Schema.toStandardSchemaV1(CreateVideoSchema);

export const UpdateVideoSchema = Schema.Struct({
  title: Schema.String.check(Schema.isBetweenLength(1, 128)),

  description: Schema.NullOr(Schema.String.check(Schema.isMaxLength(1024))),

  visibility: Schema.Literals(
    allOf<VideoVisibility>()(['private', 'public', 'unlisted', 'draft']),
  ),
});

export type UpdateVideoPayload = typeof UpdateVideoSchema.Type;

export const UpdateVideoSchemaValidator =
  Schema.toStandardSchemaV1(UpdateVideoSchema);

export const UploadVideoSchema = Schema.Struct({
  file: Schema.File.check(
    Schema.makeFilter((file) =>
      ['video/mp4', 'video/webm'].includes(file.type),
    ),
    Schema.isMaxSize(2 ** 30 * 5),
  ),
});

export const UploadVideoSchemaValidator =
  Schema.toStandardSchemaV1(UploadVideoSchema);
