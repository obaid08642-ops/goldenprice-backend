// Fetch fixtures for adapter tests: mock upstream responses per shape.
// Hosts are .invalid placeholders — real endpoints only ever come from env.
export const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);

export const jsonRes = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
export const textRes = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "content-type": "text/html", ...headers } });

// routes: [{ match: substring|RegExp|fn(url), respond: (url, init, nth) => Response }]
export function mockFetch(routes, calls = []) {
  const counts = new Map();
  return async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    for (const [i, r] of routes.entries()) {
      const hit = typeof r.match === "function" ? r.match(u)
        : r.match instanceof RegExp ? r.match.test(u) : u.includes(r.match);
      if (hit) {
        const nth = (counts.get(i) || 0) + 1;
        counts.set(i, nth);
        return r.respond(u, init, nth);
      }
    }
    return jsonRes({ error: "no fixture route" }, 404);
  };
}

export const deps = (fetchFn, extra = {}) => ({
  fetch: fetchFn, now: () => NOW, sleep: async () => {}, random: () => 0, ...extra,
});

// Standard 3-slot env: chart shape / price-field shape / crypto-simple shape.
export function stdEnv(extraSlots = {}, extraEnv = {}) {
  return {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "chart-meta", url: "https://a.invalid/chart/{code}" }],
      "slot-b": [{ shape: "price-field", url: "https://b.invalid/price?symbol={sym}" }],
      "slot-c": [{ shape: "crypto-simple", url: "https://c.invalid/simple?ids={id}", kinds: ["crypto"] }],
      ...extraSlots,
    }),
    ...extraEnv,
  };
}

export const chart = (code, price, timeSec = NOW / 1000) =>
  ({ chart: { result: [{ meta: { symbol: code, regularMarketPrice: price, regularMarketTime: timeSec } }] } });
export const priceField = (sym, price) => ({ symbol: sym, price: String(price) });
export const cryptoSimple = (id, price, updatedSec = NOW / 1000) =>
  ({ [id]: { usd: price, last_updated_at: updatedSec } });

export const LME_PAGE = `<html><body><table>
<tr><td>Copper</td><td>9,900</td><td>9,950</td></tr>
<tr><td>Tin</td><td>33,000</td><td>33,100</td></tr>
<tr><td>Lead</td><td>2,000</td><td>2,010</td></tr>
<tr><td>Zinc</td><td>3,100</td><td>3,120</td></tr>
<tr><td>Aluminium</td><td>2,600</td><td>2,610</td></tr>
<tr><td>Nickel</td><td>17,800</td><td>17,850</td></tr>
</table></body></html>`;
