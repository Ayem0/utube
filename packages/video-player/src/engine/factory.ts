import Hls from 'hls.js';
import type { Engine, EngineOptions } from './engine';
import { HlsEngine } from './hls-engine';

export function createEngine(defaultState: EngineOptions): Engine {
  if (Hls.isSupported()) {
    return new HlsEngine(defaultState);
  } else {
    throw new Error('Engine not supported');
  }
}
