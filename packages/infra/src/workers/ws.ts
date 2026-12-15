import * as Cloudflare from '@alchemy.run/cloudflare';
import type { WSEvent } from '@repo/domain/ws/ws-events';
import type { RuntimeContext } from 'alchemy';
import type { Effect } from 'effect';
import type { SchemaError } from 'effect/Schema';

export class WSDO extends Cloudflare.DurableObject<
  WSDO,
  {
    send: (message: WSEvent) => Effect.Effect<void, SchemaError, RuntimeContext>;
  }
>()('WSServer') {}

export class WSWorker extends Cloudflare.Worker<WSWorker, {}, WSDO>()('WSWorker') {}
