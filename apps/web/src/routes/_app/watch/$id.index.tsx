import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { WatchLayout } from '@/components/watch/watch-layout';
import { getWatchVideoQueryOptions } from '@/lib/queries/get-watch-video';
import { Effect, Schema } from 'effect';

// const searchSchema = z.object({
//   t: z.coerce.number().int().nonnegative().catch(0).default(0),
// });

const searchSchema = Schema.toStandardSchemaV1(
  Schema.Struct({
    t: Schema.Union([Schema.Finite, Schema.FiniteFromString])
      .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
      .pipe(
        Schema.catchDecoding(() => Effect.succeedSome(0)),
        Schema.withDecodingDefaultType(Effect.succeed(0)),
      ),
  }),
);

export const Route = createFileRoute('/_app/watch/$id/')({
  staticData: {
    sidebar: 'over',
  },
  loader: async ({ context, params }) =>
    await context.queryClient.fetchQuery(getWatchVideoQueryOptions(params.id)),
  component: RouteComponent,
  validateSearch: searchSchema,
  search: {
    middlewares: [
      stripSearchParams({
        t: 0,
      }),
    ],
  },
});

function RouteComponent() {
  const video = Route.useLoaderData();
  const { t } = Route.useSearch();
  if (!video) return <div>Video not found</div>;
  const videoDuration = video.duration ?? 0;
  const defaultTime = t > videoDuration ? videoDuration : t;
  return <WatchLayout video={video} defaultTime={defaultTime} />;
}
