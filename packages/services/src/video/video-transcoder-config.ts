import { Context, Layer } from "effect";

export interface VideoTranscoderConfigService {
  readonly SEGMENT_DURATION_SECONDS: number;
}

export class VideoTranscoderConfig extends Context.Service<
  VideoTranscoderConfig,
  VideoTranscoderConfigService
>()("VideoTranscoderConfig") {
  static Layer = Layer.succeed(this, {
    SEGMENT_DURATION_SECONDS: 4,
  });
}
