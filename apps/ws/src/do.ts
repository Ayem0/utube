import * as Cloudflare from '@alchemy.run/cloudflare';
import type { WSEvent } from '@repo/domain/ws/ws-events';
import { WSEventJsonSchema } from '@repo/domain/ws/ws-events';
import { WSDO } from '@repo/infra/workers';
import { Effect, Schema } from 'effect';

const WSDOLayer = WSDO.make(
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;

    return Effect.gen(function* () {
      return {
        fetch: Effect.gen(function* () {
          const [response, socket] = yield* Cloudflare.upgrade();
          return response;
        }),
        /**
         * RPC method to send message from server to clients
         * @param message Already JSON stringified @type {WSEvent}
         */
        send: (msg: WSEvent) =>
          Effect.gen(function* () {
            const wss = yield* state.getWebSockets();

            const serialized = yield* Schema.encodeEffect(WSEventJsonSchema)(msg);

            yield* Effect.forEach(wss, (ws) => ws.send(serialized), {
              discard: true,
            });
          }),
        webSocketClose: Effect.fn(function* (
          ws: Cloudflare.WebSocket,
          code: number,
          reason: string,
        ) {
          console.log(code, reason);
          yield* ws.close(code, reason);
        }),
        webSocketError: Effect.fn(function* (ws: Cloudflare.WebSocket, error: unknown) {
          // Cloudflare closes an errored socket after this handler runs; only
          // the session bookkeeping is ours to clean up.
          yield* Effect.logError('WS Error: ', error);
        }),
      };
    });
  }),
);

export default WSDOLayer;

// export default class WSDO extends Cloudflare.DurableObject<WSDO>()(
//   "WSServer",
//   Effect.gen(function* () {
//     const state = yield* Cloudflare.DurableObjectState;

//     return Effect.gen(function* () {
//       return {
//         fetch: Effect.gen(function* () {
//           const [response, socket] = yield* Cloudflare.upgrade();
//           return response;
//         }),
//         /**
//          * RPC method to send message from server to clients
//          * @param message Already JSON stringified @type {WSEvent}
//          */
//         sendMessage: (message: string) =>
//           Effect.gen(function* () {
//             const wss = yield* state.getWebSockets();

//             yield* Effect.forEach(wss, (ws) => ws.send(message), {
//               discard: true,
//             });
//           }),
//         webSocketClose: Effect.fn(function* (
//           ws: Cloudflare.WebSocket,
//           code: number,
//           reason: string,
//         ) {
//           console.log(code, reason);
//           yield* ws.close(code, reason);
//         }),
//         webSocketError: Effect.fn(function* (
//           ws: Cloudflare.WebSocket,
//           error: unknown,
//         ) {
//           // Cloudflare closes an errored socket after this handler runs; only
//           // the session bookkeeping is ours to clean up.
//           console.log("WS Error: ", error);
//         }),
//       };
//     });
//   }),
// ) {}
