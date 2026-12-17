import type {
  LevelsUpdatedData,
  LevelSwitchedData,
  LevelUpdatedData,
  ManifestParsedData,
} from 'hls.js';
import Hls, {
  Events,
  type BufferAppendedData,
  type BufferFlushedData,
} from 'hls.js';
import type { VideoQuality, VideoSource } from '../types';
import type { EngineOptions } from './engine';
import { Engine, type LoadSourceOptions } from './engine';

export class HlsEngine extends Engine {
  private hls: Hls;
  private qualities: VideoQuality[] = [];
  private videoEl: HTMLVideoElement | null = null;
  private startPosition = 0;
  private token: string | null = null;

  constructor(defaultState: EngineOptions) {
    super(defaultState);
    this.hls = new Hls({
      enableWorker: true,
      startLevel: defaultState.quality,
      maxBufferLength: 60,
      maxMaxBufferLength: 120,
      maxBufferSize: 120 * 1000 * 1000,
      capLevelToPlayerSize: true,
      capLevelOnFPSDrop: true,
      autoStartLoad: false,
      xhrSetup: (xhr, url) => {
        const url2 = new URL(url);
        if (this.token) {
          url2.searchParams.set('verify', this.token);
        }
        return xhr.open('GET', url2.toString());
      },
    });
    this.initListeners();
  }

  /** Load the source  */
  public loadSource = (source: VideoSource, options?: LoadSourceOptions) => {
    this.resetState();
    if (source.hls) {
      this.hls.loadSource(source.hls);
      this.startPosition = options?.startPosition ?? 0;
    }
  };

  public setToken = (token: string) => {
    this.token = token;
  };

  // public setStartPosition = (seconds: number) => {
  //   this.startPosition = seconds;
  // };

  public attachMedia = (video: HTMLVideoElement) => {
    if (this.videoEl) this.detachMedia();
    this.videoEl = video;
    this.hls.attachMedia(this.videoEl);

    let waitingSince: number | undefined;

    video.addEventListener('waiting', () => {
      waitingSince ??= performance.now();

      const { currentTime, buffered } = video;
      const quality = video.getVideoPlaybackQuality();

      let bufferAhead = 0;

      for (let i = 0; i < buffered.length; i++) {
        if (buffered.start(i) <= currentTime && buffered.end(i) > currentTime) {
          bufferAhead = buffered.end(i) - currentTime;
          break;
        }
      }

      console.table({
        currentTime,
        bufferAhead,
        seeking: video.seeking,
        readyState: video.readyState,
        droppedFrames: quality.droppedVideoFrames,
        totalFrames: quality.totalVideoFrames,
        dropRate: quality.totalVideoFrames
          ? (
              (quality.droppedVideoFrames / quality.totalVideoFrames) *
              100
            ).toFixed(2) + '%'
          : '0%',
      });
    });

    video.addEventListener('playing', () => {
      if (waitingSince === undefined) return;

      console.log(
        `Waiting duration: ${(performance.now() - waitingSince).toFixed(2)} ms`,
      );

      waitingSince = undefined;
    });

    video.addEventListener('pause', () => {
      waitingSince = undefined;
    });
  };

  public detachMedia = () => {
    this.hls.detachMedia();
    this.videoEl = null;
  };

  /** Set quality to specific quality index */
  public setQuality = (qualityIndex: number) => {
    console.log(
      'qualityIndex',
      qualityIndex,
      'current hls level',
      this.hls.currentLevel,
      'auto level enabled',
      this.hls.autoLevelEnabled,
    );
    if (qualityIndex < -1 || qualityIndex >= this.hls.levels.length) return;

    const wasAuto = this.hls.autoLevelEnabled;

    if (qualityIndex === -1 && wasAuto) return;
    if (!wasAuto && qualityIndex === this.hls.currentLevel) return;

    this.hls.currentLevel = qualityIndex;
    if (wasAuto && qualityIndex !== -1) {
      this.emitQualityChange(qualityIndex);
    }
    if (!wasAuto && qualityIndex === -1) {
      this.emitQualityChange(this.hls.currentLevel);
    }

    // Trigger a seek to avoid Chromium browsers freezing the video until next keyframe
    // https://github.com/video-dev/hls.js/issues/3596
    this.hls.once(Hls.Events.BUFFER_APPENDED, () => {
      if (this.videoEl) {
        const t = this.videoEl.currentTime;
        this.videoEl.currentTime = t;
      }
    });
  };

  /** Get current quality index */
  public getCurrentQuality = (manualLevel?: number): VideoQuality | null => {
    const index = manualLevel ?? this.hls.currentLevel;
    const level = this.hls.levels[index];
    if (!level) return null;
    return {
      index: index,
      height: level.height,
      frameRate: level.frameRate,
    };
  };

  /** Get auto selection */
  public getIsAuto = () => {
    return this.hls.autoLevelEnabled;
  };

  /**
   * Get available video qualities
   * @returns loaded qualities or empty array
   */
  public getQualities = () => {
    return this.qualities;
  };

  /** Destroy engine instance */
  public destroy = () => {
    this.destroyHls();
    this.clearListeners();
  };

  /** Destroy hls instance */
  private destroyHls = () => {
    this.destroyListeners();
    this.hls.destroy();
    this.resetState();
  };

  /** Reset engine internal state */
  private resetState = () => {
    this.qualities = [];
    this.emit('qualitiesChanged', []);
  };

  private initListeners = () => {
    this.hls.on(Events.MANIFEST_PARSED, this.onManifestParsed);
    this.hls.on(Events.LEVEL_UPDATED, this.onLevelUpdated);
    this.hls.on(Events.LEVEL_SWITCHED, this.onLevelSwitched);
    this.hls.on(Events.LEVELS_UPDATED, this.onLevelsUpdated);
    this.hls.on(Events.BUFFER_APPENDED, this.onBufferAppended);
    this.hls.on(Events.BUFFER_FLUSHED, this.onBufferFlushed);
  };

  private destroyListeners = () => {
    this.hls.off(Events.MANIFEST_PARSED, this.onManifestParsed);
    this.hls.off(Events.LEVEL_UPDATED, this.onLevelUpdated);
    this.hls.off(Events.LEVEL_SWITCHED, this.onLevelSwitched);
    this.hls.off(Events.LEVELS_UPDATED, this.onLevelsUpdated);
    this.hls.off(Events.BUFFER_APPENDED, this.onBufferAppended);
    this.hls.off(Events.BUFFER_FLUSHED, this.onBufferFlushed);
  };

  private onBufferFlushed = (
    event: Events.BUFFER_FLUSHED,
    data: BufferFlushedData,
  ) => {
    console.log('HLS BUFFER_FLUSHED');
    if (this.videoEl) {
      this.emit('bufferedEnd', getMaxBufferedEnd(this.videoEl));
    }
  };

  private onBufferAppended = (
    event: Events.BUFFER_APPENDED,
    data: BufferAppendedData,
  ) => {
    console.log('HLS BUFFER_APPENDED');
    if (this.videoEl) {
      this.emit('bufferedEnd', getMaxBufferedEnd(this.videoEl));
    }
  };

  private onLevelsUpdated = (
    event: Events.LEVELS_UPDATED,
    data: LevelsUpdatedData,
  ) => {
    console.log('HLS LEVELS_UPDATED', data.levels);
    this.qualities = data.levels.map((level, i) => ({
      index: i,
      height: level.height,
      frameRate: level.frameRate,
    }));
    this.emit('qualitiesChanged', this.qualities);
  };

  private onManifestParsed = (
    _: Events.MANIFEST_PARSED,
    data: ManifestParsedData,
  ) => {
    console.log('HLS MANIFEST_PARSED', data);
    this.qualities = data.levels.map((level, i) => ({
      index: i,
      height: level.height,
      frameRate: level.frameRate,
    }));
    this.emit('qualitiesChanged', this.qualities);
    this.hls.startLoad(this.startPosition);
  };

  private onLevelUpdated = (
    _: Events.LEVEL_UPDATED,
    data: LevelUpdatedData,
  ) => {
    console.log('HLS LEVEL_UPDATED', data);
  };

  private onLevelSwitched = (
    _: Events.LEVEL_SWITCHED,
    data: LevelSwitchedData,
  ) => {
    this.emitQualityChange();
  };

  private emitQualityChange = (manualLevel?: number) => {
    const quality = this.getCurrentQuality(manualLevel);
    if (quality) {
      this.emit('qualityChanged', quality);
    }
  };
}

function getMaxBufferedEnd(video: HTMLVideoElement) {
  let maxEnd = 0;
  for (let i = 0; i < video.buffered.length; i++) {
    maxEnd = Math.max(maxEnd, video.buffered.end(i));
  }
  if (video.duration - maxEnd < 0.1) {
    return video.duration;
  }
  return maxEnd;
}
