import type { PickUnion } from '@repo/utils';
import type { ImageAssetType } from './asset-type';

export type AssetVariant =
  | {
      type: PickUnion<ImageAssetType, 'video_thumbnail'>;
      variants: Record<'1280x720' | '640x360', string>;
    }
  | {
      type: PickUnion<ImageAssetType, 'channel_avatar'>;
      variants: Record<'160x160' | '64x64', string>;
    };
