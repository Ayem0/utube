import { Data } from "effect";

export class VideoTranscodeError extends Data.TaggedError(
  "VideoTranscodeError",
)<{ cause: unknown; message: string }> {}

export class VideoValidationError extends Data.TaggedError(
  "VideoValidationError",
)<{ cause: unknown; message: string }> {}

export class VideoStoryboardError extends Data.TaggedError(
  "VideoStoryboardError",
)<{ cause: unknown; message: string }> {}

export class VideoUploadError extends Data.TaggedError("VideoUploadError")<{
  message: string;
}> {}

export class VideoPlaybackError extends Data.TaggedError("VideoPlaybackError")<{
  cause: unknown;
  message: string;
}> {}
