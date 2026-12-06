import type { AssetType } from "@repo/types/types/asset-type";

export function getExtensionFromAssetTypeAndMimeType(
  type: AssetType,
  mimeType: string,
) {
  switch (type) {
    case "channel_avatar": {
      return getImageExtensionFromMimeType(mimeType);
    }

    case "video": {
      return getVideoExtensionFromMimeType(mimeType);
    }

    case "audio": {
      return getAudioExtensionFromMimeType(mimeType);
    }

    case "subtitle": {
      return getSubtitleExtensionFromMimeType(mimeType);
    }

    case "video_thumbnail": {
      return getImageExtensionFromMimeType(mimeType);
    }

    default: {
      throw new Error(`Unable to get extension for asset type '${type}'.`);
    }
  }
}

export function getVideoExtensionFromMimeType(mimeType: string) {
  switch (mimeType) {
    case "video/mp4": {
      return "mp4";
    }
    case "video/webm": {
      return "webm";
    }
    default: {
      throw new Error(`Video mime type '${mimeType}' is not supported.`);
    }
  }
}

export function getAudioExtensionFromMimeType(mimeType: string) {
  switch (mimeType) {
    case "audio/mpeg": {
      return "mp3";
    }
    default: {
      throw new Error(`Audio mime type '${mimeType}' is not supported.`);
    }
  }
}

export function getSubtitleExtensionFromMimeType(mimeType: string) {
  switch (mimeType) {
    case "text/vtt":
    case "application/vtt": {
      return "vtt";
    }
    default: {
      throw new Error(`Subtitle mime type '${mimeType}' is not supported.`);
    }
  }
}

export function getImageExtensionFromMimeType(mimeType: string) {
  switch (mimeType) {
    case "image/jpeg": {
      return "jpg";
    }
    case "image/png": {
      return "png";
    }
    case "image/webp": {
      return "webp";
    }
    default: {
      throw new Error(`Image mime type '${mimeType}' is not supported.`);
    }
  }
}

export type Prefix = "videos" | "images" | "audios" | "subtitles";

type AssetId = string;
type Name = string;
type Extension = string;

export type AssetStorageKey = `${Prefix}/${AssetId}/${Name}.${Extension}`;

export function createAssetStorageKey({
  id,
  mimeType,
  assetType,
  variant = "original",
}: {
  id: string;
  mimeType: string;
  assetType: AssetType;
  variant?: string;
}): AssetStorageKey {
  return `${assetTypeToPrefix(assetType)}/${id}/${variant}.${getExtensionFromAssetTypeAndMimeType(assetType, mimeType)}`;
}

export function assetTypeToPrefix(type: AssetType): Prefix {
  switch (type) {
    case "audio":
      return "audios";
    case "channel_avatar":
      return "images";
    case "subtitle":
      return "subtitles";
    case "video":
      return "videos";
    case "video_thumbnail":
      return "images";
    default: {
      throw new Error(`Unable to find prefix for asset type '${type}'.`);
    }
  }
}
