import * as Cloudflare from "@alchemy.run/cloudflare";
import { WSDO } from "@repo/infra/workers";
import { Effect } from "effect";

const WSDOLive = WSDO.make(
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
        sendMessage: (message: string) =>
          Effect.gen(function* () {
            const wss = yield* state.getWebSockets();

            yield* Effect.forEach(wss, (ws) => ws.send(message), {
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
        webSocketError: Effect.fn(function* (
          ws: Cloudflare.WebSocket,
          error: unknown,
        ) {
          // Cloudflare closes an errored socket after this handler runs; only
          // the session bookkeeping is ours to clean up.
          console.log("WS Error: ", error);
        }),
      };
    });
  }),
);

export default WSDOLive;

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
