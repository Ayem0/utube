import * as Cloudflare from "@alchemy.run/cloudflare";
import type { VideoMetadataValidated } from "@repo/types/effect/schemas";
import type { CallbackError, RuntimeContext } from "alchemy";
import type { Effect } from "effect";

export class VideoTranscodeDO extends Cloudflare.DurableObject<
  VideoTranscodeDO,
  {
    transcode: (params: {
      executionId: string;
      assetId: string;
      assetKey: string;
      attemptId: string;
      metadata: VideoMetadataValidated;
      deadlineAt: number;
    }) => Effect.Effect<
      {},
      CallbackError | Cloudflare.DurableObjectStorageError,
      RuntimeContext
    >;
    cancel: () => Effect.Effect<
      void,
      CallbackError | Cloudflare.DurableObjectStorageError,
      RuntimeContext
    >;
  }
>()("VideoTranscodeDO") {}
