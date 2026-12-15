export type VideoProcessingAttemptStatus = 'running' | 'succeeded' | 'failed';

export const attemptPredecessors = {
  succeeded: 'running',
  failed: 'running',
} as const satisfies Record<
  Exclude<VideoProcessingAttemptStatus, 'running'>,
  VideoProcessingAttemptStatus
>;
