import type { PickUnion } from "@repo/utils";


export type AssetType =  "video" |
  "video_thumbnail" |
  "channel_avatar" |
  "audio" |
  "subtitle";


export type ImageAssetType = PickUnion<
  AssetType,
  "channel_avatar" | "video_thumbnail"
>;
