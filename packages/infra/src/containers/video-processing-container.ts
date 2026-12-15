import * as Cloudflare from '@alchemy.run/cloudflare';

export class VideoProcessingContainer extends Cloudflare.Container<VideoProcessingContainer>()(
  'VideoProcessingContainer',
  {
    ports: [{ name: 'http', port: 8080 }],
    dockerfile: `${import.meta.dirname}/../../../../apps/video-processing-container/Dockerfile`,
    instanceType: 'lite',
  },
) {}
