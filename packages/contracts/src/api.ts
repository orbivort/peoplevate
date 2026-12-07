/**
 * API primitives shared by the API and the web app.
 *
 * Only transport-level shapes live here — never entities or DTOs. The API
 * returns these exact shapes (`apps/api/src/routes/audit-log-routes.ts` and
 * friends) and the web client types its paged responses with them.
 */

/** Server-side pagination metadata returned next to a page of records. */
export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Query parameters accepted by paged list endpoints. */
export interface PageQuery {
  page?: number;
  pageSize?: number;
}
