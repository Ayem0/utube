// export const videoVisibility = {
//   DRAFT: 0,
//   PUBLIC: 1,
//   UNLISTED: 2,
//   PRIVATE: 3,
// } as const;

// export type VideoVisibility =
//   (typeof videoVisibility)[keyof typeof videoVisibility];

export const videoVisibility = [
  "draft",
  "public",
  "unlisted",
  "private",
] as const;

export type VideoVisibility = "draft" | "public" | "unlisted" | "private";

// export type VideoVisibility = "draft" | "public" | "unlisted" | "private";
