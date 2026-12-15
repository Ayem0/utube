import { videoProcessingAttempt } from "@repo/db/schema";
import type {
  VideoProcessingAttempt,
  VideoProcessingAttemptInsert,
} from "@repo/db/types";
import { attemptPredecessors } from "@repo/domain/video/video-processing-attempt-status";
import { and, eq } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import { Context, Effect, Layer, UndefinedOr } from "effect";
import { DB } from "../db/db";
import { DBNotFoundError } from "../db/db-errors";
import { newId } from "../utils/id";

export interface VideoProcessingAttemptRepositoryApi {
  getById: (id: string) => Effect.Effect<
    VideoProcessingAttempt,
    DBNotFoundError | EffectDrizzleQueryError
  >;

  getOrCreate: (
    params: Pick<
      VideoProcessingAttemptInsert,
      "assetId" | "attemptNumber" | "executionId"
    >,
  ) => Effect.Effect<
    VideoProcessingAttempt,
    DBNotFoundError | EffectDrizzleQueryError
  >;

  update: (params: {
    id: string;
    values: { completedAt: Date } & (
      | { status: "succeeded" }
      | { status: "failed"; failureMessage: string; retryable: boolean }
    );
  }) => Effect.Effect<
    VideoProcessingAttempt,
    DBNotFoundError | EffectDrizzleQueryError
  >;
}

export class VideoProcessingAttemptRepository extends Context.Service<
  VideoProcessingAttemptRepository,
  VideoProcessingAttemptRepositoryApi
>()("VideoProcessingAttemptRepository", {
  make: Effect.gen(function* () {
    const db = yield* DB;
    const getById = Effect.fn(function* (id: string) {
      const [existing] = yield* db.run((cl) =>
        cl.select().from(videoProcessingAttempt).where(eq(videoProcessingAttempt.id, id)),
      );
      if (!existing) return yield* new DBNotFoundError({ message: "Video attempt not found" });
      return existing;
    });
    return {
      getById,
      getOrCreate: Effect.fn(function* ({
        assetId,
        attemptNumber,
        executionId,
      }) {
        const [created] = yield* db.run((cl) =>
          cl
            .insert(videoProcessingAttempt)
            .values({ id: newId(), assetId, attemptNumber, executionId })
            .onConflictDoNothing()
            .returning(),
        );

        if (created) return created;

        return yield* db
          .run((cl) =>
            cl
              .select()
              .from(videoProcessingAttempt)
              .where(
                and(
                  eq(videoProcessingAttempt.assetId, assetId),
                  eq(videoProcessingAttempt.attemptNumber, attemptNumber),
                  eq(videoProcessingAttempt.executionId, executionId),
                ),
              ),
          )
          .pipe(
            Effect.flatMap(([row]) =>
              UndefinedOr.match(row, {
                onUndefined: () =>
                  new DBNotFoundError({ message: "Video attempt not found" }),
                onDefined: (row) => Effect.succeed(row),
              }),
            ),
          );
      }),

      update: Effect.fn(function* ({ id, values }) {
        const [updated] = yield* db.run((cl) =>
          cl
            .update(videoProcessingAttempt)
            .set(values)
            .where(and(
              eq(videoProcessingAttempt.id, id),
              eq(videoProcessingAttempt.status, attemptPredecessors[values.status]),
            ))
            .returning(),
        );
        return updated ?? (yield* getById(id));
      }),
    };
  }),
}) {
  static readonly Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(DB.Layer),
  );
}
