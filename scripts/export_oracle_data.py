"""Export compact, verified JSON shards from the mzigo-chakula World Bank RTFP dataset."""

from __future__ import annotations

import csv
import hashlib
import json
import os
import statistics
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_CANDIDATES = [
    os.environ.get("MZIGO_DATA_DIR", ""),
    str(ROOT / "data-source"),
]


def resolve_source_dir() -> Path:
    for candidate in DEFAULT_DATA_CANDIDATES:
        if candidate and (Path(candidate) / "raw" / "KEN_RTFP_mkt_2007_2026-10-05.csv").exists():
            return Path(candidate)
    raise FileNotFoundError(
        "Set MZIGO_DATA_DIR to the directory containing raw/KEN_RTFP_mkt_2007_2026-10-05.csv and processed/dim_markets.csv."
    )


OUT_DIRS = [
    ROOT / "sites" / "mzigo-oracle" / "data",
    ROOT / "workers" / "mzigo-mcp" / "data",
]

COMMODITIES = {
    "maize_fao": {"label": "Maize (1 kg)", "unit": "KG", "close": "c_maize_fao", "high": "h_maize_fao", "low": "l_maize_fao", "inf": "inflation_maize_fao", "trust": "trust_maize_fao"},
    "beans": {"label": "Beans (1 kg)", "unit": "KG", "close": "c_beans", "high": "h_beans", "low": "l_beans", "inf": "inflation_beans", "trust": "trust_beans"},
    "livestock_goat_s_fao": {"label": "Goat (1 head)", "unit": "Head", "close": "c_livestock_goat_s_fao", "high": "h_livestock_goat_s_fao", "low": "l_livestock_goat_s_fao", "inf": "inflation_livestock_goat_s_fao", "trust": "trust_livestock_goat_s_fao"},
}


def to_float(val: str | None) -> float | None:
    if val is None or val.strip() == "":
        return None
    try:
        return round(float(val), 2)
    except ValueError:
        return None


def main() -> None:
    source_dir = resolve_source_dir()
    raw_csv = source_dir / "raw" / "KEN_RTFP_mkt_2007_2026-10-05.csv"
    markets_csv = source_dir / "processed" / "dim_markets.csv"

    raw_bytes = raw_csv.read_bytes()
    raw_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    dim_markets: dict[str, dict[str, object]] = {}
    with markets_csv.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            dim_markets[row["mkt_id"]] = {
                "mktId": row["mkt_id"],
                "mktName": row["mkt_name"],
                "region": row["adm1_name"],
                "county": row["adm2_name"],
                "subcounty": row["subcounty_or_district"],
                "countyGroup": row["county_group"],
                "lat": to_float(row["lat"]),
                "lon": to_float(row["lon"]),
            }

    by_market: dict[str, list[dict[str, str]]] = defaultdict(list)
    by_county_date: dict[tuple[str, str], list[dict[str, str]]] = defaultdict(list)
    all_dates: set[str] = set()
    total_rows = 0

    with raw_csv.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            total_rows += 1
            mkt_id = row["geo_id"]
            if mkt_id not in dim_markets:
                continue
            by_market[mkt_id].append(row)
            county = dim_markets[mkt_id]["county"]
            by_county_date[(str(county), row["price_date"])].append(row)
            all_dates.add(row["price_date"])

    sorted_dates = sorted(all_dates)
    recent_dates = sorted_dates[-12:]
    trend_dates = sorted_dates[-24:]

    markets_out = []
    for mkt_id, meta in sorted(dim_markets.items(), key=lambda kv: (str(kv[1]["county"]), str(kv[1]["mktName"]))):
        rows = sorted(by_market.get(mkt_id, []), key=lambda r: r["price_date"])
        if not rows:
            continue
        latest = rows[-1]
        recent_rows = [r for r in rows if r["price_date"] in recent_dates]

        commodities_stats = {}
        for cid, spec in COMMODITIES.items():
            latest_close = to_float(latest.get(spec["close"]))
            series_vals = [v for r in recent_rows if (v := to_float(r.get(spec["close"]))) is not None]
            if not series_vals:
                continue
            med = round(statistics.median(series_vals), 2)
            lo = round(min(series_vals), 2)
            hi = round(max(series_vals), 2)
            std = round(statistics.stdev(series_vals), 2) if len(series_vals) > 1 else 0.0
            commodities_stats[cid] = {
                "latestDate": latest["price_date"],
                "closeKes": latest_close,
                "highKes": to_float(latest.get(spec["high"])),
                "lowKes": to_float(latest.get(spec["low"])),
                "yoyInflationPct": to_float(latest.get(spec["inf"])),
                "trustScore": to_float(latest.get(spec["trust"])),
                "median12mKes": med,
                "min12mKes": lo,
                "max12mKes": hi,
                "std12mKes": std,
            }

        markets_out.append({
            **meta,
            "latestDate": latest["price_date"],
            "fpiClose": to_float(latest.get("c_food_price_index")),
            "fpiYoyPct": to_float(latest.get("inflation_food_price_index")),
            "commodities": commodities_stats,
        })

    counties_map: dict[str, dict[str, object]] = {}
    county_names = sorted({str(m["county"]) for m in markets_out})
    for county in county_names:
        c_markets = [m for m in markets_out if m["county"] == county]
        sample = c_markets[0]
        county_commodities = {}
        for cid in COMMODITIES:
            closes = [m["commodities"][cid]["closeKes"] for m in c_markets if cid in m["commodities"] and m["commodities"][cid]["closeKes"] is not None]
            infs = [m["commodities"][cid]["yoyInflationPct"] for m in c_markets if cid in m["commodities"] and m["commodities"][cid]["yoyInflationPct"] is not None]
            if not closes:
                continue
            trend = []
            for dt in trend_dates:
                dt_rows = by_county_date.get((county, dt), [])
                vals = [v for r in dt_rows if (v := to_float(r.get(COMMODITIES[cid]["close"]))) is not None]
                if vals:
                    trend.append({"date": dt[:7], "medianKes": round(statistics.median(vals), 2)})
            last12_vals = [pt["medianKes"] for pt in trend[-12:]]
            county_commodities[cid] = {
                "medianCloseKes": round(statistics.median(closes), 2),
                "minCloseKes": round(min(closes), 2),
                "maxCloseKes": round(max(closes), 2),
                "min12mKes": round(min(last12_vals), 2) if last12_vals else round(min(closes), 2),
                "max12mKes": round(max(last12_vals), 2) if last12_vals else round(max(closes), 2),
                "medianYoyPct": round(statistics.median(infs), 2) if infs else None,
                "trend24m": trend,
            }
        fpi_yoy = [m["fpiYoyPct"] for m in c_markets if m["fpiYoyPct"] is not None]
        counties_map[county] = {
            "county": county,
            "region": sample["region"],
            "countyGroup": sample["countyGroup"],
            "marketCount": len(c_markets),
            "latestDate": sample["latestDate"],
            "medianFpiYoyPct": round(statistics.median(fpi_yoy), 2) if fpi_yoy else None,
            "commodities": county_commodities,
        }

    provenance = {
        "datasetName": "World Bank Real Time Food Prices (RTFP) - Kenya",
        "sourceCsv": "KEN_RTFP_mkt_2007_2026-10-05.csv",
        "sourceSha256": raw_sha256,
        "totalRows": total_rows,
        "marketCount": len(markets_out),
        "countyCount": len(counties_map),
        "dateMin": sorted_dates[0],
        "dateMax": sorted_dates[-1],
        "currency": "KES",
        "commodities": {k: {"label": v["label"], "unit": v["unit"]} for k, v in COMMODITIES.items()},
    }

    for out_dir in OUT_DIRS:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "markets_index.json").write_text(json.dumps(markets_out, separators=(",", ":")), encoding="utf-8")
        (out_dir / "counties_summary.json").write_text(json.dumps(list(counties_map.values()), separators=(",", ":")), encoding="utf-8")
        (out_dir / "provenance.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")

    print("Exported:", provenance["marketCount"], "markets,", provenance["countyCount"], "counties,", provenance["dateMin"], "to", provenance["dateMax"])
    for out_dir in OUT_DIRS:
        sizes = {p.name: p.stat().st_size for p in out_dir.glob("*.json")}
        print(out_dir, sizes)


if __name__ == "__main__":
    main()
