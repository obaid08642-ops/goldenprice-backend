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


def _origin(url):
    parts = urllib.parse.urlsplit(url)
    port = parts.port
    if port is None:
        port = {"https": 443, "http": 80}.get(parts.scheme)
    return (parts.scheme.lower(), (parts.hostname or "").lower(), port)


class _KeySafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    # urllib's default redirect handling copies every request header —
    # x-api-key included — onto the redirect target, whatever its origin
    # (http/https/ftp). A 3xx from a misrouted/compromised upstream (or a
    # base_url that redirects) therefore handed the caller's key to that
    # other origin, the same channel the site's own proxies were hardened
    # against. Keep the key only on a same-origin redirect, and refuse an
    # https -> http downgrade outright instead of following it keyless:
    # the response body would still be trusted as API JSON.
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new is None:
            return None
        old_origin, new_origin = _origin(req.full_url), _origin(newurl)
        if old_origin[0] == "https" and new_origin[0] != "https":
            raise urllib.error.HTTPError(
                newurl, code,
                f"{code} - Redirection from https to {new_origin[0] or 'relative'} is not allowed",
                headers, fp)
        if new_origin != old_origin:
            new.headers = {k: v for k, v in new.headers.items()
                           if k.lower() != "x-api-key"}
            new.unredirected_hdrs = {
                k: v for k, v in getattr(new, "unredirected_hdrs", {}).items()
                if k.lower() != "x-api-key"}
        return new


def _default_opener():
    return urllib.request.build_opener(_KeySafeRedirectHandler).open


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
        # A caller-injected opener owns its own redirect policy; the
        # default opener strips x-api-key on cross-origin redirects
        # (see _KeySafeRedirectHandler).
        self._opener = opener or _default_opener()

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
                try:
                    return json.loads(raw.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    # The README contract is "errors raise RadarPriceError
                    # with .status"; a 200 with a non-JSON body (wake/error
                    # page, truncated stream) used to leak a bare
                    # ValueError/UnicodeDecodeError with no .status.
                    raise RadarPriceError(0, "response was not valid JSON") from None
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
        except (urllib.error.URLError, OSError) as e:
            # DNS/connect/TLS/reset/timeout failures likewise used to leak
            # bare URLError/OSError instead of the documented
            # RadarPriceError with .status (0 = no HTTP response).
            reason = getattr(e, "reason", e)
            raise RadarPriceError(0, f"request failed: {reason}") from None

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
