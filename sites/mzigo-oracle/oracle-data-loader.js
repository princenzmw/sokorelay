import { OracleEngine } from "./oracle-engine.js";

let cachedEnginePromise = null;

/**
 * Load exported RTFP JSON shards relative to this module so both index.html
 * and bridge/action-bridge.html resolve ./data/*.json cleanly.
 *
 * @returns {Promise<OracleEngine>}
 */
export function loadOracleEngine() {
  if (!cachedEnginePromise) {
    cachedEnginePromise = (async () => {
      const base = new URL("./data/", import.meta.url);
      const [marketsRes, countiesRes, provRes] = await Promise.all([
        fetch(new URL("markets_index.json", base)),
        fetch(new URL("counties_summary.json", base)),
        fetch(new URL("provenance.json", base)),
      ]);
      if (!marketsRes.ok || !countiesRes.ok || !provRes.ok) {
        throw new Error("Failed to load Mzigo RTFP Oracle data shards.");
      }
      const [markets, counties, provenance] = await Promise.all([
        marketsRes.json(),
        countiesRes.json(),
        provRes.json(),
      ]);
      return new OracleEngine({ markets, counties, provenance });
    })();
  }
  return cachedEnginePromise;
}
