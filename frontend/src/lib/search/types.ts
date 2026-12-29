import {type SearchRecord} from '@/src/lib/shared/contracts/search/types';

/** Search record decorated with the optional relevance score returned by the search API. */
export type SearchResult = SearchRecord & {score?: number | null};
