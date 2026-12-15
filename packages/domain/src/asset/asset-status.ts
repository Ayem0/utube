export type AssetStatus = 'pending' | 'uploaded' | 'validating' | 'processing' | 'ready' | 'failed';

// A late validation failure must never fail an asset that has already started processing.
export const videoAssetTransitions = {
  startValidation: { from: 'uploaded', to: 'validating' },
  failValidation: { from: 'validating', to: 'failed' },
  startProcessing: { from: 'validating', to: 'processing' },
  failProcessing: { from: 'processing', to: 'failed' },
  completeProcessing: { from: 'processing', to: 'ready' },
} as const satisfies Record<string, { from: AssetStatus; to: AssetStatus }>;
