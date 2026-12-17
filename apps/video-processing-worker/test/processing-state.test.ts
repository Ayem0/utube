// import { AssetRepository } from '@repo/services/asset/asset-repository';
// import { DBConfig } from '@repo/services/db/db';
// import { VideoProcessingAttemptRepository } from '@repo/services/video/video-processing-attempt-repository';
// import { VideoRepository } from '@repo/services/video/video-repository';
// import { SQL } from 'bun';
// import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
// import { Effect, Layer, Redacted, References } from 'effect';
// import {
//   failValidation,
//   finishAttempt,
//   ProcessingStateLive,
//   startAttempt,
//   startValidation,
// } from '../src/processing-state';

// const databaseUrl = process.env.TEST_DATABASE_URL;
// describe.skipIf(!databaseUrl)('video processing state in PostgreSQL', () => {
//   const schema = 'replay_' + crypto.randomUUID().replaceAll('-', '');
//   const url = new URL(databaseUrl ?? 'postgres://localhost');
//   const sql = new SQL({ url: url.href, max: 1 });
//   url.searchParams.set('options', '-c search_path=' + schema);
//   const config = Layer.succeed(DBConfig, { url: Redacted.make(url.href) });
//   const run = <A, E>(effect: Effect.Effect<A, E, DBConfig>) =>
//     Effect.runPromise(
//       effect.pipe(
//         Effect.provide(config),
//         Effect.provideService(References.MinimumLogLevel, 'Warn'),
//       ),
//     );
//   const query = <A, E>(effect: Effect.Effect<A, E, Layer.Success<typeof ProcessingStateLive>>) =>
//     run(effect.pipe(Effect.provide(ProcessingStateLive)));

//   const channelId = crypto.randomUUID();
//   beforeAll(async () => {
//     await sql.unsafe(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`).simple();
//     const migrations = new Bun.Glob('*/migration.sql');
//     const cwd = import.meta.dir + '/../../../packages/db/drizzle';
//     for (const file of Array.from(migrations.scanSync({ cwd })).sort()) {
//       await sql.unsafe(await Bun.file(cwd + '/' + file).text()).simple();
//     }
//     await sql`INSERT INTO "user" (id, name, email) VALUES ('owner', 'Owner', 'owner@example.test')`;
//     await sql`INSERT INTO channel (id, user_id, name, alias) VALUES (${channelId}, 'owner', 'Channel', 'channel')`;
//   });
//   afterAll(async () => {
//     await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
//     await sql.close();
//   });

//   async function seed(withVideo = true) {
//     const assetId = crypto.randomUUID();
//     const videoId = crypto.randomUUID();
//     await sql`INSERT INTO asset (id, owner_user_id, mime_type, declare_size_bytes, type, status, upload_expires_at, key)
//       VALUES (${assetId}, 'owner', 'video/mp4', 42, 'video', 'uploaded', now(), ${assetId})`;
//     if (withVideo) {
//       await sql`INSERT INTO video (id, channel_id, source_video_asset_id, title)
//         VALUES (${videoId}, ${channelId}, ${assetId}, 'Video')`;
//     }
//     return { assetId, videoId, executionId: crypto.randomUUID(), attemptNumber: 1 };
//   }

//   const success = {
//     success: true,
//     values: {
//       dashManifestKey: 'dash',
//       hlsMasterKey: 'hls',
//       storyboardKey: 'story',
//       renditions: [],
//     },
//   } as const;
//   const timeout = { success: false, reason: 'TIMEOUT', retryable: true } as const;

//   test('missing video rolls back the validating transition', async () => {
//     const { assetId } = await seed(false);
//     const error = await run(Effect.flip(startValidation(assetId)));
//     expect(error.cause).toMatchObject({ _tag: 'DBNotFoundError' });
//     const [row] = await sql`SELECT status FROM asset WHERE id = ${assetId}`;
//     expect(row.status).toBe('uploaded');
//   });

//   test('replay returns the original asset without a write, missing rows still fail', async () => {
//     const { assetId } = await seed();
//     await query(
//       Effect.gen(function* () {
//         const assets = yield* AssetRepository;
//         const validate = assets.updateAssetStatus({ id: assetId, transition: 'startValidation' });
//         const asset = yield* validate;
//         expect(asset.status).toBe('validating');
//         expect(yield* validate).toEqual(asset);
//         expect(
//           yield* assets.updateAssetStatus({ id: assetId, transition: 'completeProcessing' }),
//         ).toEqual(asset);
//         const missing = yield* Effect.flip(
//           assets.updateAssetStatus({ id: crypto.randomUUID(), transition: 'startValidation' }),
//         );
//         expect(missing._tag).toBe('DBNotFoundError');
//       }),
//     );
//   });

//   test('retries preserve failure details and stale attempts cannot publish playback', async () => {
//     const params = await seed();
//     const { assetId, videoId } = params;
//     const context = await run(startValidation(assetId));
//     expect(context).toMatchObject({
//       assetKey: assetId,
//       userId: 'owner',
//       videoId,
//       channelId,
//       active: true,
//     });
//     expect(await run(startValidation(assetId))).toEqual(context);
//     const first = await run(startAttempt(params));
//     if (first.action !== 'run') throw new Error('Expected first attempt');
//     expect(await run(startAttempt(params))).toEqual(first);
//     const finish = { assetId, attemptId: first.attemptId, lastAttempt: false };
//     expect(await run(finishAttempt({ ...finish, result: timeout }))).toBe(true);
//     await query(
//       Effect.gen(function* () {
//         const attempts = yield* VideoProcessingAttemptRepository;
//         const failed = yield* attempts.getById(first.attemptId);
//         expect(failed).toMatchObject({
//           status: 'failed',
//           retryable: true,
//           failureMessage: 'TIMEOUT',
//         });
//         expect(
//           yield* attempts.update({
//             id: first.attemptId,
//             values: { status: 'succeeded', completedAt: new Date(0) },
//           }),
//         ).toEqual(failed);
//         expect(
//           yield* attempts.update({
//             id: first.attemptId,
//             values: {
//               status: 'failed',
//               retryable: false,
//               failureMessage: 'changed',
//               completedAt: new Date(0),
//             },
//           }),
//         ).toEqual(failed);
//       }),
//     );
//     expect(await run(startAttempt(params))).toEqual({ action: 'skip' });
//     const second = await run(startAttempt({ ...params, attemptNumber: 2 }));
//     if (second.action !== 'run') throw new Error('Expected second attempt');
//     expect(await run(startAttempt(params))).toEqual({ action: 'skip' });
//     await run(finishAttempt({ ...finish, result: success }));
//     const studio = VideoRepository.use((videos) =>
//       videos.getStudioById({ channelId, videoId, userId: 'owner' }),
//     );
//     expect(await query(studio)).toMatchObject({
//       sourceVideoAsset: { status: 'processing' },
//       latestProcessingAttempt: { id: second.attemptId, status: 'running' },
//       playback: null,
//     });
//     const done = { ...finish, attemptId: second.attemptId, result: success };
//     await run(finishAttempt(done));
//     await run(finishAttempt(done));
//     await run(finishAttempt({ ...done, result: timeout }));
//     expect(await query(studio)).toMatchObject({
//       sourceVideoAsset: { status: 'ready' },
//       latestProcessingAttempt: { status: 'succeeded' },
//       playback: { attemptId: second.attemptId },
//     });
//     expect((await run(startValidation(assetId))).active).toBe(false);
//     expect(await run(startAttempt(params))).toEqual({ action: 'stop' });
//   });

//   test('validation failure is terminal even when the start activity replays', async () => {
//     const params = await seed();
//     await run(startValidation(params.assetId));
//     await run(failValidation(params.assetId));
//     await run(failValidation(params.assetId));
//     expect((await run(startValidation(params.assetId))).active).toBe(false);
//     expect(await run(startAttempt(params))).toEqual({ action: 'stop' });
//     const [row] = await sql`SELECT status FROM asset WHERE id = ${params.assetId}`;
//     expect(row.status).toBe('failed');
//   });

//   test('a late validation failure cannot overwrite processing', async () => {
//     const params = await seed();
//     await run(startValidation(params.assetId));
//     await run(startAttempt(params));
//     await run(failValidation(params.assetId));
//     const [row] = await sql`SELECT status FROM asset WHERE id = ${params.assetId}`;
//     expect(row.status).toBe('processing');
//   });

//   test('concurrent success and failure commit one consistent outcome', async () => {
//     const params = await seed();
//     await run(startValidation(params.assetId));
//     const attempt = await run(startAttempt(params));
//     if (attempt.action !== 'run') throw new Error('Expected running attempt');
//     const finish = { assetId: params.assetId, attemptId: attempt.attemptId, lastAttempt: false };
//     await Promise.all([
//       run(finishAttempt({ ...finish, result: success })),
//       run(finishAttempt({ ...finish, result: { ...timeout, retryable: false } })),
//     ]);
//     const [row] = await sql`SELECT a.status AS asset, t.status AS attempt,
//         v.current_playback_id IS NOT NULL AS playback
//       FROM asset a JOIN video v ON v.source_video_asset_id = a.id
//       JOIN video_processing_attempt t ON t.id = v.latest_processing_attempt_id
//       WHERE a.id = ${params.assetId}`;
//     expect([
//       { asset: 'ready', attempt: 'succeeded', playback: true },
//       { asset: 'failed', attempt: 'failed', playback: false },
//     ]).toContainEqual(row);
//   });

//   test('concurrent starts reuse one attempt and terminal failure wins over a late success', async () => {
//     const params = await seed();
//     const { assetId } = params;
//     await run(startValidation(assetId));
//     const [a, b] = await Promise.all([run(startAttempt(params)), run(startAttempt(params))]);
//     expect(a).toEqual(b);
//     if (a.action !== 'run') throw new Error('Expected running attempt');
//     const finish = { assetId, attemptId: a.attemptId, lastAttempt: true };
//     expect(await run(finishAttempt({ ...finish, result: timeout }))).toBe(false);
//     await run(finishAttempt({ ...finish, result: success }));
//     const [row] = await sql`SELECT status FROM asset WHERE id = ${assetId}`;
//     expect(row.status).toBe('failed');
//     expect(await sql`SELECT id FROM video_playback WHERE attempt_id = ${a.attemptId}`).toHaveLength(
//       0,
//     );
//   });
// });
