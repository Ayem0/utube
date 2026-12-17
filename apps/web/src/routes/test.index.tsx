import { VideoPlayer } from '@/components/video-player/video-player';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

export const Route = createFileRoute('/test/')({
  component: RouteComponent,
});

function RouteComponent() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    const listen = () => {
      console.log('waiting');
    };

    if (video) {
      video.addEventListener('waiting', listen);
    }

    return () => ref.current?.removeEventListener('waiting', listen);
  }, []);
  return (
    <VideoPlayer
      defaultTime={0}
      exp={100000000000000}
      hlsMasterUrl="http://localhost:3000/out/dash/media_7-mehd.m3u8"
      storyboardUrl=""
      token=""
      videoId="fakeid"
    />

    // <video ref={ref} src="fragmented.mp4" controls style={{ width: '100%' }} />
  );
}
