export class RadarPriceError extends Error { status: number; body: unknown; }
export interface RadarPriceOptions {
  apiKey?: string; baseUrl?: string; timeoutMs?: number;
  fetchImpl?: typeof fetch;
}
export class RadarPrice {
  constructor(options?: RadarPriceOptions);
  plans(): Promise<any>; symbols(): Promise<any>; overview(): Promise<any>;
  price(symbol: string): Promise<any>;
  chart(symbol: string, opts?: { days?: number; points?: number }): Promise<any>;
  rates(): Promise<any>; currencies(): Promise<any>; local(country?: string): Promise<any>;
  localHistory(country: string, opts?: { series?: 'fuel'|'gold_board'|'gold_making_range'; field?: string; since?: string; limit?: number }): Promise<any>;
  usage(): Promise<any>;
}
export default RadarPrice;
