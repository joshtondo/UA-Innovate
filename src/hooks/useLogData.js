import { useState, useEffect } from "react";
import Papa from "papaparse";

/**
 * useLogData — auto-discovers all CSVs in public/data/ via manifest.json,
 * which is generated dynamically by the Vite plugin in vite.config.js.
 *
 * To add data: just drop a CSV into public/data/. Nothing else needed.
 */
export default function useLogData() {
  const [data,    setData]    = useState({});
  const [loading, setLoading] = useState(true);
  const [files,   setFiles]   = useState([]);
  const [stats,   setStats]   = useState({});

  useEffect(() => {
    fetch("/data/manifest.json", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`manifest.json fetch failed: ${res.status}`);
        return res.json();
      })
      .then((filenames) => {
        console.log("[useLogData] Discovered:", filenames);

        const tasks = filenames.map((filename) => {
          const name = filename.replace(/\.csv$/i, "").trim();
          const url  = `/data/${filename}`;

          return new Promise((resolve) =>
            Papa.parse(url, {
              download:        true,
              header:          true,
              skipEmptyLines:  "greedy",
              dynamicTyping:   false,
              transformHeader: (h) => h.trim(),
              transform:       (val) => (typeof val === "string" ? val.trim() : val),
              complete: (result) => {
                const clean = result.data.filter((row) =>
                  Object.values(row).some((v) => v !== "" && v != null)
                );
                console.log(`[useLogData] "${filename}": ${clean.length} rows`);
                resolve({ name, rows: clean, rawCount: result.data.length });
              },
              error: (err) => {
                console.warn(`[useLogData] "${filename}" failed:`, err.message || err);
                resolve({ name, rows: [], rawCount: 0 });
              },
            })
          );
        });

        return Promise.all(tasks);
      })
      .then((results) => {
        const loaded = {};
        const counts = {};
        results.forEach(({ name, rows, rawCount }) => {
          if (rows.length > 0) {
            loaded[name] = rows;
            counts[name] = { loaded: rows.length, raw: rawCount };
          }
        });

        setData(loaded);
        setFiles(Object.keys(loaded));
        setStats(counts);
        setLoading(false);

        console.log("[useLogData] Keys:", Object.keys(loaded));
      })
      .catch((err) => {
        console.error("[useLogData] Manifest error:", err);
        setLoading(false);
      });
  }, []);

  return { data, loading, files, stats };
}