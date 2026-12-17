// Vercel funksiyalari va lokal server uchun umumiy yordamchilar.
// "_" bilan boshlangan papka Vercel'da alohida endpoint bo'lmaydi.

const MAX_BODY = 32 * 1024; // 32 KB

export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

/** JSON tanani o'qiydi: Vercel'da req.body tayyor, lokal serverda oqimdan o'qiladi. */
export async function readJson(req) {
  if (req.body !== undefined) {
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8") || "{}");
    return req.body ?? {};
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Juda katta so'rov"), { status: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

export const queryParam = (req, name) =>
  new URL(req.url, "http://localhost").searchParams.get(name);
