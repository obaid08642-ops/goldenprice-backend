import io, json, sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from radarprice import RadarPrice  # noqa: E402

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

if __name__ == "__main__":
    unittest.main()
