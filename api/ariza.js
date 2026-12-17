// POST /api/ariza — arizani avval bazaga yozadi, keyin Telegram'ga #raqam bilan yuboradi.
// Telegram ishlamasa ham ariza saqlanib qoladi.
import { arizaQoshish } from "../db.js";
import { readJson, sendJson } from "./_lib/http.js";

const str = (v, max = 1000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Sayt formasi maydonlarini (name, phone, course, comment ...) jadval ustunlariga moslaydi.
function normalize(data) {
  const ism = str(data.ism ?? data.name, 100);
  const telefon = str(data.telefon ?? data.phone, 50);
  const xizmat = str(data.xizmat ?? data.course, 200) || null;

  const qism = [];
  const comment = str(data.izoh ?? data.comment, 2000);
  if (comment) qism.push(comment);
  if (str(data.contactExtra)) qism.push(`Доп. контакт: ${str(data.contactExtra, 200)}`);
  if (str(data.preferredChannel)) qism.push(`Способ связи: ${str(data.preferredChannel, 100)}`);
  if (str(data.format)) qism.push(`Формат: ${str(data.format, 100)}`);
  if (str(data.source)) qism.push(`Источник: ${str(data.source, 100)}`);

  return { ism, telefon, xizmat, izoh: qism.length ? qism.join("\n") : null };
}

async function telegramgaYubor(ariza) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const lines = [`Новая заявка #${ariza.id}`, `Имя: ${ariza.ism}`, `Телефон: ${ariza.telefon}`];
  if (ariza.xizmat) lines.push(`Курс: ${ariza.xizmat}`);
  if (ariza.izoh) lines.push(ariza.izoh);

  // await majburiy: funksiya javob qaytargach Vercel uni to'xtatadi
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: lines.join("\n") }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Telegram API: ${response.status}`);
  return true;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { ok: false, error: "Faqat POST" });
  }

  let data;
  try {
    data = await readJson(req);
  } catch (error) {
    return sendJson(res, error.status || 400, { ok: false, error: "Noto'g'ri so'rov" });
  }

  const ariza = normalize(data || {});
  if (ariza.ism.length < 2 || !ariza.telefon) {
    return sendJson(res, 400, { ok: false, error: "Ism yoki telefon to'ldirilmagan" });
  }

  // 1) Avval bazaga yozamiz
  let saqlangan;
  try {
    saqlangan = await arizaQoshish(ariza);
  } catch (error) {
    console.error("Bazaga yozishda xato:", error);
    return sendJson(res, 500, { ok: false, error: "Ariza saqlanmadi" });
  }

  // 2) Keyin Telegram — xato bo'lsa ham ariza saqlangan
  let telegramSent = false;
  try {
    telegramSent = await telegramgaYubor(saqlangan);
  } catch (error) {
    console.warn(`Ariza #${saqlangan.id} Telegram'ga yuborilmadi:`, error.message);
  }

  return sendJson(res, 200, { ok: true, id: saqlangan.id, telegramSent });
}
