import { BunRuntime, BunServices } from '@effect/platform-bun';
import { VideoTranscoder } from '@repo/services/video/video-transcoder';
import {
  VideoTranscoderConfig,
  type VideoTranscoderConfigService,
} from '@repo/services/video/video-transcoder-config';
import { Effect, Clock, Layer } from 'effect';
import { Command, Flag } from 'effect/cli';
import { testSuite } from './suites/test-suite';
import { VideoValidator } from '@repo/services/video/video-validator';
import { Path } from 'effect/Path';

const gen = Command.make(
  'gen',
  {
    input: Flag.File('input', { mustExist: true }).pipe(
      Flag.withAlias('i'),
      Flag.withDescription('Path to the input video'),
    ),

    outdir: Flag.Directory('outdir', { mustExist: true }).pipe(
      Flag.withAlias('o'),
      Flag.withDescription('Output directory for generated files'),
    ),

    suite: Flag.ChoiceWithValue('suite', [
      ['test-suite', testSuite],
    ] as const).pipe(
      Flag.withAlias('s'),
      Flag.withDescription('Suite to generate'),
      Flag.withDefault(testSuite),
    ),
  },
  ({ input, outdir, suite }) =>
    Effect.gen(function* () {
      const validator = yield* VideoValidator;
      const path = yield* Path;

      const now = yield* Clock.currentTimeMillis;
      const metadata = yield* validator.validateVideo(input);
      const runDir = path.join(outdir, 'runs', String(now));
      yield* Effect.forEach(
        suite,
        (config) =>
          Effect.gen(function* () {
            const transcoder = yield* VideoTranscoder.make.pipe(
              Effect.provideService(VideoTranscoderConfig, config),
            );

            return yield* transcoder.transcode({
              input,
              outputDir: path.join(runDir, configToName(config)),
              metadata,
            });
          }),
        { concurrency: 1, discard: true },
      );
    }),
).pipe(Command.withDescription('Generate a video transcoding suite'));

const configToName = (config: VideoTranscoderConfigService) =>
  `SEGMENT_DURATION_SECONDS-${config.SEGMENT_DURATION_SECONDS}_crf-${config.crf}_bf-${config.bf}_refs-${config.refs}_preset-${config.preset}_renditionShortSide-${config.renditionShortSide.join(',')}_threads-${config.threads}_tune-${config.tune ? config.tune.join(',') : 'null'}_useMehd-${config.useMehd}_slices-${config.slices}_bPyramid-${config.bPyramid}`;

const cli = Command.make('cli').pipe(Command.withSubcommands([gen]));

cli.pipe(
  Command.run({ version: '1.0.0' }),
  Effect.provide(Layer.provideMerge(VideoValidator.Layer, BunServices.layer)),
  BunRuntime.runMain,
);
