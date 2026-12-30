/** Error returned by the Mailora API, or raised before it could answer (`status` 0). */
export class MailoraError extends Error {
  override readonly name = 'MailoraError';
  /** HTTP status, 0 when the request never got an answer. */
  readonly status: number;
  /** Stable machine-readable code, for example `errors.message.notFound`, or `missing_parameter` when nothing was sent. */
  readonly code: string | undefined;
  readonly reason: string | undefined;
  /** Seconds to wait before trying again, when the API gives it (429). */
  readonly retryAfter: number | undefined;

  constructor(
    message: string,
    details: { status: number; code?: string; reason?: string; retryAfter?: number; cause?: unknown },
  ) {
    super(message, { cause: details.cause });
    this.status = details.status;
    this.code = details.code;
    this.reason = details.reason;
    this.retryAfter = details.retryAfter;
  }
}

/** `Retry-After` in seconds; the API never sends the date form. */
export function retryAfterOf(response: Response | undefined): number | undefined {
  const value = Number(response?.headers.get('retry-after') || Number.NaN);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

interface ApiErrorBody {
  error?: { message?: unknown; code?: unknown; reason?: unknown };
}

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

export function toMailoraError(error: unknown, response: Response | undefined): MailoraError {
  if (error instanceof MailoraError) return error;
  if (!response) {
    return new MailoraError(error instanceof Error ? error.message : 'Request failed', { status: 0, cause: error });
  }
  const body = (typeof error === 'object' && error ? (error as ApiErrorBody).error : undefined) ?? {};
  return new MailoraError(text(body.message) ?? `HTTP ${response.status}`, {
    status: response.status,
    code: text(body.code),
    reason: text(body.reason),
    retryAfter: retryAfterOf(response),
  });
}
