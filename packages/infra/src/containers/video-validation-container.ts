import * as Cloudflare from "@alchemy.run/cloudflare";

export class VideoValidationContainer extends Cloudflare.Container<VideoValidationContainer>()(
  "VideoValidationContainer",
  {
    ports: [{ name: "http", port: 8080 }],
    dockerfile: `${import.meta.dirname}/../../../../apps/video-validation-container/Dockerfile`,
    instanceType: "lite",
  },
) {}
