import type { PickUnion } from "../utils/pick-union";
import type { AssetType } from "./asset-type";

export type AssetVariant =
  | {
      type: PickUnion<AssetType, "video_thumbnail">;
      variants: Record<"1280x720" | "640x360", string>;
    }
  | {
      type: PickUnion<AssetType, "channel_avatar">;
      variants: Record<"160x160" | "64x64", string>;
    };

// export const channelAvatarVariants = {
//   "160x160": "160x160",
//   "64x64": "64x64",
// } as const;

// export const videoThumbnailVariants = {
//   "1280x720": "1280x720",
//   "640x360": "640x360",
// } as const;

// export const assetVariantSchema = z.discriminatedUnion("type", [
//   z.object({
//     type: z.literal(assetType.VIDEO_THUMBNAIL),
//     variants: z.record(z.enum(videoThumbnailVariants), z.string()),
//   }),
//   z.object({
//     type: z.literal(assetType.CHANNEL_AVATAR),
//     variants: z.record(z.enum(channelAvatarVariants), z.string()),
//   }),
// ]);

// export type VariantKey =
//   keyof typeof channelAvatarVariants | keyof typeof videoThumbnailVariants;

// export type AssetVariant = z.infer<typeof assetVariantSchema>;
