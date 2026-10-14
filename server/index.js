/**
 * Entry point server KampusLedger (tanpa dependensi pihak ketiga).
 */
import http from "node:http";
import { config, publicConfig } from "./config.js";
import { handleApi } from "./api.js";
import { serveStatic, sendError } from "./http.js";
import { store } from "./store.js";
import { seedIfEmpty } from "./seed.js";

seedIfEmpty();

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const handled = await handleApi(req, res, url.pathname, url.searchParams);
      if (handled === undefined) {
        return; // response sudah dikirim
      }
      return sendError(res, 404, "NOT_FOUND", `Endpoint tidak ditemukan: ${url.pathname}`);
    }
    if (serveStatic(req, res, url.pathname)) return;
    if (serveStatic(req, res, "/index.html")) return;
    return sendError(res, 404, "NOT_FOUND", "Halaman tidak ditemukan");
  } catch (error) {
    console.error("[server] error tak tertangani:", error);
    if (!res.headersSent) sendError(res, 500, "INTERNAL", error.message);
  } finally {
    if (process.env.KL_VERBOSE) {
      console.log(`${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started}ms)`);
    }
  }
});

server.listen(config.port, () => {
  const mode = config.ledgerMode === "devnet" ? `Solana Devnet (${config.rpcUrl})` : "simulasi lokal";
  console.log("");
  console.log("  KampusLedger MVP siap dijalankan");
  console.log(`  • URL          : http://localhost:${config.port}`);
  console.log(`  • Ledger       : ${mode}`);
  console.log(`  • Berkas       : ${config.filesDir}`);
  console.log(`  • Kegiatan     : ${store.listActivities().length} kegiatan di basis data`);
  console.log("");
});

process.on("SIGINT", () => {
  console.log("\nMenghentikan server...");
  server.close(() => process.exit(0));
});
