import { VideoPlayer } from '@/components/video-player/video-player';
import { useAppForm } from '@/hooks/use-form';
import { getApi } from '@/lib/api/api';
import type { StudioFullVideo } from '@/lib/queries/get-studio-videos';
import { getStudioVideoQueryOptions } from '@/lib/queries/get-studio-videos';
import { useWs } from '@/lib/ws/ws-provider';
import type { UpdateVideoPayload } from '@repo/domain/video/video';
import { UpdateVideoSchemaValidator } from '@repo/domain/video/video';
import type { VideoVisibility } from '@repo/domain/video/video-visibility';
import { Button } from '@repo/ui/components/button';
import { FieldGroup } from '@repo/ui/components/field';
import { Spinner } from '@repo/ui/components/spinner';
import {
  Stepper,
  StepperContent,
  StepperList,
  StepperTrigger,
} from '@repo/ui/components/stepper';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

export function VideoEditor({ videoId }: { videoId: string }) {
  const { channel } = useRouteContext({
    from: '/_studio/studio/$channelId/_content/content/videos',
  });
  const { data, isLoading, refetch } = useQuery(
    getStudioVideoQueryOptions({ channelId: channel.id, videoId }),
  );
  const [currenntTab, setCurrentTab] = useState(0);
  const steps = useMemo(
    () => [
      { label: 'Details', value: 0 },
      { label: 'Video elements', value: 1 },
    ],
    [],
  );

  useWs('video.upload.updated', (msg) => {
    if (channel.id !== msg.channelId || msg.videoId !== videoId) return;
    void refetch();
  });

  return (
    <div className="p-6 flex w-full flex-col">
      <Stepper value={currenntTab} onValueChange={setCurrentTab}>
        <StepperList>
          {steps.map((t) => (
            <StepperTrigger key={t.value} value={t.value}>
              {t.label}
            </StepperTrigger>
          ))}
        </StepperList>
        {isLoading ? (
          <div className="size-full flex justify-center items-center">
            <Spinner />
          </div>
        ) : data ? (
          <StepperContent
            value={0}
            tabIndex={undefined}
            className="flex w-full"
          >
            <div className="grid grid-cols-2 w-full gap-6">
              <VideoMetadataForm
                channelId={channel.id}
                videoId={data.id}
                title={data.title}
                description={data.description}
                visibility={data.visibility}
              />
              <VideoPreview
                status={data.source.status}
                playback={data.playback}
                videoId={videoId}
              />
            </div>
          </StepperContent>
        ) : null}
      </Stepper>
      <div className="flex w-full items-center justify-end gap-2">
        <div className="flex items-center justify-end gap-2">
          {currenntTab !== 0 && (
            <Button
              type="button"
              onClick={() => setCurrentTab((prev) => prev - 1)}
            >
              Back
            </Button>
          )}
          {currenntTab !== 1 && (
            <Button
              type="button"
              onClick={() => setCurrentTab((prev) => prev + 1)}
            >
              Next
            </Button>
          )}
          {currenntTab === 1 && <Button type="submit">Save</Button>}
        </div>
      </div>
    </div>
  );
}

type VideoMetadataFormProps = Pick<
  StudioFullVideo,
  'title' | 'description' | 'visibility'
> & {
  channelId: string;
  videoId: string;
};

const visibilityOptions: Array<{
  label: string;
  value: VideoVisibility;
}> = [
  { label: 'Private', value: 'private' },
  { label: 'Unlisted', value: 'unlisted' },
  { label: 'Public', value: 'public' },
];

export function VideoMetadataForm({
  title,
  description,
  visibility,
  channelId,
  videoId,
}: VideoMetadataFormProps) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (values: UpdateVideoPayload) =>
      getApi().studio.channels({ channelId }).videos({ videoId }).put(values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['studio-video', channelId, videoId],
      });
    },
  });
  const form = useAppForm({
    defaultValues: {
      title,
      description,
      visibility,
    },
    onSubmit: async ({ value }) => {
      console.log('VIDEOMETADATAFORM', value);
      await mutation.mutateAsync(value);
    },
    validators: {
      onChange: UpdateVideoSchemaValidator,
      onSubmit: UpdateVideoSchemaValidator,
    },
  });

  return (
    <form onSubmit={form.handleSubmit} className="">
      <FieldGroup>
        <form.AppField name="title">
          {(field) => (
            <field.Input
              label="Title"
              placeholder="Title"
              field={field}
              type="text"
              required
              autofocus
            />
          )}
        </form.AppField>
        <form.AppField name="description">
          {(field) => (
            <field.Textarea
              label="Description"
              placeholder="Description"
              maxLength={1024}
              field={field}
            />
          )}
        </form.AppField>
        <form.AppField name="visibility">
          {(field) => (
            <field.Select
              label="Visiblity"
              placeholder="Visibility"
              defaultValue={visibility === 'draft' ? undefined : visibility}
              items={visibilityOptions}
              field={field}
              required
            />
          )}
        </form.AppField>
      </FieldGroup>
    </form>
  );
}

type VideoPreviwProps = {
  playback: StudioFullVideo['playback'];
  status: StudioFullVideo['source']['status'];
} & {
  videoId: string;
};

export function VideoPreview({ playback, status, videoId }: VideoPreviwProps) {
  if (status !== 'failed' && status !== 'ready') {
    return (
      <div className="flex w-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (status === 'failed') {
    return (
      <div className="flex w-full items-center justify-center flex-col">
        <h1>Video processing failed</h1>
        <div className="flex w-full items-center">
          <Button type="button" variant="secondary">
            Retry
          </Button>
          <Button type="button" variant="outline">
            Select file
          </Button>
        </div>
      </div>
    );
  }

  if (status === 'ready' && playback) {
    return (
      <div className="flex flex-1 min-w-0">
        <VideoPlayer
          hlsMasterUrl={playback.hlsMasterUrl}
          defaultTime={0}
          exp={playback.exp}
          token={playback.token}
          videoId={videoId}
          storyboardUrl={playback.storyboardUrl}
        />
      </div>
    );
  }
  return null;
}
