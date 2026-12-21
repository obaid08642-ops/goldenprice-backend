"""Radar Price API client — zero dependencies (stdlib urllib).

Docs / free key: https://radarprice.org/en/developers/
Auth: x-api-key header. /v1/plans needs no key.
"""
import json
import math
import time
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
    # Response bodies are read in chunks under a hard byte cap and a
    # total deadline. res.read() used to buffer a body of ANY size
    # (a misrouted/hostile upstream could OOM the caller), the error
    # path embedded an unbounded body in the exception, and the
    # urllib timeout is per-recv, so a slow-drip body could hold the
    # call far past `timeout` in total. Mirrors the npm client bounds.
    def __init__(self, api_key="", base_url="https://radarprice.org", timeout=15,
                 opener=None, max_response_bytes=10 * 1024 * 1024):
        if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) \
                or not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("timeout must be a positive finite number of seconds")
        if isinstance(max_response_bytes, bool) or not isinstance(max_response_bytes, int) \
                or max_response_bytes <= 0:
            raise ValueError("max_response_bytes must be a positive integer")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.max_response_bytes = max_response_bytes
        self._opener = opener or urllib.request.urlopen

    def _read_capped(self, res, cap, deadline):
        read1 = getattr(res, "read1", None) or res.read
        chunks, total = [], 0
        while True:
            if time.monotonic() > deadline:
                raise RadarPriceError(0, "response deadline exceeded")
            chunk = read1(min(65536, cap + 1 - total))
            if not chunk:
                return b"".join(chunks)
            total += len(chunk)
            if total > cap:
                raise RadarPriceError(0, f"response larger than {cap} bytes")
            chunks.append(chunk)

    def _get(self, path, params=None):
        url = self.base_url + path
        if params:
            url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
        headers = {"Accept": "application/json", "User-Agent": f"radarprice-python/{__version__}"}
        if self.api_key:
            headers["x-api-key"] = self.api_key
        req = urllib.request.Request(url, headers=headers)
        deadline = time.monotonic() + self.timeout
        try:
            with self._opener(req, timeout=self.timeout) as res:
                raw = self._read_capped(res, self.max_response_bytes, deadline)
                return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as e:
            # Error bodies are small JSON; cap the read so a huge error
            # page cannot balloon memory or the exception message.
            try:
                raw = self._read_capped(e, 65536, deadline).decode("utf-8", "replace")
            except RadarPriceError:
                raw = "(error body truncated)"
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
