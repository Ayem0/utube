import { Schema } from 'effect';

export type PaginationResult<T> = {
  index: number;
  size: number;
  totalResults: number;
  items: T;
  maxPageIndex: number;
};

export type PaginationRequest<TSort, TFilters> = {
  size: number;
  index: number;
  sort: TSort;
  desc: boolean;
  search: string;
  filters: TFilters;
};

export const PaginationRequestSchema = Schema.Struct({
  index: Schema.FiniteFromString.check(Schema.isGreaterThan(-1)),
  size: Schema.FiniteFromString.pipe(Schema.decodeTo(Schema.Literals([10, 25, 50]))),
});

export const PaginationRequestSchemaValidator = Schema.toStandardSchemaV1(PaginationRequestSchema);
