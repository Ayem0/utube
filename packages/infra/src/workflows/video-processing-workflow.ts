import { VideoProcessingResultSchema } from "@repo/types/effect/schemas";
import { Effect, Schema } from "effect";
import { DurableDeferred, Workflow } from "effect/workflow";

export const VideoProcessingResultDeferred = (attemptId: string) =>
  DurableDeferred.make(`video-processing-result-${attemptId}`, {
    success: VideoProcessingResultSchema,
  });

export class VideoProcessingWorkflowError extends Schema.TaggedError<VideoProcessingWorkflowError>()(
  "VideoProcessingWorkflowError",
  {
    message: Schema.String,
    cause: Schema.Unknown,
  },
) {}

export const WithWorkflowError = (step: string) =>
  Effect.mapError(
    (cause) =>
      new VideoProcessingWorkflowError({
        message: `Video processing workflow error at step '${step}'`,
        cause: cause,
      }),
  );

export const VideoProcessingWorkflow = Workflow.make(
  "VideoProcessingWorkflow",
  {
    payload: {
      workflowKey: Schema.String,
      assetId: Schema.String,
    },
    error: VideoProcessingWorkflowError,
    idempotencyKey: ({ workflowKey }) => workflowKey,
  },
);
