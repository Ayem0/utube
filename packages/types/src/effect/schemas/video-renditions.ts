import { Schema } from "effect";

export const VideoRenditionLabelSchema = Schema.Literals([
  "144p",
  "240p",
  "360p",
  "480p",
  "720p",
  "720p60",
  "1080p",
  "1080p60",
  "1440p",
  "1440p60",
  "2160p",
  "2160p60",
]);

export const VideoRenditionSchema = Schema.Struct({
  label: VideoRenditionLabelSchema,
  height: Schema.Number,
  width: Schema.Number,
  codec: Schema.String,
  bitrate: Schema.Number,
  framerate: Schema.Number,
  quality: Schema.String,
  durationMs: Schema.Number,
  mimeType: Schema.String, // TODO see if i remove this
  path: Schema.String, // TODO see if i remove this
});

export const VideoRenditionsSchema = Schema.Array(VideoRenditionSchema);

export type VideoRenditions = typeof VideoRenditionsSchema.Type;
