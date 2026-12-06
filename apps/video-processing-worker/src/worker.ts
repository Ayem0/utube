import * as Cloudflare from "@alchemy.run/cloudflare";
import {
  type R2ObjectCreateEvent,
  R2ObjectCreateEventSchema,
} from "@repo/contracts/schemas/r2-object-create-event";
import { Hyperdrive, VideoProcessingQueue } from "@repo/infra/ressources";
import { Effect, Layer, Schema, SchemaIssue, Stream } from "effect";
import { SchemaError } from "effect/Schema";

import { VideoProcessingWorkflow } from "@repo/infra/workflows";
import { AssetRepository } from "@repo/services/asset/asset-repository";
import { DBConfig } from "@repo/services/db/db";
import * as Worfklows from "alchemy/Workflows";
import { VideoProcessingWorkflowLive } from "./workflow";

// TODO later add a dlq to log and debug failed messages
export default class VideoProcessingWorker extends Cloudflare.Worker<VideoProcessingWorker>()(
  "VideoProcessingWorker",
  { main: import.meta.url },
  Effect.gen(function* () {
    const queue = yield* VideoProcessingQueue;
    const workflow = yield* Worfklows.RunWorkflow(VideoProcessingWorkflow);
    const hd = yield* Cloudflare.Hyperdrive.Connect(Hyperdrive);
    const DbConfigLive = Layer.effect(
      DBConfig,
      hd.connectionString.pipe(Effect.map((url) => ({ url }))),
    );
    const AssetRepositoryLive = AssetRepository.Layer.pipe(
      Layer.provide(DbConfigLive),
    );

    yield* Cloudflare.Queues.consumeQueueMessages<R2ObjectCreateEvent>(
      queue,
      {
        batchSize: 5,
        maxRetries: 3,
        retryDelay: "5 seconds",
      },
      (stream) =>
        Stream.runForEach(stream, (msg) =>
          Effect.gen(function* () {
            const assetRepo = yield* AssetRepository;
            yield* Effect.log("Processing message");
            const body = yield* parseBody(msg.body);
            yield* Effect.log(body.object.key);

            const asset = yield* assetRepo.confirmUploadedByKey({
              eTag: body.object.eTag,
              sizeBytes: body.object.size,
              key: body.object.key,
            });

            if (asset.status === "uploaded") {
              yield* workflow.start({
                workflowKey: body.object.key,
                assetId: asset.id,
              });
            }

            msg.ack();
          }).pipe(
            Effect.catch((cause) =>
              Effect.gen(function* () {
                yield* Effect.logError("Failed to process message", cause);
                msg.retry();
              }),
            ),
          ),
        ).pipe(Effect.provide(AssetRepositoryLive)),
    );

    return {};
  }).pipe(
    Effect.provide(Cloudflare.Queues.EventSourceLive),
    Effect.provide(
      VideoProcessingWorkflowLive.pipe(
        Layer.provideMerge(Cloudflare.Workflows.NativeEngine),
      ),
    ),
    Effect.provide(Cloudflare.Hyperdrive.ConnectBinding),
  ),
) {}

const parseBody = (body: unknown | string) =>
  Effect.try({
    // in dev alchemy spins up an http pooling queue consumer to proxy the message from a remote queue which serialize the body
    // in prod body is already a js object
    try: () => {
      if (typeof body === "string") {
        return JSON.parse(body);
      }

      return body;
    },
    catch: (_) =>
      new SchemaError(
        new SchemaIssue.Forbidden({ message: "JSON parsing failed" }),
      ),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(R2ObjectCreateEventSchema)),
  );
