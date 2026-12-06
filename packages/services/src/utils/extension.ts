import { type AssetType } from "@repo/types/types/asset-type";

export function getExtensionFromMimeTypeAndAssetType({
  mimeType,
  assetType,
}: {
  mimeType: string;
  assetType: AssetType;
}): string {
  const normalizedMimeType = mimeType.toLowerCase().trim();
  const extension =
    assetTypeToMimeTypeExtensions[assetType][normalizedMimeType];
  if (!extension) {
    throw new Error(`Invalid mime type for asset type: ${mimeType}`);
  }
  return extension;
}

const assetTypeToMimeTypeExtensions: Record<
  AssetType,
  Record<string, string>
> = {
  video: {
    "video/mp4": "mp4",
    "video/webm": "webm",
  },
  audio: {
    "audio/mpeg": "mp3",
  },
  subtitle: {
    "text/vtt": "vtt",
    "application/vtt": "vtt",
  },
  video_thumbnail: {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  },
  channel_avatar: {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  },
};
