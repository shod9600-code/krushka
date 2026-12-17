// Faqat lokal ishlatish uchun server (Vercel'ga yuklanmaydi — .vercelignore).
// Ishga tushirish: npm start   (lokal SQLite uchun Node.js 22.13+)
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile(path.join(ROOT, ".env"));
} catch {
  // .env bo'lmasa — Telegram va admin panel o'chiq
}

const { default: arizaHandler } = await import("./api/ariza.js");
const { default: adminHandler } = await import("./api/admin.js");
const { saqlashJoyi } = await import("./db.js");

const PORT = Number(process.env.PORT) || 8080;

// Faqat shu fayllar brauzerga beriladi (baza, .env, server kodi — yo'q)
const PUBLIC_FILES = new Set(["index.html", "styles.css", "script.js", "admin.html", "admin.js"]);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
};

const API = { "/api/ariza": arizaHandler, "/api/admin": adminHandler };

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");

    if (API[pathname]) return await API[pathname](req, res);

    let name = pathname === "/" ? "index.html" : pathname.slice(1);
    if (name === "admin") name = "admin.html"; // vercel.json dagi rewrite bilan bir xil
    if (req.method !== "GET" || !PUBLIC_FILES.has(name)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 Not Found");
    }

    const body = await fs.readFile(path.join(ROOT, name));
    res.writeHead(200, { "Content-Type": MIME[path.extname(name)] });
    res.end(body);
  } catch (error) {
    console.error("Server xatosi:", error);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    res.end('{"ok":false,"error":"Server xatosi"}');
  }
});

server.listen(PORT, "localhost", () => {
  console.log(`Sayt: http://localhost:${PORT}/   Admin: http://localhost:${PORT}/admin`);
  console.log(`Arizalar: ${saqlashJoyi()}`);
  console.log(`Telegram: ${process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID ? "yoqilgan" : "o'chiq"}`);
  console.log(`Admin panel: ${process.env.ADMIN_PASSWORD ? "yoqilgan" : "o'chiq (.env da ADMIN_PASSWORD yo'q)"}`);
});
