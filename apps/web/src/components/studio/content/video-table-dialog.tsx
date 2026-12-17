import { Dialog, DialogContent } from '@repo/ui/components/dialog';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { VideoEditor } from './videos/video-editor';
import { VideoUploadForm } from './videos/video-upload-form';

export function VideoTableDialog() {
  const navigate = useNavigate({ from: '/studio/$channelId/content/videos' });
  const { videoId, up } = useSearch({
    from: '/_studio/studio/$channelId/_content/content/videos',
  });
  const close = () => {
    void navigate({
      search: (prev) => ({
        ...prev,
        videoId: undefined,
        up: false,
      }),
    });
  };
  const open = !!videoId || up;
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (open) return;
        close();
      }}
    >
      {videoId ? (
        <DialogContent
          className="flex flex-1 h-full m-0 sm:h-[calc(100dvh-6rem)] sm:max-w-xl md:max-w-2xl lg:max-w-4xl xl:max-w-6xl 2xl:max-w-7xl p-0"
          closeButtonClassName="top-2.5"
        >
          <VideoEditor videoId={videoId} />
        </DialogContent>
      ) : up ? (
        <DialogContent
          className="w-auto max-w-xs sm:max-w-xl p-0"
          closeButtonClassName="top-2.5"
        >
          <VideoUploadForm />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
