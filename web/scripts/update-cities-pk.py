import openpyxl, json, re
SRC_URL = "https://www.pbs.gov.pk/wp-content/uploads/2020/07/Annex_26.11.2026.xlsx"
SRC = "Pakistan Bureau of Statistics (PBS) - Weekly Sensitive Price Indicator (SPI), Appendix-A, week ended 26-11-2026"
DATE = "2026-11-26"
ITEMS = {  # sl -> (key, unit)
 1:("wheat_flour","bag20kg"), 2:("rice","kg"), 4:("bread","each"), 5:("beef","kg"),
 6:("mutton","kg"), 7:("chicken","kg"), 8:("milk","litre"), 11:("eggs","dozen"),
 12:("mustard_oil","kg"), 16:("banana","dozen"), 17:("lentils","kg"), 21:("potato","kg"),
 22:("onion","kg"), 23:("tomato","kg"), 24:("sugar","kg"), 28:("garlic","kg"),
 41:("electricity","kwh"), 47:("petrol","litre"), 48:("diesel","litre"), 49:("lpg","cylinder11.67kg"),
}
wb = openpyxl.load_workbook('/home/hatch/workspace/gp-cities/pk/Annex_26.11.2026.xlsx', data_only=True)
ws = wb['Appendix-A']
blocks = [(3, 7), (61, 65), (119, 123)]  # (city header row, first data row)
cities = {}
def num(v):
    try: return float(str(v).replace(',',''))
    except: return None
for hdr, first in blocks:
    names = []
    for c in range(4, 26, 3):
        v = ws.cell(hdr, c).value
        if v and '(' in str(v): names.append((c, re.sub(r'\s*\(\d+\)\s*', '', str(v)).strip()))
    for r in range(first, first+51):
        sl = ws.cell(r,1).value
        try: sl = int(sl)
        except: continue
        if sl not in ITEMS: continue
        desc = str(ws.cell(r,2).value).strip(); unit_txt = str(ws.cell(r,3).value).strip()
        key, unit = ITEMS[sl]
        for c, city in names:
            mn, av, mx = num(ws.cell(r,c).value), num(ws.cell(r,c+1).value), num(ws.cell(r,c+2).value)
            if not av or av <= 0: continue
            quote = f"{desc} {unit_txt} {mn:g} {av:g} {mx:g}"
            assert str(av).rstrip('0').rstrip('.') in quote or f"{av:g}" in quote
            cities.setdefault(city, {})[key] = {"value": av, "unit": unit, "date": DATE, "src": SRC, "url": SRC_URL, "quote": quote}
out = {"cur": "PKR", "cities": {c: {"items": cities[c]} for c in sorted(cities)}}
n = sum(len(v["items"]) for v in out["cities"].values())
json.dump(out, open('/home/hatch/workspace/gp-wt-cities/web/src/data/cities/PK.json','w'), ensure_ascii=False, indent=1)
print(f"cities: {len(out['cities'])}, figures: {n}")
print("sample Karachi petrol:", out["cities"]["Karachi"]["items"]["petrol"])
