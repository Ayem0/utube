import type { Effect } from 'effect';
import { Context } from 'effect';

export class SearchEngine extends Context.Service<
  SearchEngine,
  {
    // Will add filters later
    readonly search: (params: { query: string }) => Effect.Effect<unknown>;
  }
>()('@repo/services/search-engine/search-engine/SearchEngine') {}
