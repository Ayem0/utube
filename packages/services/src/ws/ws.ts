import type { WSEvent } from "@repo/domain/ws/ws-events";
import { Context, Effect } from "effect";

export interface WSService {
  send: (userId: string, message: WSEvent) => Effect.Effect<void, never>;
}

export class WS extends Context.Service<WS, WSService>()("WS") {}
