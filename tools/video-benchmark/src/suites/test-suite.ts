import type { VideoTranscoderConfigService } from '@repo/services/video/video-transcoder-config';

const base: VideoTranscoderConfigService = {
  bf: 2,
  crf: 21,
  preset: 'medium',
  refs: 2,
  renditionShortSide: [2160],
  SEGMENT_DURATION_SECONDS: 4,
  threads: 8,
  tune: ['fastdecode'],
  useMehd: true,
  slices: null,
  bPyramid: null,
};

export const testSuite: VideoTranscoderConfigService[] = [
  // Baseline
  { ...base },

  // B-frame optimization
  { ...base, bf: 0 },
  { ...base, bf: 1 },
  { ...base, bPyramid: 'none' },

  // Reference frames
  { ...base, bf: 0, refs: 1 },

  // Quantization
  { ...base, bf: 0, crf: 23 },
  { ...base, bf: 0, crf: 25 },

  // Frame threading with slices
  { ...base, bf: 0, slices: 4 },
  { ...base, bf: 0, slices: 8 },

  // Potential low-delay slice threading
  { ...base, bf: 0, slices: 4, useMehd: false },
  { ...base, bf: 0, slices: 8, useMehd: false },
  { ...base, bf: 0, slices: 12, useMehd: false },
];
