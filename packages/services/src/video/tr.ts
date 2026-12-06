import { Effect } from "effect";

const a = 2;
const b = a.toFixed(3);
console.log(b);

const test = Effect.fn(function* (str: string) {
  return true;
});

const test2 = Effect.fn(function* (str: string) {
  return true;
});
const program = Effect.gen(function* () {
  const arr = ["a", "b"];
  const arr2 = ["a", "b"];
  const testRes = yield* Effect.filter(arr, test);
  yield* Effect.log("testRes", testRes);
  const testRes2 = yield* Effect.filter(arr2, test2);
  yield* Effect.log("testRes2", testRes2);
});

Effect.runPromise(program);
