import { videoPlayback } from "@repo/db/schema";
import type { VideoPlayback, VideoPlaybackInsert } from "@repo/db/types";
import { eq } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import { Context, Effect, Layer, UndefinedOr } from "effect";
import { DB } from "../db/db";
import { DBNotFoundError } from "../db/db-errors";
import { newId } from "../utils/id";

export interface VideoPlaybackRepositoryApi {
  getOrCreate: (
    params: Pick<
      VideoPlaybackInsert,
      | "attemptId"
      | "dashManifestKey"
      | "hlsMasterKey"
      | "renditions"
      | "storyboardKey"
    >,
  ) => Effect.Effect<VideoPlayback, EffectDrizzleQueryError | DBNotFoundError>;
}

export class VideoPlaybackRepository extends Context.Service<
  VideoPlaybackRepository,
  VideoPlaybackRepositoryApi
>()("VideoPlaybackRepository", {
  make: Effect.gen(function* () {
    const db = yield* DB;

    return {
      getOrCreate: Effect.fn(function* ({
        attemptId,
        dashManifestKey,
        hlsMasterKey,
        renditions,
        storyboardKey,
      }) {
        const [created] = yield* db.run((cl) =>
          cl
            .insert(videoPlayback)
            .values({
              id: newId(),
              attemptId,
              dashManifestKey,
              hlsMasterKey,
              renditions,
              storyboardKey,
            })
            .onConflictDoNothing({ target: videoPlayback.attemptId })
            .returning(),
        );

        if (created) return created;

        return yield* db
          .run((cl) =>
            cl
              .select()
              .from(videoPlayback)
              .where(eq(videoPlayback.attemptId, attemptId)),
          )
          .pipe(
            Effect.flatMap(([row]) =>
              UndefinedOr.match(row, {
                onDefined: (row) => Effect.succeed(row),
                onUndefined: () =>
                  new DBNotFoundError({ message: "Video playback not found" }),
              }),
            ),
          );
      }),
    };
  }),
}) {
  static readonly Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(DB.Layer),
  );
}
