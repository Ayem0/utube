import { Schema } from 'effect';

export const WSEventSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal('video.upload.updated'),
    videoId: Schema.String,
    channelId: Schema.String,
  }),
]);

export type WSEvent = typeof WSEventSchema.Type;

export const WSEventJsonSchema = Schema.fromJsonString(WSEventSchema);
