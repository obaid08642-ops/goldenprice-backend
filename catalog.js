// Single source of truth for every price the platform can show (used by the API and by the website build).
// sym: storage symbol · slug: URL segment · kind: precious|industrial|energy|agri|crypto|index|stock|forex
// yahoo/factor: live + history source and the factor to reach the canonical unit (USD per oz / ton / barrel / bushel / lb / gallon / coin)
// live:false -> a dedicated live feed already writes this symbol (Yahoo is used for history only) · manual:true -> no exchange feed (scraped sources or admin entry)
// tail:true -> long-tail asset: one global page per language instead of a page per country
// nativeCur: stocks and forex quote in their own currency (converted for display) · index: points, no currency
// pricing: "market" (factory default — a global price converted by FX is the truth) | "benchmark" — the figure is a
// wholesale exchange/assessment benchmark (CBOT wheat, Henry Hub gas, LME/COMEX metals…) and the local price in most
// countries is set by regional benchmarks, grades, duties or administered regimes, so pages must label the converted
// figure as a benchmark reference, never as the country's local price (other-assets audit 2026-12-10) |
// "administered" — the consumer price is set locally (state committee / regulated retail) and diverges from the global
// benchmark by multiples, so pages must label the converted figure as a benchmark reference, never as the country's
// price, unless a verified local series leads (Phase B; enforced by web/scripts/check-administered.mjs)
// benchmarkOrigin (2026-12-11, remaining-queue slice): the named benchmark
// the figure IS — venue/grade/delivery basis (Henry Hub, CBOT SRW, LME,
// ICE Brent, 62% Fe CFR China…). This is the price-setter's identity, the
// same class as a ministry/board name on a local price, NOT the upstream
// data provider: providers and feed symbology stay unnamed (owner rule,
// check-source-names.mjs bans provider names; venue names are not banned
// there). Proper nouns, rendered untranslated in every language.
const OZ = 31.1035, LB_KG = 0.45359237;
export const U = {
  // All four precious metals carry the full unit set (gram/ounce/kilo plus
  // the tola and 10-gram extras); whether an extra unit is OFFERED in a
  // country is a gating concern (TOLA_COUNTRIES / G10_COUNTRIES below, the
  // web unitsFor filter, and card.js validation), exactly how tola already
  // behaved when only gold/silver defined it. Canonical price is USD per
  // troy ounce and perUnit = usd x f, so tola = gram x 11.6638 and
  // g10 = gram x 10 exactly.
  precious: (extra = {}) => [{ key: "gram", f: 1 / OZ }, { key: "ounce", f: 1 }, { key: "kilo", f: 1000 / OZ }, ...(extra.tola ? [{ key: "tola", f: 11.6638 / OZ }] : []), ...(extra.g10 ? [{ key: "g10", f: 10 / OZ }] : [])],
  ton: () => [{ key: "ton", f: 1 }, { key: "kilo", f: 1 / 1000 }],
  lb: () => [{ key: "lb", f: 1 }, { key: "kilo", f: 1 / LB_KG }],
  one: (key) => [{ key, f: 1 }],
  // Retail fuels (gasoline, heating oil): the canonical price is USD per
  // US gallon (the NYMEX contract denomination), so gallon keeps f:1 and
  // stays units[0]; the litre factor is the exact reciprocal of the US
  // gallon in litres (1 gal = 3.785411784 L — the same constant the
  // AssetPage converter uses), i.e. per-litre = per-gallon / 3.785411784
  // through perUnit, never ad-hoc math in templates. Which of the two a
  // country OPENS on is resolved per country by FUEL_UNIT_BY_COUNTRY /
  // defaultUnitFor below, exactly as precious metals resolve theirs.
  // The imperial gallon (4.54609 L exactly) rides along gated to the
  // countries whose official fuel price is per imperial gallon
  // (IMPERIAL_GALLON_COUNTRIES / availableUnits below), exactly as tola
  // is gated for precious metals; per-imperial-gallon = canonical
  // per-US-gallon x 4.54609/3.785411784 through perUnit.
  fuel: () => [{ key: "gallon", f: 1 }, { key: "litre", f: 1 / 3.785411784 }, { key: "igallon", f: 4.54609 / 3.785411784 }],
  // Bushel/cwt agriculture (other-assets audit 2026-12-10 §2/§8): canonical
  // price is USD per bushel (or per cwt for rice); tonne/kilo toggles use the
  // exact USDA bushel weights — wheat/soybeans 60 lb, corn 56 lb, rice cwt
  // 100 lb. A shared bushel factor would be a bug (oats 32 lb is 1.875x
  // lighter than wheat). Quintal (100 kg, India MSP unit) and ardeb
  // (150 kg wheat, Egypt procurement unit) ride along where the
  // administered-notice markets quote them; which unit a country OPENS on
  // is resolved by AGRI_UNIT_BY_COUNTRY / defaultUnitFor below.
  bushel: (lbPerBu, extra = []) => [{ key: "bushel", f: 1 }, { key: "ton", f: 1000 / (lbPerBu * LB_KG) }, { key: "kilo", f: 1 / (lbPerBu * LB_KG) }, ...extra.map((kg) => ({ key: kg === 100 ? "quintal" : "ardeb", f: kg / (lbPerBu * LB_KG) }))],
  cwt: (extra = []) => [{ key: "cwt", f: 1 }, { key: "ton", f: 1000 / (100 * LB_KG) }, { key: "kilo", f: 1 / (100 * LB_KG) }, ...extra.map((kg) => ({ key: "quintal", f: kg / (100 * LB_KG) }))],
};
const a = (sym, slug, kind, code, name, units, extra = {}) => ({ sym, slug, kind, code, name, units, pricing: "market", ...extra });
const crypto = (sym, slug, code, name, yahoo, tail = true, extra = {}) => a(sym, slug, "crypto", code, name, U.one("coin"), { yahoo, tail, ...extra });
const index = (sym, slug, code, name, yahoo) => a(sym, slug, "index", code, name, U.one("point"), { yahoo, index: true });
const stock = (sym, slug, code, name, yahoo, nativeCur) => a(sym, slug, "stock", code, name, U.one("share"), { yahoo, nativeCur, tail: true });
const fx = (sym, slug, code, name, yahoo) => a(sym, slug, "forex", code, name, U.one("rate"), { yahoo, tail: true, index: true });

export const CATALOG = [
  // precious
  a("GOLD", "gold", "precious", "Au", "Gold", U.precious({ tola: true, g10: true }), { yahoo: "GC=F", live: false, min: 500, max: 20000, karats: [24, 22, 21, 18, 14, 12, 10] }),
  a("SILVER", "silver", "precious", "Ag", "Silver", U.precious({ tola: true, g10: true }), { yahoo: "SI=F", live: false, min: 5, max: 400, purities: [999, 958, 925, 900, 800] }),
  a("PLATINUM", "platinum", "precious", "Pt", "Platinum", U.precious({ tola: true, g10: true }), { yahoo: "PL=F", min: 500, max: 3500 }),
  a("PALLADIUM", "palladium", "precious", "Pd", "Palladium", U.precious({ tola: true, g10: true }), { yahoo: "PA=F", min: 500, max: 4000 }),
  // industrial
  a("COPPER", "copper", "industrial", "Cu", "Copper", U.ton(), { yahoo: "HG=F", factor: 2204.62, min: 5000, max: 20000, pricing: "benchmark", benchmarkOrigin: "COMEX copper" }),
  a("ALUMINUM", "aluminum", "industrial", "Al", "Aluminum", U.ton(), { yahoo: "ALI=F", min: 1500, max: 5000, pricing: "benchmark", benchmarkOrigin: "COMEX aluminum" }),
  a("NICKEL", "nickel", "industrial", "Ni", "Nickel", U.ton(), { manual: true, min: 8000, max: 40000, pricing: "benchmark", benchmarkOrigin: "LME nickel" }),
  a("ZINC", "zinc", "industrial", "Zn", "Zinc", U.ton(), { manual: true, min: 1500, max: 6000, pricing: "benchmark", benchmarkOrigin: "LME zinc" }),
  a("LEAD", "lead", "industrial", "Pb", "Lead", U.ton(), { manual: true, min: 1500, max: 4000, pricing: "benchmark", benchmarkOrigin: "LME lead" }),
  a("TIN", "tin", "industrial", "Sn", "Tin", U.ton(), { manual: true, min: 15000, max: 60000, pricing: "benchmark", benchmarkOrigin: "LME tin" }),
  a("COBALT", "cobalt", "industrial", "Co", "Cobalt", U.ton(), { manual: true, min: 15000, max: 80000, pricing: "benchmark", benchmarkOrigin: "cobalt assessment" }),
  a("LITHIUM", "lithium", "industrial", "Li", "Lithium carbonate", U.ton(), { manual: true, min: 5000, max: 100000, pricing: "benchmark", benchmarkOrigin: "lithium carbonate (China)" }),
  a("URANIUM", "uranium", "industrial", "U", "Uranium", [...U.lb(), { key: "kgu", f: 2.6 }], { manual: true, min: 30, max: 250, pricing: "benchmark", benchmarkOrigin: "U3O8 spot" }),
  a("IRON", "iron-ore", "industrial", "Fe", "Iron ore", U.ton(), { manual: true, min: 50, max: 250, pricing: "benchmark", benchmarkOrigin: "62% Fe CFR China" }),
  a("STEEL", "steel", "industrial", "St", "Steel rebar (China)", U.ton(), { manual: true, min: 300, max: 1500, pricing: "benchmark", benchmarkOrigin: "China rebar" }),
  // STEELHRC: CME HRC quoted USD/short ton; factor 1.10231 = short ton -> metric tonne (same conversion as SOYMEAL below; without it the short-ton quote shipped labelled per metric ton, ~9.3% low).
  a("STEELHRC", "steel-hrc", "industrial", "HRC", "Hot-rolled steel coil (US)", [...U.ton(), { key: "shortton", f: 0.90718474 }], { yahoo: "HRC=F", factor: 1.10231, min: 300, max: 3000, tail: true }),
  // energy
  a("WTI", "wti-oil", "energy", "WTI", "WTI crude oil", U.one("barrel"), { yahoo: "CL=F", min: 20, max: 250, pricing: "benchmark", benchmarkOrigin: "NYMEX WTI (Cushing)" }),
  a("BRENT", "brent-oil", "energy", "BRT", "Brent crude oil", U.one("barrel"), { yahoo: "BZ=F", min: 20, max: 250, pricing: "benchmark", benchmarkOrigin: "ICE Brent" }),
  a("NATGAS", "natural-gas", "energy", "NG", "Natural gas", [{ key: "mmbtu", f: 1 }, { key: "therm", f: 0.1 }, { key: "mwh", f: 3.4121416 }, { key: "kwh", f: 0.0034121416 }], { yahoo: "NG=F", min: 0.5, max: 30, pricing: "benchmark", benchmarkOrigin: "Henry Hub (NYMEX)" }),
  a("GASOLINE", "gasoline", "energy", "RB", "Gasoline", U.fuel(), { yahoo: "RB=F", pricing: "administered", min: 0.5, max: 8 }),
  a("HEATOIL", "heating-oil", "energy", "HO", "Heating oil", U.fuel(), { yahoo: "HO=F", pricing: "administered", min: 0.5, max: 8 }),
  // agriculture
  a("WHEAT", "wheat", "agri", "ZW", "Wheat", U.bushel(60, [100, 150]), { yahoo: "ZW=F", factor: 0.01, min: 2, max: 20, pricing: "benchmark", benchmarkOrigin: "CBOT SRW wheat" }),
  a("CORN", "corn", "agri", "ZC", "Corn", U.bushel(56), { yahoo: "ZC=F", factor: 0.01, min: 1.5, max: 12, pricing: "benchmark", benchmarkOrigin: "CBOT corn" }),
  a("SOYBEANS", "soybeans", "agri", "ZS", "Soybeans", U.bushel(60), { yahoo: "ZS=F", factor: 0.01, min: 5, max: 25, pricing: "benchmark", benchmarkOrigin: "CBOT soybeans" }),
  a("RICE", "rice", "agri", "ZR", "Rice", U.cwt([100]), { yahoo: "ZR=F", min: 5, max: 40, pricing: "benchmark", benchmarkOrigin: "CBOT rough rice" }),
  a("SUGAR", "sugar", "agri", "SB", "Sugar", [...U.lb(), { key: "quintal", f: 100 / LB_KG }], { yahoo: "SB=F", factor: 0.01, min: 0.05, max: 1, pricing: "benchmark", benchmarkOrigin: "ICE Sugar No. 11" }),
  a("COFFEE", "coffee", "agri", "KC", "Coffee", [...U.lb(), { key: "saca", f: 60 / LB_KG }], { yahoo: "KC=F", factor: 0.01, min: 0.4, max: 7, pricing: "benchmark", benchmarkOrigin: "ICE Coffee C" }),
  a("COCOA", "cocoa", "agri", "CC", "Cocoa", [...U.ton(), { key: "bag64", f: 0.064 }], { yahoo: "CC=F", min: 1000, max: 20000, pricing: "benchmark", benchmarkOrigin: "ICE cocoa" }),
  a("COTTON", "cotton", "agri", "CT", "Cotton", [...U.lb(), { key: "candy", f: 355.56 / LB_KG }], { yahoo: "CT=F", factor: 0.01, min: 0.3, max: 2.5, pricing: "benchmark", benchmarkOrigin: "ICE Cotton No. 2" }),
  // crypto (top 12 get a page in every country, the rest one page per language)
  crypto("BTC", "bitcoin", "₿", "Bitcoin", "BTC-USD", false, { live: false }), crypto("ETH", "ethereum", "Ξ", "Ethereum", "ETH-USD", false, { live: false }),
  crypto("BNB", "bnb", "BNB", "BNB", "BNB-USD", false), crypto("XRP", "xrp", "XRP", "XRP", "XRP-USD", false), crypto("SOL", "solana", "SOL", "Solana", "SOL-USD", false),
  crypto("ADA", "cardano", "ADA", "Cardano", "ADA-USD", false), crypto("DOGE", "dogecoin", "Ð", "Dogecoin", "DOGE-USD", false), crypto("TRX", "tron", "TRX", "TRON", "TRX-USD", false),
  crypto("DOT", "polkadot", "DOT", "Polkadot", "DOT-USD", false), crypto("LINK", "chainlink", "LINK", "Chainlink", "LINK-USD", false), crypto("LTC", "litecoin", "Ł", "Litecoin", "LTC-USD", false),
  crypto("AVAX", "avalanche", "AVAX", "Avalanche", "AVAX-USD", false),
  crypto("SHIB", "shiba-inu", "SHIB", "Shiba Inu", "SHIB-USD"), crypto("TON", "toncoin", "TON", "Toncoin", "TON11419-USD"), crypto("BCH", "bitcoin-cash", "BCH", "Bitcoin Cash", "BCH-USD"),
  crypto("XLM", "stellar", "XLM", "Stellar", "XLM-USD"), crypto("ATOM", "cosmos", "ATOM", "Cosmos", "ATOM-USD"), crypto("ETC", "ethereum-classic", "ETC", "Ethereum Classic", "ETC-USD"),
  crypto("XMR", "monero", "XMR", "Monero", "XMR-USD"), crypto("NEAR", "near-protocol", "NEAR", "NEAR Protocol", "NEAR-USD"), crypto("UNI", "uniswap", "UNI", "Uniswap", "UNI7083-USD"),
  crypto("ICP", "internet-computer", "ICP", "Internet Computer", "ICP-USD"), crypto("APT", "aptos", "APT", "Aptos", "APT21794-USD"), crypto("FIL", "filecoin", "FIL", "Filecoin", "FIL-USD"),
  crypto("HBAR", "hedera", "HBAR", "Hedera", "HBAR-USD"), crypto("VET", "vechain", "VET", "VeChain", "VET-USD"), crypto("ALGO", "algorand", "ALGO", "Algorand", "ALGO-USD"),
  crypto("AAVE", "aave", "AAVE", "Aave", "AAVE-USD"), crypto("ARB", "arbitrum", "ARB", "Arbitrum", "ARB11841-USD"), crypto("OP", "optimism", "OP", "Optimism", "OP-USD"),
  crypto("INJ", "injective", "INJ", "Injective", "INJ-USD"), crypto("SUI", "sui", "SUI", "Sui", "SUI20947-USD"), crypto("PEPE", "pepe", "PEPE", "Pepe", "PEPE24478-USD"),
  crypto("CRO", "cronos", "CRO", "Cronos", "CRO-USD"), crypto("RUNE", "thorchain", "RUNE", "THORChain", "RUNE-USD"), crypto("SAND", "the-sandbox", "SAND", "The Sandbox", "SAND-USD"),
  crypto("MANA", "decentraland", "MANA", "Decentraland", "MANA-USD"), crypto("GRT", "the-graph", "GRT", "The Graph", "GRT6719-USD"), crypto("EGLD", "multiversx", "EGLD", "MultiversX", "EGLD-USD"),
  // stock indices
  index("SP500", "sp500", "SPX", "S&P 500", "^GSPC"), index("NASDAQ", "nasdaq", "IXIC", "Nasdaq Composite", "^IXIC"), index("DOW", "dow-jones", "DJI", "Dow Jones", "^DJI"),
  index("FTSE100", "ftse-100", "FTSE", "FTSE 100", "^FTSE"), index("DAX", "dax", "DAX", "DAX", "^GDAXI"), index("CAC40", "cac-40", "CAC", "CAC 40", "^FCHI"),
  index("NIKKEI225", "nikkei-225", "N225", "Nikkei 225", "^N225"), index("HANGSENG", "hang-seng", "HSI", "Hang Seng", "^HSI"), index("SHANGHAI", "shanghai", "SSE", "Shanghai Composite", "000001.SS"),
  index("NIFTY50", "nifty-50", "NSEI", "Nifty 50", "^NSEI"), index("SENSEX", "sensex", "BSE", "Sensex", "^BSESN"), index("EGX30", "egx30", "EGX", "EGX 30", "^CASE30"),
  index("TASI", "tasi", "TASI", "Tadawul All Share (TASI)", "^TASI.SR"), index("BIST100", "bist-100", "BIST", "BIST 100", "XU100.IS"), index("BOVESPA", "bovespa", "BVSP", "Bovespa", "^BVSP"),
  index("ASX200", "asx-200", "ASX", "ASX 200", "^AXJO"), index("TSX", "tsx", "TSX", "S&P/TSX Composite", "^GSPTSE"), index("KOSPI", "kospi", "KS11", "KOSPI", "^KS11"),
  index("EUROSTOXX50", "euro-stoxx-50", "SX5E", "Euro Stoxx 50", "^STOXX50E"),
  // global stocks (price in the listing currency)
  stock("AAPL", "apple", "AAPL", "Apple", "AAPL", "USD"), stock("MSFT", "microsoft", "MSFT", "Microsoft", "MSFT", "USD"), stock("NVDA", "nvidia", "NVDA", "NVIDIA", "NVDA", "USD"),
  stock("GOOGL", "alphabet", "GOOGL", "Alphabet (Google)", "GOOGL", "USD"), stock("AMZN", "amazon", "AMZN", "Amazon", "AMZN", "USD"), stock("META", "meta", "META", "Meta Platforms", "META", "USD"),
  stock("TSLA", "tesla", "TSLA", "Tesla", "TSLA", "USD"), stock("BRKB", "berkshire-hathaway", "BRK.B", "Berkshire Hathaway", "BRK-B", "USD"), stock("JPM", "jpmorgan", "JPM", "JPMorgan Chase", "JPM", "USD"),
  stock("VISA", "visa", "V", "Visa", "V", "USD"), stock("XOM", "exxonmobil", "XOM", "ExxonMobil", "XOM", "USD"), stock("ARAMCO", "saudi-aramco", "2222", "Saudi Aramco", "2222.SR", "SAR"),
  stock("RAJHI", "al-rajhi-bank", "1120", "Al Rajhi Bank", "1120.SR", "SAR"), stock("CIB", "cib-egypt", "COMI", "Commercial International Bank (CIB Egypt)", "COMI.CA", "EGP"),
  stock("GARAN", "garanti-bbva", "GARAN", "Garanti BBVA", "GARAN.IS", "TRY"), stock("TOYOTA", "toyota", "7203", "Toyota", "7203.T", "JPY"), stock("SAMSUNG", "samsung-electronics", "005930", "Samsung Electronics", "005930.KS", "KRW"),
  stock("TENCENT", "tencent", "0700", "Tencent", "0700.HK", "HKD"), stock("BABA", "alibaba", "BABA", "Alibaba", "BABA", "USD"), stock("TSMC", "tsmc", "TSM", "TSMC", "TSM", "USD"),
  stock("RELIANCE", "reliance-industries", "RELIANCE", "Reliance Industries", "RELIANCE.NS", "INR"), stock("ASML", "asml", "ASML", "ASML", "ASML", "USD"), stock("SAP", "sap", "SAP", "SAP", "SAP", "USD"),
  stock("NESTLE", "nestle", "NESN", "Nestlé", "NESN.SW", "CHF"), stock("LVMH", "lvmh", "MC", "LVMH", "MC.PA", "EUR"), stock("NVO", "novo-nordisk", "NVO", "Novo Nordisk", "NVO", "USD"),
  stock("PBR", "petrobras", "PBR", "Petrobras", "PBR", "USD"), stock("VALE", "vale", "VALE", "Vale", "VALE", "USD"),
  // currency pairs
  fx("EURUSD", "eur-usd", "EUR/USD", "EUR/USD", "EURUSD=X"), fx("GBPUSD", "gbp-usd", "GBP/USD", "GBP/USD", "GBPUSD=X"), fx("USDJPY", "usd-jpy", "USD/JPY", "USD/JPY", "USDJPY=X"),
  fx("USDCHF", "usd-chf", "USD/CHF", "USD/CHF", "USDCHF=X"), fx("AUDUSD", "aud-usd", "AUD/USD", "AUD/USD", "AUDUSD=X"), fx("USDCAD", "usd-cad", "USD/CAD", "USD/CAD", "USDCAD=X"),
  fx("NZDUSD", "nzd-usd", "NZD/USD", "NZD/USD", "NZDUSD=X"), fx("USDCNY", "usd-cny", "USD/CNY", "USD/CNY", "USDCNY=X"), fx("USDINR", "usd-inr", "USD/INR", "USD/INR", "USDINR=X"),
  fx("USDTRY", "usd-try", "USD/TRY", "USD/TRY", "USDTRY=X"), fx("USDEGP", "usd-egp", "USD/EGP", "USD/EGP", "USDEGP=X"), fx("USDSAR", "usd-sar", "USD/SAR", "USD/SAR", "USDSAR=X"),
  fx("EURGBP", "eur-gbp", "EUR/GBP", "EUR/GBP", "EURGBP=X"), fx("EURJPY", "eur-jpy", "EUR/JPY", "EUR/JPY", "EURJPY=X"), fx("DXY", "dollar-index", "DXY", "US Dollar Index", "DX-Y.NYB"),
  // food staples, lumber, fertilizers (Yahoo futures = live; World Bank Pink Sheet = monthly, see monthly.js)
  a("SOYOIL", "soybean-oil", "agri", "ZL", "Soybean oil", U.lb(), { yahoo:"ZL=F", factor:0.01, min:0.1, max:2, tail: true }),
  // SOYMEAL: CME ZM quoted USD/short ton; factor 1.10231 = short ton -> metric tonne (verified 2026-12-11).
  a("SOYMEAL", "soybean-meal", "agri", "ZM", "Soybean meal", U.ton(), { yahoo:"ZM=F", factor:1.10231, min:150, max:1200, tail: true }),
  a("OATS", "oats", "agri", "ZO", "Oats", U.bushel(32), { yahoo:"ZO=F", factor:0.01, min:1, max:10, tail: true }),
  a("OJ", "orange-juice", "agri", "OJ", "Orange juice", U.lb(), { yahoo:"OJ=F", factor:0.01, min:0.3, max:8, tail: true }),
  a("CATTLE", "live-cattle", "agri", "LE", "Live cattle", U.lb(), { yahoo:"LE=F", factor:0.01, min:0.4, max:5, tail: true }),
  a("FEEDER", "feeder-cattle", "agri", "GF", "Feeder cattle", U.lb(), { yahoo:"GF=F", factor:0.01, min:0.5, max:6, tail: true }),
  a("HOGS", "lean-hogs", "agri", "HE", "Lean hogs", U.lb(), { yahoo:"HE=F", factor:0.01, min:0.2, max:3, tail: true }),
  a("MILK", "milk", "agri", "DC", "Milk (Class III)", U.cwt(), { yahoo:"DC=F", min:5, max:60, tail: true }),
  a("LUMBER", "lumber", "industrial", "LBR", "Lumber", U.one("mbf"), { yahoo:"LBR=F", min:150, max:2500, tail: true }),
  a("COAL", "coal", "energy", "MTF", "Coal (Newcastle)", [...U.ton(), { key: "shortton", f: 0.90718474 }], { yahoo:"MTF=F", min:30, max:600, tail: true }),
  a("TEA", "tea", "agri", "Tea", "Tea", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.2, max: 10, tail: true }),
  a("PALMOIL", "palm-oil", "agri", "PO", "Palm oil", U.ton(), { manual: true, monthly: true, factor: 1, min: 300, max: 3500, tail: true }),
  a("COCONUTOIL", "coconut-oil", "agri", "CO", "Coconut oil", U.ton(), { manual: true, monthly: true, factor: 1, min: 300, max: 6000, tail: true }),
  a("SUNFLOWEROIL", "sunflower-oil", "agri", "SO", "Sunflower oil", U.ton(), { manual: true, monthly: true, factor: 1, min: 400, max: 4500, tail: true }),
  a("RAPESEEDOIL", "rapeseed-oil", "agri", "RO", "Rapeseed oil", U.ton(), { manual: true, monthly: true, factor: 1, min: 400, max: 3500, tail: true }),
  // RUBBER: Pink Sheet native USD/kg; factor 0.45359237 -> USD/lb canonical (verified 2026-12-11, stored 2.68 $/kg Nov-2026 -> $1.22/lb).
  a("RUBBER", "rubber", "industrial", "RB", "Natural rubber", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.2, max: 6, tail: true }),
  a("UREA", "urea", "industrial", "Ur", "Urea fertilizer", [...U.ton(), { key: "bag50", f: 0.05 }], { manual: true, monthly: true, factor: 1, min: 100, max: 1800, tail: true }),
  a("DAP", "dap", "industrial", "DAP", "DAP fertilizer", [...U.ton(), { key: "bag50", f: 0.05 }], { manual: true, monthly: true, factor: 1, min: 100, max: 1800, tail: true }),
  a("POTASH", "potash", "industrial", "KCl", "Potash (potassium chloride)", [...U.ton(), { key: "bag50", f: 0.05 }], { manual: true, monthly: true, factor: 1, min: 100, max: 1500, tail: true }),
  a("PHOSPHATE", "phosphate-rock", "industrial", "PR", "Phosphate rock", U.ton(), { manual: true, monthly: true, factor: 1, min: 30, max: 600, tail: true }),
  a("BEEF", "beef", "agri", "Bf", "Beef", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.5, max: 8, tail: true }),
  a("CHICKEN", "chicken", "agri", "Ch", "Chicken", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.3, max: 6, tail: true }),
  a("BANANA", "banana", "agri", "Bn", "Bananas", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.1, max: 2, tail: true }),
  a("ORANGE", "orange", "agri", "Or", "Oranges", U.lb(), { manual: true, monthly: true, factor: 0.45359237, min: 0.1, max: 2, tail: true }),
  a("FISHMEAL", "fish-meal", "agri", "FM", "Fish meal", U.ton(), { manual: true, monthly: true, factor: 1, min: 400, max: 5000, tail: true }),
  // PLYWOOD: Pink Sheet native US cents/sheet (lauan 3-ply Tokyo); factor 0.01 -> USD/sheet (verified 2026-12-11, stored 343.4 c/sheet Nov-2026 -> $3.43/sheet).
  a("PLYWOOD", "plywood", "industrial", "Pw", "Plywood", U.one("sheet"), { manual: true, monthly: true, factor: 0.01, min: 1, max: 30, tail: true }),
  a("SAWNWOOD", "sawnwood", "industrial", "Sw", "Sawnwood (Malaysia)", U.one("m3"), { manual: true, monthly: true, factor: 1, min: 200, max: 2500, tail: true }),
];
// Guard (Phase-0 gap 1.11): symbols and slugs must be unique. A duplicated
// definition silently shadows in BY_SYM/BY_SLUG (last wins), double-fetches
// in the live loops, and duplicates the web ASSETS list — fail at import
// time instead. (Seven agri/lumber entries were defined twice until
// 2026-12-06; the surviving copies are the wider sanity ranges that the
// keyed lookups already resolved to.)
for (const key of ["sym", "slug"]) {
  const seen = new Set();
  for (const c of CATALOG) {
    if (seen.has(c[key])) throw new Error(`catalog.js: duplicate ${key} "${c[key]}"`);
    seen.add(c[key]);
  }
}
// Pricing-class guard (Phase B + other-assets audit 2026-12-10): every
// asset must carry a valid pricing class. "market" is the factory default;
// a wholesale-benchmark asset opts into "benchmark" and a locally-set
// consumer price into "administered" — both switch pages to benchmark
// labelling (web/src/lib/render.ts) under the check-administered build
// guard. An unknown value is a typo that would silently restore the false
// local-price framing — fail at import time.
for (const c of CATALOG) {
  if (c.pricing !== "market" && c.pricing !== "benchmark" && c.pricing !== "administered") throw new Error(`catalog.js: asset "${c.slug}" has invalid pricing "${c.pricing}" (expected "market" | "benchmark" | "administered")`);
  // Benchmark-origin guard: a benchmark asset without its named origin
  // would silently revert to the anonymous wholesale caption; an origin
  // on a non-benchmark asset would mislabel a market/local price.
  if (c.pricing === "benchmark" && !c.benchmarkOrigin) throw new Error(`catalog.js: benchmark asset "${c.slug}" has no benchmarkOrigin`);
  if (c.pricing !== "benchmark" && c.benchmarkOrigin) throw new Error(`catalog.js: non-benchmark asset "${c.slug}" carries benchmarkOrigin "${c.benchmarkOrigin}"`);
}
// Lookup tables are null-prototype: a poisoned key ("constructor",
// "__proto__", "toString") must read as unknown (undefined), never as an
// inherited Object.prototype member that truthiness guards downstream
// (server.js / clients.js `if (!BY_SYM[sym])`) would accept as a real
// asset. Same for the per-country unit maps below.
const nullProto = (obj) => Object.assign(Object.create(null), obj);
export const BY_SYM = nullProto(Object.fromEntries(CATALOG.map((c) => [c.sym, c])));
export const BY_SLUG = nullProto(Object.fromEntries(CATALOG.map((c) => [c.slug, c])));

// ---------- per-country default units for precious metals ----------
// A precious-metals page (and its share card) opens on the unit people in
// that country actually quote and search by. Evidence: the per-country
// retail-convention research (UNIT-CONVENTIONS-RESEARCH.md, high-confidence
// rows) plus the 2026-12-08 promotion addendum — 9 medium->high promotions
// on central-bank / national-press / local dealer-board / jeweller-trade
// sources (MN ET UA PL AR PE DZ LY LB, all gram) — and GB on the owner's
// binding decision (retail gram). Nothing is removed anywhere: every unit
// stays selectable; only the opening default changes. Countries without
// established evidence fall back to gram, the researched global fallback.
// Second promotion pass, 2026-12-10 (RESEARCH-ADDENDUM-2.md): 12 more
// countries promoted on the same source classes — OM BH CL KE RO NL AT
// CZ AM (gram) and NZ AZ (ounce) — plus ZA resolved to ounce as a
// documented judgement call: ZA's convention is genuinely split (media
// and dealer reference boards headline rand per troy ounce; gram is the
// scrap / jewellery-melt unit), and the headline convention wins, as it
// did for GB/UA. KG was examined in the same pass and stays unestablished
// (NBKR gram-bar range vs ounce-framed press — no headline hierarchy).
export const DEFAULT_UNIT_FALLBACK = "gram";
export const COUNTRY_DEFAULT_UNIT = nullProto({
  EG: "gram", SA: "gram", AE: "gram", KW: "gram", QA: "gram", JO: "gram",
  TR: "gram", CN: "gram", JP: "gram", ID: "gram", MY: "gram", PH: "gram",
  SG: "gram", DE: "gram", FR: "gram", IT: "gram", ES: "gram", RU: "gram",
  KZ: "gram", UZ: "gram", MA: "gram", TN: "gram", NG: "gram", GH: "gram",
  MX: "gram", BR: "gram", CO: "gram",
  // promoted 2026-12-08 (see RESEARCH-ADDENDUM.md)
  MN: "gram", ET: "gram", UA: "gram", PL: "gram", AR: "gram", PE: "gram",
  DZ: "gram", LY: "gram", LB: "gram",
  // promoted 2026-12-10 (see RESEARCH-ADDENDUM-2.md)
  OM: "gram", BH: "gram", CL: "gram", KE: "gram", RO: "gram", NL: "gram",
  AT: "gram", CZ: "gram", AM: "gram",
  GB: "gram", // owner decision (retail convention)
  US: "ounce", AU: "ounce", CA: "ounce",
  NZ: "ounce", AZ: "ounce", ZA: "ounce", // promoted 2026-12-10 (ZA: documented split, headline convention)
  PK: "tola", NP: "tola", BD: "tola",
  // promoted 2026-12-10 (register-partials pass, RESEARCH-ADDENDUM-3.md):
  // LV dealer board per gram (Tavex Riga scrap board by fineness);
  // ME/AL/BA/HR national-press per-gram convention (Vijesti regional
  // comparison); RS jeweller board per gram (Zlatara Tanaskovic buy-back
  // table by fineness); BY national-press per-gram accounting prices for
  // gold/silver/platinum/palladium; IL jewellers quote per gram.
  AL: "gram", BA: "gram", BY: "gram", HR: "gram", IL: "gram",
  LV: "gram", ME: "gram", RS: "gram",
  // promoted 2026-12-11 from the research table's medium rows
  // (UNIT-CONVENTIONS-RESEARCH.md): AF Kabul goldsmiths' union publishes
  // per gram first; CH retail/jewellers per gram (bank kilo/ounce is
  // wholesale); SD/YE per-gram retail, 21K benchmark. All four already
  // opened on gram via the fallback — this records them as established,
  // it does not change any page. Remaining unestablished countries keep
  // the gram fallback until individually researched.
  AF: "gram", CH: "gram", SD: "gram", YE: "gram",
  // promoted 2026-12-12 (evidence batch 4, sources in the PR body):
  // SY official precious-metals authority bulletin per gram (via SANA);
  // PS local press per-gram shop prices; IE/SE/NO/FI/BE local dealer
  // buy boards per gram by fineness; GE national press per gram by
  // fineness. All eight already opened on gram via the fallback — this
  // records them as established, it does not change any page. Examined
  // and NOT promoted in the same pass: IQ (headline unit is the mithqal,
  // 5 g — needs its own unit before it can be established), GR
  // (sovereign-coin bulletin), PT/HU/BG/DK/UY/EC/EE/LT (aggregator-only
  // evidence found). Remaining unestablished countries keep the gram
  // fallback until individually researched.
  SY: "gram", PS: "gram", IE: "gram", SE: "gram",
  NO: "gram", FI: "gram", BE: "gram", GE: "gram",
});
// Per-asset overrides win over the country map. India: gold is quoted per
// 10 grams and silver per kilo (researched); platinum/palladium follow
// gold's 10-gram convention — a documented judgement call, as the research
// evidences only gold and silver for India.
export const COUNTRY_ASSET_DEFAULT_UNIT = nullProto({
  IN: nullProto({ gold: "g10", silver: "kilo", platinum: "g10", palladium: "g10" }),
});
// ---------- per-country default units for retail fuels ----------
// A gasoline / heating-oil page (and its share card) opens on the unit
// drivers in that country actually buy fuel by. Evidence:
// UNITS-AND-LOCALPRICE-AUDIT-2026-12-09 §3 — official price publications
// only (EU Weekly Oil Bulletin, OGRA, ministries, regulators, national
// oil companies), never aggregators. The litre is verified for the 57
// countries listed below (audit §3.1: the EU-27 + GB, the 12 priority
// administered markets, Pakistan, and the official-source countries of
// the costs dataset); the US gallon is verified for 6 (audit §3.2).
// Gallon verify batch, 2026-12-10 (RESEARCH-ADDENDUM-3.md): the audit's
// §3.3 secondary-survey set is now verified against official price
// publications — US gallon LR (MOCI/LPRC circular), BZ (Ministry of
// Finance pump-price notices), HT (MEF/MCI joint notice, 3.8 L gallon),
// HN (Secretaria de Energia price structure), NI (INE/MEM weekly, 3.78 L
// gallon), plus SV (DGEHM reference prices) and BS (central-bank retail
// index per US gallon); imperial gallon AG/GD/LC/VC/DM/KN/MS (ECCB /
// consumer-affairs schedules), AI (Maximum Gasoline Price Order),
// KY (OfReg weekly report), VG (customs duty per imperial gallon)
// — AI/MS verified the same way but are not published countries;
// litre BB (GIS petroleum adjustments) and PA (SNE resolutions price per
// litre, gallon only as a conversion factor). Every
// unlisted country falls back to litre — the researched global fallback
// for fuels, as gram was for metals. Nothing is removed anywhere: both
// units stay selectable on every fuel page; only the opening default
// changes. (The map is keyed by unit VALUE so a future verified third
// unit, e.g. an imperial gallon at 4.54609 L, slots in without a
// resolver change.)
export const FUEL_DEFAULT_UNIT_FALLBACK = "litre";
export const FUEL_UNIT_BY_COUNTRY = nullProto({
  // verified litre — EU Weekly Oil Bulletin (audit §3.1)
  AT: "litre", BE: "litre", BG: "litre", CY: "litre", CZ: "litre",
  DE: "litre", DK: "litre", EE: "litre", ES: "litre", FI: "litre",
  FR: "litre", GR: "litre", HR: "litre", HU: "litre", IE: "litre",
  IT: "litre", LT: "litre", LU: "litre", LV: "litre", MT: "litre",
  NL: "litre", PL: "litre", PT: "litre", RO: "litre", SE: "litre",
  SI: "litre", SK: "litre",
  // verified litre — UK (legal primary unit for fuel since 1995)
  GB: "litre",
  // verified litre — the 12 priority administered markets, official
  // schedules all quote per litre (audit §3.1 / §4)
  EG: "litre", SA: "litre", AE: "litre", KW: "litre", QA: "litre",
  BH: "litre", OM: "litre", JO: "litre", MA: "litre", DZ: "litre",
  LY: "litre", IQ: "litre",
  // verified litre — Pakistan (OGRA price build-up is computed per litre)
  PK: "litre",
  // verified litre — costs dataset, official sources quoting per litre
  // (audit §3.1)
  LK: "litre", MY: "litre", TW: "litre", HK: "litre", MX: "litre",
  CR: "litre", ME: "litre", MK: "litre", MU: "litre", NE: "litre",
  RW: "litre", SL: "litre", SN: "litre", TZ: "litre", UY: "litre",
  ZW: "litre",
  // verified US gallon (audit §3.2): EIA (US), MinMinas (CO), ARCH (EC),
  // Osinergmin (PE), MEM (GT), MICM (DO) all publish per US gallon
  US: "gallon", CO: "gallon", EC: "gallon", PE: "gallon",
  GT: "gallon", DO: "gallon",
  // verified litre / US gallon / imperial gallon — 2026-12-10 batch
  // (see the comment above; RESEARCH-ADDENDUM-3.md)
  BB: "litre", PA: "litre",
  BS: "gallon", BZ: "gallon", HN: "gallon", HT: "gallon",
  LR: "gallon", NI: "gallon", SV: "gallon",
  AG: "igallon", DM: "igallon", GD: "igallon", KN: "igallon",
  KY: "igallon", LC: "igallon", VC: "igallon", VG: "igallon",
  // verified 2026-12-12 (evidence batch 4, sources in the PR body):
  // GU local press prices gasoline per US gallon (this CHANGES the Guam
  // fuel default from the litre fallback to gallon); PR pump prices are
  // posted per litre (consumer-affairs ranges via local press — the
  // gallon figures there are conversions); JM national refinery weekly
  // ex-refinery schedule per litre (via national press); TT fixed retail
  // price per litre (budget/ministerial order via national press).
  GU: "gallon",
  PR: "litre", JM: "litre", TT: "litre",
});
// Where the imperial-gallon unit is offered at all (toggle + card
// validation), mirroring TOLA_COUNTRIES for precious metals.
export const IMPERIAL_GALLON_COUNTRIES = new Set(["AG", "DM", "GD", "KN", "KY", "LC", "VC", "VG"]);
// The retail-fuel assets the map applies to — the administered-exposed
// pair of audit §1.4. The other energy assets (WTI, Brent, natural gas,
// coal) are wholesale benchmarks quoted in their contract unit in every
// country and are NOT fuel-map assets.
export const FUEL_ASSETS = new Set(["gasoline", "heating-oil"]);
// ---------- per-country default units for bushel/cwt agriculture ----------
// Unit-verification sweep (local-pricing wave 2, 2026-12-10; other-assets
// audit §2/§6/§8): the EU quotes grains per metric tonne (Euronext Milling
// Wheat EUR/t), India per quintal (100 kg — MSP/FRP announcements, PIB),
// Egypt wheat per ardeb (150 kg — Cabinet procurement decisions). Only
// evidenced conventions are seeded; every other country keeps the contract
// unit (bushel/cwt), and every unit stays selectable everywhere.
// GB added 2026-12-12 (evidence batch 4): AHDB arable reports quote UK
// feed/bread wheat in £/tonne (futures and delivered) — bushel/cwt pages
// for GB now open per metric ton like the EU set.
export const AGRI_TON_COUNTRIES = new Set(["AT","BE","BG","CY","CZ","DE","DK","EE","ES","FI","FR","GB","GR","HR","HU","IE","IT","LT","LU","LV","MT","NL","PL","PT","RO","SE","SI","SK"]);
export const AGRI_UNIT_BY_COUNTRY = nullProto({
  IN: nullProto({ wheat: "quintal", rice: "quintal", sugar: "quintal" }),
  EG: nullProto({ wheat: "ardeb" }),
});
// Where the extra units are offered at all (toggle + card validation).
export const TOLA_COUNTRIES = new Set(["PK", "NP", "BD", "IN"]);
export const G10_COUNTRIES = new Set(["IN"]);
/** units of `asset` that are offered in country `cc` (catalog units with
    the tola/g10 extras gated by country; non-precious assets ungated). */
export function availableUnits(cc, asset) {
  if (!asset) return [];
  if (asset.kind !== "precious")
    return asset.units.map((u) => u.key).filter((k) => k !== "igallon" || IMPERIAL_GALLON_COUNTRIES.has(cc));
  return asset.units.map((u) => u.key).filter((k) =>
    (k !== "tola" || TOLA_COUNTRIES.has(cc)) && (k !== "g10" || G10_COUNTRIES.has(cc)));
}
/** the unit a page/card for `asset` in country `cc` opens on. Non-precious
    assets keep their catalog default (units[0]) — except the retail fuels
    (FUEL_ASSETS), which resolve country map -> litre fallback, validated
    against the available set (litre -> gallon -> units[0] if ever
    needed); precious assets resolve per-asset override -> country map ->
    gram fallback, validated against the country-available set (gram ->
    ounce -> units[0] if ever needed). */
export function defaultUnitFor(cc, asset) {
  if (!asset) return DEFAULT_UNIT_FALLBACK;
  if (asset.kind !== "precious") {
    if (FUEL_ASSETS.has(asset.slug)) {
      const wanted = FUEL_UNIT_BY_COUNTRY[cc] ?? FUEL_DEFAULT_UNIT_FALLBACK;
      const avail = availableUnits(cc, asset);
      if (avail.includes(wanted)) return wanted;
      for (const k of ["litre", "gallon", "igallon"]) if (avail.includes(k)) return k;
      return avail[0] ?? FUEL_DEFAULT_UNIT_FALLBACK;
    }
    const agri = AGRI_UNIT_BY_COUNTRY[cc]?.[asset.slug]
      ?? (AGRI_TON_COUNTRIES.has(cc) && asset.units.some((u) => u.key === "ton") && asset.units.some((u) => u.key === "bushel" || u.key === "cwt") ? "ton" : null);
    if (agri && asset.units.some((u) => u.key === agri)) return agri;
    return asset.units[0]?.key ?? DEFAULT_UNIT_FALLBACK;
  }
  const wanted = COUNTRY_ASSET_DEFAULT_UNIT[cc]?.[asset.slug]
    ?? COUNTRY_DEFAULT_UNIT[cc]
    ?? DEFAULT_UNIT_FALLBACK;
  const avail = availableUnits(cc, asset);
  if (avail.includes(wanted)) return wanted;
  for (const k of ["gram", "ounce"]) if (avail.includes(k)) return k;
  return avail[0] ?? DEFAULT_UNIT_FALLBACK;
}
