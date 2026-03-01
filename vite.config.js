import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// __dirname equivalent for ES modules
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function csvManifestPlugin() {
  const dataDir = path.resolve(__dirname, "public/data");

  function getCsvFiles() {
    try {
      return fs
        .readdirSync(dataDir)
        .filter((f) => f.toLowerCase().endsWith(".csv"));
    } catch (e) {
      console.warn("[csv-manifest] Could not read", dataDir, e.message);
      return [];
    }
  }

  return {
    name: "csv-manifest",

    // Dev: dynamically serve manifest on every request (picks up new files instantly)
    configureServer(server) {
      server.middlewares.use("/data/manifest.json", (_req, res) => {
        const files = getCsvFiles();
        console.log("[csv-manifest] manifest:", files);
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(files));
      });
    },

    // Build: write static manifest into dist/data/
    closeBundle() {
      const files = getCsvFiles();
      const outDir = path.resolve(__dirname, "dist/data");
      try {
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(files));
        console.log("[csv-manifest] wrote dist/data/manifest.json:", files);
      } catch (e) {
        console.warn("[csv-manifest] build write failed:", e.message);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), csvManifestPlugin()],
});