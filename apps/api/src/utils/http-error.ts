/**
 * Standard application error carrying an HTTP status code.
 *
 * Thrown by services and caught by the centralized error handler
 * (`src/middleware/error-handler.ts`), which maps it to a JSON response
 * with a consistent `{ error, code? }` shape.
 *
 * `status` is kept as an alias of `statusCode` for backward compatibility
 * with code/tests that historically read `.status` from the error.
 *
 * Fields are assigned explicitly rather than through constructor parameter
 * properties: `erasableSyntaxOnly` (see `packages/tsconfig/base.json`) forbids
 * syntax that cannot be stripped without a transform.
 */
export class HttpError extends Error {
  public readonly status: number;
  public readonly statusCode: number;
  public readonly code: string | undefined;
  public readonly details: unknown;

  constructor(statusCode: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.status = statusCode;
    this.code = code;
    this.details = details;
  }
}
