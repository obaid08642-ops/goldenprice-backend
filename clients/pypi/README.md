# radarprice (PyPI)

Client for the [Radar Price API](https://radarprice.org/en/developers/) — live prices for
metals (gold, silver, platinum…), energy, agriculture, crypto, stocks, indices and 166 USD
currency pairs, plus per-country local-currency prices and verified local fuel prices.
Free tier, no credit card: get a key at https://radarprice.org/en/developers/

```bash
pip install radarprice
```
```python
import os
from radarprice import RadarPrice
rp = RadarPrice(api_key=os.environ["RADARPRICE_API_KEY"])
print(rp.price("GOLD"))
print(rp.local("EG"))          # local prices for Egypt
print(rp.chart("BTC", days=90))
print(rp.plans())              # no key needed
```
Methods: `plans() symbols() overview() price(sym) chart(sym, days, points) rates() currencies() local(cc=None) local_history(cc, series, field, since, limit) usage()`.
Zero dependencies (stdlib only), Python ≥3.9. Errors raise `RadarPriceError` with `.status`.
Also available: MCP server for AI agents (`https://radarprice.org/mcp`), embeddable widgets
(https://radarprice.org/en/widget/), npm client (`npm install radarprice`).
MIT © Radar Price — رادار الأسعار
