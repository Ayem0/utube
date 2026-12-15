import type { VideoProcessingResult } from '@repo/contracts/schemas/video-processing';
import { WithWorkflowError } from '@repo/infra/workflows';
import { AssetRepository } from '@repo/services/asset/asset-repository';
import { DB } from '@repo/services/db/db';
import { VideoPlaybackRepository } from '@repo/services/video/video-playback-repository';
import { VideoProcessingAttemptRepository } from '@repo/services/video/video-processing-attempt-repository';
import { VideoRepository } from '@repo/services/video/video-repository';
import { Effect, Layer } from 'effect';

export const ProcessingStateLive = Layer.mergeAll(
  AssetRepository.Layer,
  VideoPlaybackRepository.Layer,
  VideoProcessingAttemptRepository.Layer,
  VideoRepository.Layer,
).pipe(Layer.provideMerge(DB.Layer));

export const startValidation = Effect.fn(
  function* (assetId: string) {
    const db = yield* DB;
    const assets = yield* AssetRepository;
    const videos = yield* VideoRepository;
    return yield* db.withTransaction(
      Effect.gen(function* () {
        const asset = yield* assets.updateAssetStatus({
          id: assetId,
          transition: 'startValidation',
        });
        const video = yield* videos.getBySourceVideoAssetId({
          sourceVideoAssetId: asset.id,
        });
        return {
          assetKey: asset.key,
          userId: asset.ownerUserId,
          channelId: video.channelId,
          videoId: video.id,
          active:
            asset.status === 'validating' || asset.status === 'processing',
        };
      }),
    );
  },
  Effect.provide(ProcessingStateLive),
  WithWorkflowError('start-validation'),
);

export const failValidation = Effect.fn(
  function* (assetId: string) {
    const assets = yield* AssetRepository;
    yield* assets.updateAssetStatus({
      id: assetId,
      transition: 'failValidation',
    });
  },
  Effect.provide(ProcessingStateLive),
  WithWorkflowError('fail-validation'),
);

export const startAttempt = Effect.fn(
  function* (params: {
    assetId: string;
    executionId: string;
    attemptNumber: number;
  }) {
    const db = yield* DB;
    const assets = yield* AssetRepository;
    const attempts = yield* VideoProcessingAttemptRepository;
    const videos = yield* VideoRepository;
    return yield* db.withTransaction(
      Effect.gen(function* () {
        // Serialize attempt creation and completion on the asset, including replays.
        const asset = yield* assets.updateAssetStatus({
          id: params.assetId,
          transition: 'startProcessing',
        });
        if (asset.status !== 'processing') return { action: 'stop' } as const;

        const video = yield* videos.getBySourceVideoAssetId({
          sourceVideoAssetId: asset.id,
        });
        const latest = video.latestProcessingAttemptId
          ? yield* attempts.getById(video.latestProcessingAttemptId)
          : undefined;
        if (latest) {
          if (latest.executionId !== params.executionId)
            return { action: 'stop' } as const;
          if (latest.attemptNumber > params.attemptNumber)
            return { action: 'skip' } as const;
          if (latest.attemptNumber < params.attemptNumber) {
            const canRetry = latest.status === 'failed' && latest.retryable;
            if (
              !canRetry ||
              params.attemptNumber !== latest.attemptNumber + 1
            ) {
              return { action: 'stop' } as const;
            }
          }
        }

        const attempt =
          latest?.attemptNumber === params.attemptNumber
            ? latest
            : yield* attempts.getOrCreate(params);
        if (attempt.status !== 'running') {
          return attempt.status === 'failed' && attempt.retryable
            ? ({ action: 'skip' } as const)
            : ({ action: 'stop' } as const);
        }
        if (video.latestProcessingAttemptId !== attempt.id) {
          yield* videos.updateInternal({
            videoId: video.id,
            values: { latestProcessingAttemptId: attempt.id },
          });
        }
        return { action: 'run', attemptId: attempt.id } as const;
      }),
    );
  },
  Effect.provide(ProcessingStateLive),
  WithWorkflowError('start-attempt'),
);

export const finishAttempt = Effect.fn(
  function* ({
    assetId,
    attemptId,
    result,
    lastAttempt,
  }: {
    assetId: string;
    attemptId: string;
    result: VideoProcessingResult;
    lastAttempt: boolean;
  }) {
    const db = yield* DB;
    const assets = yield* AssetRepository;
    const attempts = yield* VideoProcessingAttemptRepository;
    const videos = yield* VideoRepository;
    const playbacks = yield* VideoPlaybackRepository;
    return yield* db.withTransaction(
      Effect.gen(function* () {
        const asset = yield* assets.getById({ assetId, forUpdate: true });
        if (asset.status !== 'processing') return false;
        const video = yield* videos.getBySourceVideoAssetId({
          sourceVideoAssetId: assetId,
        });
        if (video.latestProcessingAttemptId !== attemptId) return false;

        const completedAt = new Date();
        const attempt = yield* attempts.update({
          id: attemptId,
          values: result.success
            ? { status: 'succeeded', completedAt }
            : {
                status: 'failed',
                completedAt,
                retryable: result.retryable,
                failureMessage: result.reason,
              },
        });

        // The persisted result wins if a timeout and a late completion disagree.
        if (attempt.status === 'failed') {
          if (attempt.retryable && !lastAttempt) return true;
          yield* assets.updateAssetStatus({
            id: assetId,
            transition: 'failProcessing',
          });
        } else if (attempt.status === 'succeeded' && result.success) {
          const playback = yield* playbacks.getOrCreate({
            attemptId,
            ...result.values,
          });
          yield* videos.setPlaybackIdByAssetId({
            assetId,
            playbackId: playback.id,
          });
          yield* assets.updateAssetStatus({
            id: assetId,
            transition: 'completeProcessing',
          });
        }
        return false;
      }),
    );
  },
  Effect.provide(ProcessingStateLive),
  WithWorkflowError('finish-attempt'),
);
