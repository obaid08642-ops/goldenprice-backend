import io, json, sys, time, unittest, urllib.error
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from radarprice import RadarPrice, RadarPriceError  # noqa: E402

class FakeResp(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): self.close()

def capture_opener(capture):
    def opener(req, timeout=None):
        capture["url"] = req.full_url
        capture["headers"] = {k.lower(): v for k, v in req.headers.items()}
        return FakeResp(json.dumps({"ok": True}).encode())
    return opener

class TestClient(unittest.TestCase):
    def test_price_sends_key(self):
        c = {}; rp = RadarPrice(api_key="k1", opener=capture_opener(c))
        self.assertEqual(rp.price("GOLD"), {"ok": True})
        self.assertEqual(c["url"], "https://radarprice.org/v1/price/GOLD")
        self.assertEqual(c["headers"]["x-api-key"], "k1")
    def test_plans_no_key_and_chart_params(self):
        c = {}; rp = RadarPrice(opener=capture_opener(c))
        rp.plans(); self.assertNotIn("x-api-key", c["headers"])
        rp.chart("BTC", days=30, points=100)
        self.assertEqual(c["url"], "https://radarprice.org/v1/chart/BTC?days=30&points=100")
    def test_local_uppercases(self):
        c = {}; RadarPrice(opener=capture_opener(c)).local("eg")
        self.assertTrue(c["url"].endswith("/v1/local/EG"))

    def test_currencies_and_local_history(self):
        c = {}; rp = RadarPrice(opener=capture_opener(c))
        rp.currencies(); self.assertTrue(c["url"].endswith("/v1/currencies"))
        rp.local_history("eg", series="fuel", field="petrol95", since="2026-12-01", limit=50)
        self.assertEqual(c["url"], "https://radarprice.org/v1/local/EG/history?series=fuel&field=petrol95&since=2026-12-01&limit=50")


class CountingResp(io.BytesIO):
    """BytesIO that records how many bytes were actually pulled."""
    def __init__(self, data):
        super().__init__(data)
        self.pulled = 0
    def read(self, n=-1):
        chunk = super().read(n)
        self.pulled += len(chunk)
        return chunk
    read1 = read
    def __enter__(self): return self
    def __exit__(self, *a): self.close()

class DripResp:
    """One small chunk per read, slowly: a slow-drip upstream."""
    def __init__(self, chunks, delay):
        self._chunks = list(chunks); self._delay = delay
    def read(self, n=-1):
        time.sleep(self._delay)
        return self._chunks.pop(0) if self._chunks else b""
    read1 = read
    def __enter__(self): return self
    def __exit__(self, *a): pass

class TestBounds(unittest.TestCase):
    def test_oversized_body_rejected_without_buffering_it_all(self):
        body = b'{"x":"' + b"a" * 5_000_000 + b'"}'
        resp = CountingResp(body)
        rp = RadarPrice(opener=lambda req, timeout=None: resp, max_response_bytes=1_000_000)
        with self.assertRaises(RadarPriceError):
            rp.overview()
        self.assertLess(resp.pulled, 2_000_000, "reader stopped near the cap, not at EOF")

    def test_oversized_error_body_is_capped(self):
        err = urllib.error.HTTPError("https://radarprice.org/v1/price/GOLD", 502, "bad",
                                     None, CountingResp(b"e" * 5_000_000))
        def opener(req, timeout=None): raise err
        with self.assertRaises(RadarPriceError) as cm:
            RadarPrice(opener=opener).price("GOLD")
        self.assertEqual(cm.exception.status, 502)
        self.assertLess(len(str(cm.exception.body)), 200_000)

    def test_slow_drip_hits_total_deadline(self):
        chunks = [b'{"ok":'] + [b" "] * 50 + [b"true}"]
        rp = RadarPrice(opener=lambda req, timeout=None: DripResp(chunks, 0.05), timeout=0.12)
        start = time.monotonic()
        with self.assertRaises(RadarPriceError):
            rp.plans()
        self.assertLess(time.monotonic() - start, 1.0, "deadline covers the whole body, not each recv")

    def test_invalid_bounds_rejected_at_construction(self):
        for kwargs in ({"timeout": 0}, {"timeout": -1}, {"timeout": None},
                       {"timeout": float("inf")}, {"max_response_bytes": 0},
                       {"max_response_bytes": -5}, {"max_response_bytes": 1.5}):
            with self.assertRaises(ValueError, msg=str(kwargs)):
                RadarPrice(**kwargs)

    def test_chunked_small_reads_still_parse(self):
        payload = json.dumps({"ok": True, "n": 42}).encode()
        chunks = [payload[i:i + 3] for i in range(0, len(payload), 3)]
        rp = RadarPrice(opener=lambda req, timeout=None: DripResp(chunks, 0))
        self.assertEqual(rp.plans(), {"ok": True, "n": 42})

class TestErrorContractAndRedirects(unittest.TestCase):
    def test_network_error_raises_radarprice_error(self):
        def opener(req, timeout=None):
            raise urllib.error.URLError("dns failed")
        with self.assertRaises(RadarPriceError) as cm:
            RadarPrice(opener=opener).plans()
        self.assertEqual(cm.exception.status, 0)

    def test_non_json_200_raises_radarprice_error(self):
        rp = RadarPrice(opener=lambda req, timeout=None: FakeResp(b"<html>wake</html>"))
        with self.assertRaises(RadarPriceError) as cm:
            rp.plans()
        self.assertEqual(cm.exception.status, 0)

    def _redirect(self, old, new):
        import urllib.request
        from radarprice import _KeySafeRedirectHandler
        handler = _KeySafeRedirectHandler()
        req = urllib.request.Request(old, headers={"x-api-key": "k1", "Accept": "application/json"})
        return handler.redirect_request(req, None, 302, "Found", {}, new)

    def test_cross_origin_redirect_strips_api_key(self):
        new = self._redirect("https://radarprice.org/v1/price/GOLD",
                             "https://other.example/v1/price/GOLD")
        self.assertNotIn("x-api-key", {k.lower() for k in new.headers})
        self.assertIn("accept", {k.lower() for k in new.headers})

    def test_same_origin_redirect_keeps_api_key(self):
        new = self._redirect("https://radarprice.org/v1/price/GOLD",
                             "https://radarprice.org/v1/price/SILVER")
        self.assertEqual({k.lower(): v for k, v in new.headers.items()}["x-api-key"], "k1")

    def test_https_downgrade_redirect_refused(self):
        with self.assertRaises(urllib.error.HTTPError):
            self._redirect("https://radarprice.org/v1/plans",
                           "http://radarprice.org/v1/plans")

if __name__ == "__main__":
    unittest.main()
