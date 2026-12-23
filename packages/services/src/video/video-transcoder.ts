import type { VideoRenditions } from '@repo/domain/video/video-renditions';
import type {
  VideoMetadataAudioStream,
  VideoMetadataVideoStream,
  VideoMetadataValidated,
} from '@repo/domain/video/video-metadata';
import { Context, Effect, Layer, Stream } from 'effect';
import { VideoTranscodeError } from './video-errors';
import { VideoTranscoderConfig } from './video-transcoder-config';

import { FileSystem } from 'effect/FileSystem';
import type { PlatformError } from 'effect/PlatformError';
import { ChildProcess } from 'effect/process';
import type { ChildProcessSpawner } from 'effect/process/ChildProcessSpawner';

type Box = {
  type: string;
  start: number;
  body: number;
  end: number;
};

type ABREntry = {
  short: number;
  fps: number;
  maxrate: number;
  bufsize: number;
};

interface VideoTranscoderService {
  transcode: (params: {
    input: string;
    outputDir: string;
    metadata: VideoMetadataValidated;
  }) => Effect.Effect<
    VideoRenditions,
    VideoTranscodeError | PlatformError,
    ChildProcessSpawner
  >;
}

const make: Effect.Effect<
  VideoTranscoderService,
  never,
  VideoTranscoderConfig | FileSystem
> = Effect.gen(function* () {
  const config = yield* VideoTranscoderConfig;
  const fs = yield* FileSystem;

  function generateABREntries(stream: VideoMetadataVideoStream) {
    const entries: ABREntry[] = [];
    const sourceShort = Math.min(stream.width, stream.height);
    const sourceLong = Math.max(stream.width, stream.height);
    const ratio = sourceLong / sourceShort;

    config.renditionShortSide.forEach((short) => {
      if (sourceShort >= short) {
        const fps =
          short < 720 && stream.fps > 30 ? stream.fps / 2 : stream.fps;
        const long = Math.round(short * ratio);
        const estimatedBitrate = short * long * fps * 0.08;
        const maxrate = Math.round(estimatedBitrate * 1.5);
        const bufsize = Math.round(maxrate * 2);
        entries.push({
          bufsize: bufsize,
          fps: fps,
          short: short,
          maxrate: maxrate,
        });
      }
    });

    return entries;
  }

  // TODO can be improved to check every type of hdr content
  function isHDR(stream: VideoMetadataVideoStream): boolean {
    return (
      stream.color_transfer === 'smpte2084' ||
      stream.color_transfer === 'arib-std-b67'
    );
  }

  // TODO can be improved, normalize color if input is sdr but not bt709
  function buildNormalizationFilters(
    stream: VideoMetadataVideoStream,
  ): string[] {
    if (!isHDR(stream)) return [];

    // HDR -> linear-light RGB -> tone mapping -> SDR Rec.709
    return [
      'zscale=transfer=linear:npl=100',
      'format=gbrpf32le',
      'tonemap=tonemap=hable',
      'zscale=primaries=bt709:transfer=bt709:matrix=bt709',
      'format=yuv420p',
    ];
  }

  function buildArgs({
    audioStream,
    entries,
    input,
    outputDir,
    videoStream,
  }: {
    input: string;
    videoStream: VideoMetadataVideoStream;
    audioStream: VideoMetadataAudioStream | undefined;
    entries: ABREntry[];
    outputDir: string;
  }) {
    const filterComplex = buildFilterComplex(videoStream, entries);
    const isHDRVideo = isHDR(videoStream);
    const videoArgs = entries.flatMap((entry, i) =>
      buildVideoEncoderArgs(entry, i, isHDRVideo),
    );
    const audioArgs = buildAudioArgs(audioStream);
    const adaptation_sets = audioStream
      ? 'id=0,streams=v id=1,streams=a'
      : 'id=0,streams=v';
    return [
      '-y',
      '-i',
      input,
      '-map_metadata',
      '-1',
      '-filter_complex',
      filterComplex,
      '-filter_complex_threads',
      '2',
      ...videoArgs,
      ...audioArgs,
      '-adaptation_sets',
      adaptation_sets,
      '-f',
      'dash',
      '-seg_duration',
      String(config.SEGMENT_DURATION_SECONDS),
      '-use_template',
      '1',
      '-use_timeline',
      '1',
      '-remove_at_exit',
      '0',
      '-init_seg_name',
      '../cmaf/$RepresentationID$/init.m4s',
      '-media_seg_name',
      '../cmaf/$RepresentationID$/chunk_$Number%05d$.m4s',
      '-hls_playlist',
      '1',
      '-hls_master_name',
      '../hls/master.m3u8.tmp2',
      `${outputDir}/dash/manifest.mpd`,
    ];
  }

  function buildFilterComplex(
    videoStream: VideoMetadataVideoStream,
    entries: ABREntry[],
  ) {
    const labels = entries.map((_, i) => `[s${i}]`).join('');
    const normalizationFilters = buildNormalizationFilters(videoStream);
    const sourceFilters = [
      ...normalizationFilters,
      'setsar=sar:max=65535',
      `split=${entries.length}${labels}`,
    ];
    const source = `[0:${videoStream.index}]${sourceFilters.join(',')}`;
    const renditions = entries.map((entry, i) => {
      // scale to preserve input dar to the output and generate output with sar ~1:1
      const scale = `scale=w='if(gte(dar,1),2*round(${entry.short}*dar/2),${entry.short})':h='if(gte(dar,1),${entry.short},2*round(${entry.short}*dar/2))':flags=lanczos`;
      const filters = [scale, `fps=${entry.fps}`];

      return `[s${i}]${filters.join(',')}[v${i}]`;
    });

    return [source, ...renditions].join(';');
  }

  function buildVideoEncoderArgs(entry: ABREntry, i: number, hdr: boolean) {
    const gop = Math.ceil(entry.fps);

    const x264Params = [
      ...(config.bPyramid != null ? [`b-pyramid=${config.bPyramid}`] : []),

      ...(config.slices != null ? [`slices=${config.slices}`] : []),
    ];
    const args: string[] = [
      '-map',
      `[v${i}]`,
      `-threads:v:${i}`,
      String(config.threads),
      `-c:v:${i}`,
      'libx264',
      `-crf:v:${i}`,
      String(config.crf),
      `-maxrate:v:${i}`,
      `${entry.maxrate}`,
      `-bufsize:v:${i}`,
      `${entry.bufsize}`,
      `-g:v:${i}`,
      `${gop}`,
      `-sc_threshold:v:${i}`,
      '0',
      `-flags:v:${i}`,
      '+cgop',
      `-keyint_min:v:${i}`,
      `${gop}`,
      // Request keyframes at segment boundaries
      // TODO see if useful
      // `-force_key_frames:v:${i}`,
      // `expr:gte(t,n_forced*4)`,
      `-pix_fmt:v:${i}`,
      'yuv420p',
      `-preset:v:${i}`,
      config.preset,
      ...(config.tune != null ? [`-tune:v:${i}`, config.tune.join(',')] : []),
      `-refs:v:${i}`,
      String(config.refs),
      `-bf:v:${i}`,
      String(config.bf),

      ...(x264Params.length > 0
        ? [`-x264-params:v:${i}`, x264Params.join(':')]
        : []),
      // `-x264-params:v:${i}`,
      // "ref=2:bframes=2:b-pyramid=none:weightp=1:rc-lookahead=10:force-cfr=1",
      // 'ref=2:bframes=2',
    ];

    if (hdr) {
      args.push(
        `-color_primaries:v:${i}`,
        'bt709',
        `-color_trc:v:${i}`,
        'bt709',
        `-colorspace:v:${i}`,
        'bt709',
      );
    }

    return args;
  }

  function buildAudioArgs(audioStream: VideoMetadataAudioStream | undefined) {
    if (!audioStream) return [];

    const channels = Math.min(audioStream.channels, 2);
    const bitrate = channels === 2 ? '128k' : '80k';

    return [
      // Select the input audio stream
      '-map',
      `0:${audioStream.index}`,

      // AAC encoding
      '-c:a:0',
      'aac',
      '-b:a:0',
      bitrate,

      // Output channel count
      '-ac:a:0',
      String(channels),

      // Normalize sample rate
      '-ar:a:0',
      '48000',
    ];
  }

  function addFrameRateToMasterM3u8(input: string, ladder: ABREntry[]) {
    const lines = input.split('\n');
    let mediaIndex = 0;

    const patched = lines.map((line) => {
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        const fps = ladder[mediaIndex]?.fps;
        mediaIndex += 1;

        if (!fps) return line;
        if (line.includes('FRAME-RATE=')) return line;

        return `${line},FRAME-RATE=${fps.toFixed(3)}`;
      }

      return line;
    });

    return patched.join('\n');
  }

  // MEHD

  function createMehdBox(durationSeconds: number, movieTimeScale: number) {
    const box = Buffer.alloc(20);

    const duration = BigInt(Math.round(durationSeconds * movieTimeScale));

    box.writeUInt32BE(20, 0);
    box.write('mehd', 4, 'ascii');

    box.writeUInt8(1, 8);

    // Bytes 9–11 are already zero.
    box.writeBigUInt64BE(duration, 12);

    return box;
  }

  const addMehdToInitFile = Effect.fn(function* (
    bytes: Uint8Array<ArrayBufferLike>,
    durationSeconds: number,
  ) {
    const buffer = Buffer.from(bytes);
    const boxes = yield* parseBoxes(buffer);

    const moov = boxes.find((box) => box.type === 'moov');
    if (!moov) {
      return yield* new VideoTranscodeError({
        cause: 'No moov box found',
        message: 'No moov box found',
      });
    }

    const moovBoxes = yield* parseBoxes(buffer, moov.body, moov.end);
    const mvhd = moovBoxes.find((box) => box.type === 'mvhd');
    const mvex = moovBoxes.find((box) => box.type === 'mvex');

    if (!mvhd || !mvex) {
      return yield* new VideoTranscodeError({
        cause: 'No mvhd or mvex box found',
        message: 'No mvhd or mvex box found',
      });
    }

    const version = buffer.readUInt8(mvhd.body);

    const movieTimeScale = buffer.readUInt32BE(
      mvhd.body + (version === 1 ? 20 : 12),
    );

    const mehd = createMehdBox(durationSeconds, movieTimeScale);

    const output = Buffer.concat([
      buffer.subarray(0, mvex.body),
      mehd,
      buffer.subarray(mvex.body),
    ]);

    // Increase the parent movie box size.
    output.writeUInt32BE(
      buffer.readUInt32BE(moov.start) + mehd.length,
      moov.start,
    );

    // Increase the movie extends box size.
    output.writeUInt32BE(
      buffer.readUInt32BE(mvex.start) + mehd.length,
      mvex.start,
    );

    return output;
  });

  const addMehdToInitFiles = Effect.fn(function* ({
    entriesLength,
    initDir,
    playlistDir,
  }: {
    playlistDir: string;
    initDir: string;
    entriesLength: number;
  }) {
    for (let i = 0; i < entriesLength; i++) {
      const initPath = `${initDir}/${i}/init.m4s`;
      const playlist = yield* fs.readFileString(
        `${playlistDir}/media_${i}.m3u8`,
      );
      const init = yield* fs.readFile(initPath);
      const durationSeconds = yield* getPlaylistDurationSeconds(playlist);

      const initWithMehd = yield* addMehdToInitFile(init, durationSeconds);
      yield* fs.writeFile(initPath, initWithMehd);
    }
  });
  const makeDirectories = (dirs: string[]) =>
    Effect.forEach(
      dirs,
      (dir) =>
        fs.makeDirectory(dir, {
          recursive: true,
        }),
      { concurrency: 'unbounded' },
    );

  const getPlaylistDurationSeconds = Effect.fn(function* (playlist: string) {
    if (!playlist.includes('#EXT-X-ENDLIST')) {
      return yield* new VideoTranscodeError({
        cause: 'Expected a finalized VOD playlist',
        message: 'Expected a finalized VOD playlist',
      });
    }

    const matches = playlist.matchAll(/^#EXTINF:(\d+(?:\.\d+)?),/gm);

    let duration = 0;

    for (const match of matches) {
      duration += Number(match[1]);
    }

    if (duration <= 0) {
      return yield* new VideoTranscodeError({
        cause: 'Invalid playlist duration',
        message: 'Invalid playlist duration',
      });
    }

    return duration;
  });

  const parseBoxes = Effect.fn(function* (
    buffer: Buffer,
    start = 0,
    end = buffer.length,
  ) {
    const boxes: Box[] = [];

    while (start < end) {
      if (end - start < 8) {
        return yield* new VideoTranscodeError({
          cause: 'Invalid box header',
          message: 'Invalid box header',
        });
      }

      let size = buffer.readUInt32BE(start);
      const type = buffer.toString('latin1', start + 4, start + 8);

      let headerSize = 8;

      if (size === 1) {
        // Extended 64-bit box size.
        if (end - start < 16) {
          return yield* new VideoTranscodeError({
            cause: 'Invalid extended box header',
            message: 'Invalid extended box header',
          });
        }

        size = Number(buffer.readBigUInt64BE(start + 8));
        headerSize = 16;
      } else if (size === 0) {
        // Extends to the end of the file.
        size = buffer.length - start;
      }

      if (size < headerSize || size > end - start) {
        return yield* new VideoTranscodeError({
          cause: `Invalid ${type} box size`,
          message: `Invalid ${type} box size`,
        });
      }

      boxes.push({
        type,
        start,
        body: start + headerSize,
        end: start + size,
      });

      start += size;
    }

    return boxes;
  });

  return {
    transcode: Effect.fn('VideoTranscoder.transcode')(function* ({
      input,
      outputDir,
      metadata,
    }) {
      // TODO make buildFfmpegArgs an effect
      const entries = generateABREntries(metadata.videoStream);
      const args = buildArgs({
        audioStream: metadata.audioStream,
        entries,
        input,
        outputDir,
        videoStream: metadata.videoStream,
      });

      yield* Effect.log('Ladder:', entries);

      yield* makeDirectories([
        `${outputDir}/cmaf`,
        `${outputDir}/hls`,
        `${outputDir}/dash`,
        ...entries.map((_, i) => `${outputDir}/cmaf/${i}`),
        ...(metadata.audioStream
          ? [`${outputDir}/cmaf/${entries.length}`]
          : []),
      ]);

      const spawn = yield* ChildProcess.make('ffmpeg', args, {
        stderr: 'pipe',
        stdout: 'pipe',
      });

      const [exitCode, stderr] = yield* Effect.all(
        [spawn.exitCode, spawn.stderr.pipe(Stream.decodeText, Stream.mkString)],
        { concurrency: 'unbounded' },
      );

      if (exitCode !== 0) {
        yield* Effect.log(`ffmpeg exited with code : ${exitCode}`, stderr);
        return yield* new VideoTranscodeError({
          cause: stderr,
          message: `Ffmpeg exited with code : ${exitCode}`,
        });
      }

      const master = yield* fs.readFileString(
        `${outputDir}/hls/master.m3u8.tmp2`,
      );
      const patched = addFrameRateToMasterM3u8(master, entries);

      yield* fs.writeFileString(`${outputDir}/hls/master.m3u8`, patched);

      if (config.useMehd) {
        yield* Effect.log('Adding mehd to init files');
        yield* addMehdToInitFiles({
          entriesLength: entries.length,
          initDir: `${outputDir}/cmaf`,
          playlistDir: `${outputDir}/dash`,
        });
      }

      // TODO make a new child process that use ffprobe with the media playlist files or use ffmpeg stdout, and create the VideoRenditions from it
      // const spawn2 = yield* ChildProcess.make("ffprobe", [])

      // TODO
      return [] satisfies VideoRenditions;
    }, Effect.scoped),
  };
});

export class VideoTranscoder extends Context.Service<
  VideoTranscoder,
  VideoTranscoderService
>()('VideoTranscoder', {
  make: make,
}) {
  static Layer = Layer.effect(this, this.make).pipe(
    Layer.provide(VideoTranscoderConfig.Layer),
  );
}
