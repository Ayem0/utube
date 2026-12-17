import {
  ResponsiveGrid,
  ResponsiveGridCell,
} from '@repo/ui/components/responsive-grid';
import { HomeCard } from './home-card';

export interface FakeVideo {
  img: string; // url
  id: string;
  title: string;
  src: string;
  channel: {
    name: string;
    id: string;
    img: string; // url
    subscribers: number;
  };
  uploadedAt: number; // timestamp
  views: number;
  duration: number; // milliseconds
}

export function HomeFeed({ videos }: { videos: Array<FakeVideo> }) {
  return (
    <ResponsiveGrid className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1">
      {videos.map((video) => (
        <ResponsiveGridCell
          value={video.id}
          key={video.id}
          className="rounded-lg"
        >
          <HomeCard video={video} />
        </ResponsiveGridCell>
      ))}
    </ResponsiveGrid>
  );
}
