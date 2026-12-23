import { Context, Layer } from 'effect';

type TuneOptions =
  | 'fastdecode'
  | 'zerolatency'
  | 'film'
  | 'animation'
  | 'grain'
  | 'stillimage'
  | 'psnr'
  | 'ssim';

type Preset =
  | 'ultrafast'
  | 'veryfast'
  | 'faster'
  | 'fast'
  | 'medium'
  | 'slow'
  | 'slower'
  | 'veryslow'
  | 'placebo';

type RenditionShortSide = 144 | 240 | 360 | 480 | 720 | 1080 | 1440 | 2160;

export interface VideoTranscoderConfigService {
  readonly SEGMENT_DURATION_SECONDS: number;
  readonly bf: number;
  readonly refs: number;
  readonly preset: Preset;
  readonly tune: TuneOptions[] | null;
  readonly threads: number;
  readonly crf: number;
  readonly useMehd: boolean;
  readonly renditionShortSide: RenditionShortSide[];
  readonly slices: number | null;
  readonly bPyramid: 'none' | 'strict' | 'normal' | null;
}

export class VideoTranscoderConfig extends Context.Service<
  VideoTranscoderConfig,
  VideoTranscoderConfigService
>()('VideoTranscoderConfig') {
  static Layer = Layer.succeed(this, {
    SEGMENT_DURATION_SECONDS: 4,
    bf: 2,
    crf: 21,
    preset: 'medium',
    refs: 2,
    threads: 2,
    tune: ['fastdecode'],
    useMehd: true,
    renditionShortSide: [144, 240, 360, 480, 720, 1080, 1440, 2160],
    slices: null,
    bPyramid: null,
  });
}
