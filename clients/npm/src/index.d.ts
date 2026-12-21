export class RadarPriceError extends Error {
  name: "RadarPriceError";
  status: number;
  body: unknown;
  constructor(status: number, body: unknown);
}

/**
 * Thrown (as a plain `Error`, not a `RadarPriceError`) when a response body
 * exceeds `maxResponseBytes`. Discriminate on `code`.
 */
export interface RadarPriceResponseTooLargeError extends Error {
  code: "ERR_RESPONSE_TOO_LARGE";
  maxResponseBytes: number;
  status: number;
}

export interface RadarPriceOptions {
  apiKey?: string;
  baseUrl?: string;
  /**
   * Per-request timeout in milliseconds, covering headers and body.
   * Default 15000. Must be a finite number > 0, otherwise the constructor
   * throws a `RangeError`. On expiry the request rejects with an
   * `AbortError`.
   */
  timeoutMs?: number;
  /**
   * Response-size cap in bytes, enforced while streaming.
   * Default 10485760 (10 MiB). Must be a positive safe integer, otherwise
   * the constructor throws a `RangeError`. Exceeding it rejects with an
   * error whose `code` is `"ERR_RESPONSE_TOO_LARGE"`
   * (see `RadarPriceResponseTooLargeError`).
   */
  maxResponseBytes?: number;
  /**
   * Custom fetch implementation. Defaults to the global `fetch`; the
   * constructor throws if neither is available.
   */
  fetchImpl?: typeof fetch;
}

/** Options accepted by every request method. */
export interface RequestOptions {
  /**
   * Caller cancellation signal. Aborting rejects the request with
   * `signal.reason`. A non-`AbortSignal` value throws a `TypeError`.
   */
  signal?: AbortSignal;
}

export interface ChartOptions extends RequestOptions {
  days?: number;
  points?: number;
}

export interface LocalHistoryOptions extends RequestOptions {
  series?: "fuel" | "gold_board" | "gold_making_range";
  field?: string;
  since?: string;
  limit?: number;
}

export class RadarPrice {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  maxResponseBytes: number;
  fetch: typeof fetch;
  constructor(options?: RadarPriceOptions);
  plans(opts?: RequestOptions): Promise<any>;
  symbols(opts?: RequestOptions): Promise<any>;
  overview(opts?: RequestOptions): Promise<any>;
  price(symbol: string, opts?: RequestOptions): Promise<any>;
  chart(symbol: string, opts?: ChartOptions): Promise<any>;
  rates(opts?: RequestOptions): Promise<any>;
  currencies(opts?: RequestOptions): Promise<any>;
  local(country?: string, opts?: RequestOptions): Promise<any>;
  localHistory(country: string, opts?: LocalHistoryOptions): Promise<any>;
  usage(opts?: RequestOptions): Promise<any>;
}
export default RadarPrice;
