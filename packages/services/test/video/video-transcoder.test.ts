import { Effect, Layer } from 'effect';
import { VideoTranscoder } from '../../src/video/video-transcoder';
import { VideoValidator } from '../../src/video/video-validator';
import { BunServices } from '@effect/platform-bun';
import { parseArgs } from 'node:util';

const layer = Layer.mergeAll(VideoTranscoder.Layer, VideoValidator.Layer).pipe(
  Layer.provideMerge(BunServices.layer),
);

const program = (input: string, outputDir: string) =>
  Effect.gen(function* () {
    const transcoder = yield* VideoTranscoder;
    const validator = yield* VideoValidator;
    const metadata = yield* validator.validateVideo(input);

    return yield* transcoder.transcode({
      input,
      metadata,
      outputDir,
    });
  }).pipe(Effect.provide(layer));

const main = async ({ input, output }: { input: string; output: string }) => {
  const res = await Effect.runPromise(program(input, output));

  console.log('Result', res);
};

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    input: { type: 'string', short: 'i' },
    output: { type: 'string', short: 'o' },
  },
});

const input = values.input;
const output = values.output;

if (!input || !output) throw new Error('invalid args');

await main({ input, output });
