import * as Cloudflare from "@alchemy.run/cloudflare";

export class VideoTranscodeContainer extends Cloudflare.Container<VideoTranscodeContainer>()(
  "VideoTranscodeContainer",
  {
    ports: [{ name: "http", port: 8080 }],
    dockerfile: `${import.meta.dirname}/../../../../apps/video-transcode-container/Dockerfile`,
    instanceType: "lite",
  },
) {}
