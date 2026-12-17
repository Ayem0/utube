import * as Cloudflare from '@alchemy.run/cloudflare';
import { Hyperdrive, UploadsBucket } from '@repo/infra/ressources';
import { VideoStorageGatewayWorker } from '@repo/infra/workers';
import { Config, Effect } from 'effect';

export const Api = Cloudflare.Worker(
  'Api',
  Effect.gen(function* () {
    const videoStorageWorker = yield* VideoStorageGatewayWorker;
    return {
      env: {
        HYPERDRIVE: Hyperdrive,
        VIDEO_PLAYBACK_SECRET: Config.String('VIDEO_PLAYBACK_SECRET'),
        BETTER_AUTH_URL: Config.String('BETTER_AUTH_URL'),
        BETTER_AUTH_SECRET: Config.String('BETTER_AUTH_SECRET'),
        S3Credentials: Cloudflare.R2.S3Credentials(UploadsBucket, {
          access: 'write',
        }),
        VIDEO_BUCKET_URL: videoStorageWorker.url.as<string>(),
      },
      dev: {
        port: 3001,
      },
      compatibility: {
        flags: ['nodejs_compat'],
        date: '2026-09-08',
      },
      observability: {
        enabled: true,
        traces: {
          enabled: true,
        },
      },
      main: './apps/api/src/index.ts',
    };
  }),
);

export type ApiEnv = Cloudflare.InferEnv<typeof Api>;
