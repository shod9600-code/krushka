// /api/admin — admin panel uchun: arizalar ro'yxati, holatni o'zgartirish, o'chirish.
// Kirish: "Authorization: Bearer <ADMIN_PASSWORD>". Parol faqat process.env'dan o'qiladi.
import crypto from "node:crypto";
import { HOLATLAR, arizaOchirish, arizalarRoyxati, holatOzgartir } from "../db.js";
import { queryParam, readJson, sendJson } from "./_lib/http.js";

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

function ruxsatBor(req) {
  const parol = process.env.ADMIN_PASSWORD;
  if (!parol) return null; // sozlanmagan
  const header = req.headers.authorization || "";
  const berilgan = header.startsWith("Bearer ") ? header.slice(7) : "";
  return crypto.timingSafeEqual(hash(berilgan), hash(parol));
}

const idOl = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export default async function handler(req, res) {
  const ruxsat = ruxsatBor(req);
  if (ruxsat === null) {
    return sendJson(res, 503, { ok: false, error: "ADMIN_PASSWORD sozlanmagan" });
  }
  if (!ruxsat) {
    return sendJson(res, 401, { ok: false, error: "Parol noto'g'ri" });
  }

  try {
    if (req.method === "GET") {
      return sendJson(res, 200, { ok: true, holatlar: HOLATLAR, items: await arizalarRoyxati() });
    }

    if (req.method === "PATCH") {
      const { id, holat } = await readJson(req);
      const n = idOl(id);
      if (!n || !HOLATLAR.includes(holat)) {
        return sendJson(res, 400, { ok: false, error: "id yoki holat noto'g'ri" });
      }
      const item = await holatOzgartir(n, holat);
      if (!item) return sendJson(res, 404, { ok: false, error: "Ariza topilmadi" });
      return sendJson(res, 200, { ok: true, item });
    }

    if (req.method === "DELETE") {
      const n = idOl(queryParam(req, "id"));
      if (!n) return sendJson(res, 400, { ok: false, error: "id noto'g'ri" });
      const ochdi = await arizaOchirish(n);
      if (!ochdi) return sendJson(res, 404, { ok: false, error: "Ariza topilmadi" });
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader("Allow", "GET, PATCH, DELETE");
    return sendJson(res, 405, { ok: false, error: "Ruxsat etilmagan metod" });
  } catch (error) {
    console.error("Admin API xatosi:", error);
    return sendJson(res, 500, { ok: false, error: "Server xatosi" });
  }
}
