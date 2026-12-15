import { Schema } from 'effect';
import { VideoRenditionsSchema } from './video-renditions';

export const VideoProcessingOutputSchema = Schema.Struct({
  hlsMasterKey: Schema.String,
  dashManifestKey: Schema.String,
  renditions: VideoRenditionsSchema,
  storyboardKey: Schema.String,
});

export type VideoProcessingOutput = typeof VideoProcessingOutputSchema.Type;
