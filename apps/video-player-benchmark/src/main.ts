import { videoFeatures } from '@repo/video-player/feature/core/video-features';
import { createPlayer } from '@repo/video-player/player/player';

const video = document.querySelector('video')!;

// video.playbackRate = 2;
// video.controls = false;
const videoPlayer = createPlayer({
  features: videoFeatures,
  engineOptions: { quality: -1 },
  featureOptions: { playback: { stateArgs: [2, true] } },
});

videoPlayer.attach(video);

videoPlayer.loadSource({
  hls: 'http://localhost:7777/1797906699257/SEGMENT_DURATION_SECONDS-4_crf-21_bf-0_refs-2_preset-medium_renditionShortSide-2160_threads-8_tune-fastdecode_useMehd-true_slices-8_bPyramid-null/dash/media_0.m3u8',
});

let previousFrame: VideoFrameCallbackMetadata | undefined;

let processingDurations: number[] = [];
let presentationIntervals: number[] = [];

let callbacks = 0;
let presentedFrames = 0;
let missedCallbacks = 0;

const onFrame: VideoFrameRequestCallback = (_, frame) => {
  callbacks++;

  if (frame.processingDuration !== undefined) {
    processingDurations.push(frame.processingDuration * 1000);
  }

  if (previousFrame) {
    const delta = frame.presentedFrames - previousFrame.presentedFrames;

    if (delta > 0) {
      presentedFrames += delta;
      missedCallbacks += delta - 1;

      if (frame.mediaTime > previousFrame.mediaTime) {
        presentationIntervals.push(
          (frame.presentationTime - previousFrame.presentationTime) / delta,
        );
      }
    }
  }

  previousFrame = frame;

  video.requestVideoFrameCallback(onFrame);
};

video.requestVideoFrameCallback(onFrame);

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1]!;
};

let previousQuality = video.getVideoPlaybackQuality();
let previousTime = performance.now();

setInterval(() => {
  const now = performance.now();
  const elapsed = (now - previousTime) / 1000;

  const quality = video.getVideoPlaybackQuality();

  const total = quality.totalVideoFrames - previousQuality.totalVideoFrames;

  const dropped =
    quality.droppedVideoFrames - previousQuality.droppedVideoFrames;

  if (processingDurations.length && total > 0) {
    console.table({
      playbackRate: video.playbackRate,
      targetFPS: 60 * video.playbackRate,

      totalFrameRate: (total / elapsed).toFixed(2),
      presentedFPS: (presentedFrames / elapsed).toFixed(2),
      callbackFPS: (callbacks / elapsed).toFixed(2),

      missedCallbacks,
      droppedFrames: dropped,
      dropRate: `${((dropped / total) * 100).toFixed(2)}%`,

      processingAvg: `${average(processingDurations).toFixed(2)} ms`,

      processingP50: `${percentile(processingDurations, 0.5).toFixed(2)} ms`,

      processingP95: `${percentile(processingDurations, 0.95).toFixed(2)} ms`,

      processingP99: `${percentile(processingDurations, 0.99).toFixed(2)} ms`,

      presentationInterval: presentationIntervals.length
        ? `${average(presentationIntervals).toFixed(2)} ms`
        : 'N/A',
    });
  }

  previousQuality = quality;
  previousTime = now;

  processingDurations = [];
  presentationIntervals = [];

  callbacks = 0;
  presentedFrames = 0;
  missedCallbacks = 0;
}, 3000);
