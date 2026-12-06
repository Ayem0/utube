import { asset, channel, video } from "@repo/db/schema";
import type { Asset, AssetInsert, Channel, Video } from "@repo/db/types";
import { type AssetStatus } from "@repo/types/types/asset-status";
import { type AssetType } from "@repo/types/types/asset-type";
import type { AssetVariant } from "@repo/types/types/asset-variant";
import type { ImageAssetType } from "@repo/types/types/image-asset-type";
import type { PickUnion } from "@repo/types/utils/pick-union";
import { and, eq, or } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import { Context, Data, Effect, Layer, UndefinedOr } from "effect";
import { DB } from "../db/db";
import { DBNotFoundError } from "../db/db-errors";

export class AssetConflictError extends Data.TaggedError("AssetConflictError")<{
  message: string;
  cause?: unknown;
}> {}

export interface AssetRepositoryApi {
  getById: (params: {
    assetId: string;
  }) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  create: (
    params: AssetInsert,
  ) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  // TODO make this idempotent, probably multiple methods to change the status
  updateAssetStatus: (params: {
    id: string;
    status: AssetStatus;
  }) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  claimForProcessing: (params: {
    assetId: string;
  }) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  confirmUploadedByKey: (params: {
    key: string;
    sizeBytes: number;
    eTag: string;
  }) => Effect.Effect<
    Asset,
    EffectDrizzleQueryError | DBNotFoundError | AssetConflictError
  >;

  unclaimFromProcessingFailed: (params: {
    assetId: string;
    status: PickUnion<AssetStatus, "failed">;
  }) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  unclaimFromProcessingReady: <TType extends AssetType>(
    params: {
      assetId: string;
      type: TType;
      status: PickUnion<AssetStatus, "ready">;
    } & (TType extends ImageAssetType
      ? { renditions: AssetVariant }
      : { renditions?: never }),
  ) => Effect.Effect<Asset, EffectDrizzleQueryError | DBNotFoundError>;

  getRelation: <T extends AssetType>(params: {
    assetId: string;
    assetType: T;
  }) => Effect.Effect<
    AssetRelation<T>,
    EffectDrizzleQueryError | DBNotFoundError
  >;
}

type AssetRelation<T extends AssetType> =
  T extends PickUnion<AssetType, "video" | "video_thumbnail">
    ? Video
    : T extends PickUnion<AssetType, "channel_avatar">
      ? Channel
      : never;

export class AssetRepository extends Context.Service<
  AssetRepository,
  AssetRepositoryApi
>()("AssetRepository", {
  make: Effect.gen(function* () {
    const db = yield* DB;
    return {
      confirmUploadedByKey: Effect.fn(function* ({ sizeBytes, eTag, key }) {
        const [updated] = yield* db.run((cl) =>
          cl
            .update(asset)
            .set({
              status: "uploaded",
              actualSizeBytes: sizeBytes,
              eTag: eTag,
            })
            .where(and(eq(asset.key, key), eq(asset.status, "pending")))
            .returning(),
        );

        if (updated) return updated;

        const [existing] = yield* db.run((cl) =>
          cl.select().from(asset).where(eq(asset.key, key)).limit(1),
        );

        if (!existing)
          return yield* new DBNotFoundError({ message: "Asset not found" });

        if (existing.eTag !== eTag || existing.actualSizeBytes !== sizeBytes) {
          return yield* new AssetConflictError({
            message: "Asset already uploaded with different etag or size",
          });
        }
        return existing;
      }),
      getRelation: Effect.fnUntraced(function* ({ assetId, assetType: type }) {
        switch (type) {
          case "video": {
            const res = yield* db.run((cl) =>
              cl
                .select()
                .from(video)
                .where(eq(video.sourceVideoAssetId, assetId))
                .limit(1)
                .pipe(
                  Effect.flatMap(([row]) =>
                    UndefinedOr.match(row, {
                      onDefined: (row) => Effect.succeed(row),
                      onUndefined: () =>
                        new DBNotFoundError({ message: "Video not found" }),
                    }),
                  ),
                ),
            );
            return res;
          }
          case "video_thumbnail": {
            const row = yield* db.run((cl) =>
              cl
                .select()
                .from(video)
                .where(eq(video.pendingThumbnailAssetId, assetId))
                .limit(1)
                .pipe(
                  Effect.flatMap(([row]) =>
                    UndefinedOr.match(row, {
                      onDefined: (row) => Effect.succeed(row),
                      onUndefined: () =>
                        new DBNotFoundError({ message: "Video not found" }),
                    }),
                  ),
                ),
            );
            return row;
          }
          case "channel_avatar": {
            const row = yield* db.run((db) =>
              db
                .select()
                .from(channel)
                .where(eq(channel.pendingAvatarAssetId, assetId))
                .limit(1)
                .pipe(
                  Effect.flatMap(([row]) =>
                    UndefinedOr.match(row, {
                      onDefined: (row) => Effect.succeed(row),
                      onUndefined: () =>
                        new DBNotFoundError({ message: "Channel not found" }),
                    }),
                  ),
                ),
            );
            return row;
          }
          case "subtitle":
          case "audio":
            return yield* new DBNotFoundError({
              message: "Asset type not implemented",
            });
        }
      }) as AssetRepositoryApi["getRelation"],
      unclaimFromProcessingFailed: ({ assetId, status }) =>
        db.run((cl) =>
          cl
            .update(asset)
            .set({
              status,
            })
            .where(eq(asset.id, assetId))
            .returning()
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        ),
      unclaimFromProcessingReady: <TType extends AssetType>({
        assetId,
        status,
        type: _,
        renditions,
      }: {
        assetId: string;
        status: PickUnion<AssetStatus, "ready">;
        type: TType;
      } & (TType extends ImageAssetType
        ? { renditions: AssetVariant }
        : { renditions?: never })) =>
        db.run((cl) =>
          cl
            .update(asset)
            .set({ status: status, variants: renditions })
            .where(eq(asset.id, assetId))
            .returning()
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        ),
      getById: ({ assetId }) =>
        db.run((cl) =>
          cl
            .select()
            .from(asset)
            .where(eq(asset.id, assetId))
            .limit(1)
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        ),
      create: Effect.fn("AssetRepository.create")(function* (values) {
        return yield* db.run((cl) =>
          cl
            .insert(asset)
            .values(values)
            .returning()
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        );
      }),
      updateAssetStatus: ({ id, status }) =>
        db.run((cl) =>
          cl
            .update(asset)
            .set({
              status: status,
            })
            .where(eq(asset.id, id))
            .returning()
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        ),

      claimForProcessing: ({ assetId }) =>
        db.run((cl) =>
          cl
            .update(asset)
            .set({
              status: "processing",
            })
            .where(
              and(
                eq(asset.id, assetId),
                or(eq(asset.status, "pending"), eq(asset.status, "failed")),
              ),
            )
            .returning()
            .pipe(
              Effect.flatMap(([res]) =>
                UndefinedOr.match(res, {
                  onUndefined: () =>
                    new DBNotFoundError({ message: "Asset not found" }),
                  onDefined: (res) => Effect.succeed(res),
                }),
              ),
            ),
        ),
    };
  }),
}) {
  static readonly Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(DB.Layer),
  );
}
