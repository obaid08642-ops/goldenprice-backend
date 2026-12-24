# radarprice (npm)

Client for the [Radar Price API](https://radarprice.org/en/developers/) — live prices for
metals (gold, silver, platinum…), energy, agriculture, crypto, stocks, indices and 166 USD
currency pairs, plus per-country local-currency prices and verified local fuel prices.
Free tier, no credit card: get a key at https://radarprice.org/en/developers/

```bash
npm install radarprice
```
```js
import { RadarPrice } from "radarprice";
const rp = new RadarPrice({ apiKey: process.env.RADARPRICE_API_KEY });
console.log(await rp.price("GOLD"));
console.log(await rp.local("EG"));        // local prices for Egypt
console.log(await rp.chart("BTC", { days: 90 }));
console.log(await rp.plans());            // no key needed
```
Methods: `plans() symbols() overview() price(sym) chart(sym,{days,points}) rates() currencies() local(cc?) localHistory(cc,{series,field,since,limit}) usage()`.
Zero dependencies; Node ≥18 or any fetch-capable runtime. Errors throw `RadarPriceError` with `.status`.
Also available: MCP server for AI agents (`https://radarprice.org/mcp`), embeddable widgets
(https://radarprice.org/en/widget/), Python client (`pip install radarprice`).
MIT © Radar Price — رادار الأسعار
