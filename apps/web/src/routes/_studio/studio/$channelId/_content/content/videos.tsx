import { VideoTable } from '@/components/studio/content/video-table';
import { getStudioVideosQueryOptions } from '@/lib/queries/get-studio-videos';
import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { Effect, Schema } from 'effect';

// const searchSchema = z.object({
//   page: z.number().default(0).catch(0),
//   size: z.literal(10).or(z.literal(25)).or(z.literal(50)).default(10).catch(10),
//   videoId: z.uuidv7().optional().catch(undefined),
//   up: z.boolean().optional().default(false).catch(false),
// });

const searchSchema = Schema.toStandardSchemaV1(
  Schema.Struct({
    page: Schema.Finite.pipe(
      Schema.catchDecoding(() => Effect.succeedSome(0)),
      Schema.withDecodingDefaultType(Effect.succeed(0)),
    ),
    size: Schema.Literals([10, 25, 50]).pipe(
      Schema.catchDecoding(() => Effect.succeedSome(10)),
      Schema.withDecodingDefaultType(Effect.succeed(10 as const)),
    ),
    videoId: Schema.UndefinedOr(Schema.String.check(Schema.isUUID(7))).pipe(
      Schema.catchDecoding(() => Effect.succeedSome(undefined)),
      Schema.withDecodingDefaultType(Effect.undefined),
    ),
    up: Schema.UndefinedOr(Schema.Boolean).pipe(
      Schema.catchDecoding(() => Effect.succeedSome(false)),
      Schema.withDecodingDefaultType(Effect.succeed(false)),
    ),
  }),
);

export const Route = createFileRoute(
  '/_studio/studio/$channelId/_content/content/videos',
)({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      stripSearchParams({
        page: 0,
        size: 10,
        videoId: undefined,
        up: false,
      }),
    ],
  },
  loaderDeps: ({ search }) => search,
  loader: ({ context, params, deps }) => {
    context.queryClient.ensureQueryData(
      getStudioVideosQueryOptions(params.channelId, {
        index: deps.page,
        size: deps.size,
      }),
    );
  },
  component: RouteComponent,
});

function RouteComponent() {
  return <VideoTable />;
}
