import * as Cloudflare from '@alchemy.run/cloudflare';
import type { VideoMetadataValidated } from '@repo/domain/video/video-metadata';
import type { CallbackError, RuntimeContext } from 'alchemy';
import type { Effect } from 'effect';

export class VideoProcessingDO extends Cloudflare.DurableObject<
  VideoProcessingDO,
  {
    process: (params: {
      executionId: string;
      assetId: string;
      assetKey: string;
      attemptId: string;
      metadata: VideoMetadataValidated;
      deadlineAt: number;
    }) => Effect.Effect<{}, CallbackError | Cloudflare.DurableObjectStorageError, RuntimeContext>;
    cancel: () => Effect.Effect<
      void,
      CallbackError | Cloudflare.DurableObjectStorageError,
      RuntimeContext
    >;
  }
>()('VideoProcessingDO') {}
