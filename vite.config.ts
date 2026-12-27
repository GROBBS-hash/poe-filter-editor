import { defineConfig, normalizePath, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/** Dev only: lets preview.html read the app's saved price checks and item pictures from its data folder. */
function previewData(): Plugin {
  const dir = path.join(process.env.APPDATA ?? "", "com.grobbs.poefiltereditor");
  return {
    name: "preview-data",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/preview-data", (req, res) => {
        const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
        const send = (body: unknown) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
        const samples = path.join(dir, "samples");
        if (url === "/samples") {
          // Newest first; ".result" files are the trade results that go with a check.
          const list = fs.existsSync(samples) ? fs.readdirSync(samples).filter((f) => f.endsWith(".json") && !f.endsWith(".result.json"))
            .map((f) => ({ f, t: fs.statSync(path.join(samples, f)).mtimeMs })).sort((a, b) => b.t - a.t).map((x) => x.f.replace(/\.json$/, "")) : [];
          return send(list);
        }
        // "?poe2": PoE 2's pictures and prices (preview.html?poe2).
        const game = (req.url ?? "").includes("poe2") ? "poe2" : "poe1";
        const file = url === "/icons" ? path.join(dir, `icons_${game}.json`) : url === "/prices" ? path.join(dir, `prices_${game}.json`)
          : url.startsWith("/samples/") ? path.join(samples, path.basename(url) + ".json") : "";
        if (!file || !fs.existsSync(file)) return send(null);
        res.setHeader("Content-Type", "application/json");
        res.end(fs.readFileSync(file));
      });
    },
  };
}

/** What src asks Lodestone for goes through src/timedCore.ts, which times it (the problem spotter, 27 Dec 2026). */
function timedCalls(): Plugin {
  const timed = normalizePath(path.resolve("src/timedCore.ts")), rules = normalizePath(path.resolve("src/healthRules.ts")), same = (p: string) => normalizePath(path.resolve(p.split("?")[0]));
  return {
    name: "timed-calls",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "@tauri-apps/api/core" || !importer || importer.includes("node_modules")) return null;
      return same(importer) === timed ? null : timed;
    },
    // Nearly every file imports these two, so Vite told every window to reload again and again, faster than they could load (27 Dec
    // 2026, all 25 windows: 17 processor cores, 22 GB, then the dev server died). Each window reloads once instead.
    handleHotUpdate({ file, server }) {
      if (same(file) !== timed && same(file) !== rules) return;
      server.ws.send({ type: "full-reload" });
      return [];
    },
  };
}

export default defineConfig({
  plugins: [timedCalls(), react(), previewData()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    // Don't watch the Rust build folder; Windows locks files in it mid-build.
    watch: { ignored: ["**/src-tauri/**", "**/target/**", "**/core/**"] },
  },
});
