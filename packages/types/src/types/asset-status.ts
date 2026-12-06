// export const assetStatus = {
//   PENDING: 1,
//   UPLOADED: 2,
//   VALIDATING: 3,
//   PROCESSING: 4,
//   READY: 5,
//   FAILED: 6,
// } as const;

// export type AssetStatus = (typeof assetStatus)[keyof typeof assetStatus];

export type AssetStatus =
  "pending" | "uploaded" | "validating" | "processing" | "ready" | "failed";
