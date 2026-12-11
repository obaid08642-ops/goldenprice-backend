"""Radar Price API client — zero dependencies (stdlib urllib).

Docs / free key: https://radarprice.org/en/developers/
Auth: x-api-key header. /v1/plans needs no key.
"""
import json
import urllib.error
import urllib.parse
import urllib.request

__version__ = "0.1.0"
__all__ = ["RadarPrice", "RadarPriceError", "__version__"]


class RadarPriceError(Exception):
    def __init__(self, status, body):
        super().__init__(f"Radar Price API {status}: {body}")
        self.status = status
        self.body = body


class RadarPrice:
    def __init__(self, api_key="", base_url="https://radarprice.org", timeout=15, opener=None):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self._opener = opener or urllib.request.urlopen

    def _get(self, path, params=None):
        url = self.base_url + path
        if params:
            url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
        headers = {"Accept": "application/json", "User-Agent": f"radarprice-python/{__version__}"}
        if self.api_key:
            headers["x-api-key"] = self.api_key
        req = urllib.request.Request(url, headers=headers)
        try:
            with self._opener(req, timeout=self.timeout) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            try:
                body = json.loads(raw)
            except ValueError:
                body = raw
            raise RadarPriceError(e.code, body) from None

    def plans(self):
        """Plans and limits (no key needed)."""
        return self._get("/v1/plans")

    def symbols(self):
        return self._get("/v1/symbols")

    def overview(self):
        return self._get("/v1/overview")

    def price(self, symbol):
        return self._get(f"/v1/price/{urllib.parse.quote(symbol, safe='')}")

    def chart(self, symbol, days=365, points=400):
        return self._get(f"/v1/chart/{urllib.parse.quote(symbol, safe='')}",
                         {"days": days, "points": points})

    def rates(self):
        """Currency rates against USD."""
        return self._get("/v1/rates")

    def local(self, country=None):
        """Per-country local prices, e.g. local('EG'); omit for all."""
        if country:
            return self._get(f"/v1/local/{urllib.parse.quote(country.upper(), safe='')}")
        return self._get("/v1/local")

    def currencies(self):
        """Alias of rates() — all currency rates against USD."""
        return self._get("/v1/currencies")

    def local_history(self, country, series=None, field=None, since=None, limit=None):
        """Local-plan history for one country (series: fuel|gold_board|gold_making_range)."""
        return self._get(
            f"/v1/local/{urllib.parse.quote(country.upper(), safe='')}/history",
            {"series": series, "field": field, "since": since, "limit": limit})

    def usage(self):
        return self._get("/v1/usage")
