import type { PickUnion } from "../utils/pick-union";
import type { AssetType } from "./asset-type";

export type ImageAssetType = PickUnion<
  AssetType,
  "channel_avatar" | "video_thumbnail"
>;

// export const imageAssetType = {
//   CHANNEL_AVATAR: assetType.CHANNEL_AVATAR,
//   VIDEO_THUMBNAIL: assetType.VIDEO_THUMBNAIL,
// } as const satisfies Pick<
//   typeof assetType,
//   "CHANNEL_AVATAR" | "VIDEO_THUMBNAIL"
// >;
