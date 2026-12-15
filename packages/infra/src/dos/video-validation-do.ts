import * as Cloudflare from '@alchemy.run/cloudflare';
import type { VideoValidateResult } from '@repo/contracts/schemas/video-validate';
import type { RuntimeContext } from 'alchemy';
import type { Effect } from 'effect';
import type { TimeoutError } from 'effect/Cause';
import type { HttpBodyError } from 'effect/http/HttpBody';
import type { HttpClientError } from 'effect/http/HttpClientError';
import type { SchemaError } from 'effect/Schema';

export class VideoValidationDO extends Cloudflare.DurableObject<
  VideoValidationDO,
  {
    validate: (
      assetKey: string,
    ) => Effect.Effect<
      VideoValidateResult,
      | Cloudflare.ContainerCrashedError
      | Cloudflare.ContainerError
      | Cloudflare.ContainerNotRunningError
      | Cloudflare.ContainerRateLimitedError
      | HttpBodyError
      | HttpClientError
      | Cloudflare.NoContainerInstanceError
      | SchemaError
      | TimeoutError
      | Cloudflare.R2.PresignError,
      RuntimeContext
    >;
  }
>()('VideoValidationDO') {}
