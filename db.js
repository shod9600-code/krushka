// Arizalar ma'lumot qatlami.
// - Vercel: BLOB_READ_WRITE_TOKEN yoki BLOB_STORE_ID bo'lsa — private Vercel Blob'dagi arizalar.json.
// - Lokal: node:sqlite (Node 22.13+) bilan arizalar.db fayli.
// Barcha funksiyalar async. Ariza maydonlari: id, ism, telefon, xizmat, izoh, holat, yaratilgan.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOLATLAR = ["yangi", "jarayonda", "bajarildi", "bekor"];

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

/* ------------------------------ Vercel Blob ------------------------------ */

const BLOB_PATH = "arizalar.json";
const MAX_URINISH = 10;
const kut = (ms) => new Promise((r) => setTimeout(r, ms));

let blobSdk;
async function sdk() {
  blobSdk ??= await import("@vercel/blob");
  return blobSdk;
}

async function blobOqi() {
  const { get } = await sdk();
  const natija = await get(BLOB_PATH, { access: "private", useCache: false });
  if (!natija) return { data: { nextId: 1, items: [] }, etag: null };
  const matn = await new Response(natija.stream).text();
  return { data: JSON.parse(matn), etag: natija.blob.etag };
}

/**
 * O'qi → o'zgartir → yoz. Fayl orada o'zgargan bo'lsa (ETag mos kelmasa),
 * tasodifiy kutib qaytadan urinadi — bir vaqtda kelgan arizalar bir-birini o'chirmaydi.
 * `ozgartir(data)` { natija, ozgardi } qaytaradi.
 */
async function blobOzgartir(ozgartir) {
  const { put, BlobPreconditionFailedError } = await sdk();

  for (let urinish = 1; urinish <= MAX_URINISH; urinish++) {
    const { data, etag } = await blobOqi();
    const { natija, ozgardi } = ozgartir(data);
    if (!ozgardi) return natija;

    try {
      await put(BLOB_PATH, JSON.stringify(data), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
      });
      return natija;
    } catch (error) {
      const toqnashuv =
        error instanceof BlobPreconditionFailedError ||
        (!etag && /already exists/i.test(String(error?.message)));
      if (!toqnashuv || urinish === MAX_URINISH) throw error;
      await kut(50 + Math.random() * 200 * urinish);
    }
  }
}

const blob = {
  async qoshish(ariza) {
    return blobOzgartir((data) => {
      const yangi = {
        id: data.nextId,
        ...ariza,
        holat: "yangi",
        yaratilgan: hozir(),
      };
      data.nextId += 1;
      data.items.push(yangi);
      return { natija: yangi, ozgardi: true };
    });
  },
  async royxat() {
    const { data } = await blobOqi();
    return [...data.items].sort((a, b) => b.id - a.id);
  },
  async holatOzgartir(id, holat) {
    return blobOzgartir((data) => {
      const item = data.items.find((x) => x.id === id);
      if (!item) return { natija: null, ozgardi: false };
      item.holat = holat;
      return { natija: item, ozgardi: true };
    });
  },
  async ochirish(id) {
    return blobOzgartir((data) => {
      const oldin = data.items.length;
      data.items = data.items.filter((x) => x.id !== id);
      const ozgardi = data.items.length !== oldin;
      return { natija: ozgardi, ozgardi };
    });
  },
};

// SQLite'dagi datetime('now','localtime') bilan bir xil ko'rinish: "YYYY-MM-DD HH:MM:SS" (Toshkent vaqti)
function hozir() {
  return new Date()
    .toLocaleString("sv-SE", { timeZone: process.env.TZ_NAME || "Asia/Tashkent" })
    .slice(0, 19);
}

/* -------------------------------- SQLite --------------------------------- */

let sqliteDb;
async function sqlite() {
  if (sqliteDb) return sqliteDb;
  if (process.env.VERCEL) {
    throw new Error("Vercel'da Blob ulanmagan: Storage → Blob yarating va loyihaga ulang.");
  }
  const { DatabaseSync } = await import("node:sqlite");
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const db = new DatabaseSync(path.join(dir, "arizalar.db"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS arizalar (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ism        TEXT NOT NULL,
      telefon    TEXT NOT NULL,
      xizmat     TEXT,
      izoh       TEXT,
      holat      TEXT NOT NULL DEFAULT 'yangi',
      yaratilgan TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    )
  `);
  // Faqat ? belgili so'rovlar
  sqliteDb = {
    insert: db.prepare("INSERT INTO arizalar (ism, telefon, xizmat, izoh) VALUES (?, ?, ?, ?)"),
    byId: db.prepare("SELECT * FROM arizalar WHERE id = ?"),
    all: db.prepare("SELECT * FROM arizalar ORDER BY id DESC"),
    setHolat: db.prepare("UPDATE arizalar SET holat = ? WHERE id = ?"),
    del: db.prepare("DELETE FROM arizalar WHERE id = ?"),
  };
  return sqliteDb;
}

const lokal = {
  async qoshish({ ism, telefon, xizmat = null, izoh = null }) {
    const q = await sqlite();
    const { lastInsertRowid } = q.insert.run(ism, telefon, xizmat, izoh);
    return { ...q.byId.get(Number(lastInsertRowid)) };
  },
  async royxat() {
    return (await sqlite()).all.all().map((r) => ({ ...r }));
  },
  async holatOzgartir(id, holat) {
    const q = await sqlite();
    if (q.setHolat.run(holat, id).changes === 0) return null;
    return { ...q.byId.get(id) };
  },
  async ochirish(id) {
    return (await sqlite()).del.run(id).changes > 0;
  },
};

/* ------------------------------ Umumiy API ------------------------------- */

const store = () => (useBlob() ? blob : lokal);

/** Arizani saqlaydi va to'liq yozuvni (id bilan) qaytaradi. */
export const arizaQoshish = (ariza) =>
  store().qoshish({
    ism: ariza.ism,
    telefon: ariza.telefon,
    xizmat: ariza.xizmat ?? null,
    izoh: ariza.izoh ?? null,
  });
export const arizalarRoyxati = () => store().royxat();
export const holatOzgartir = (id, holat) => store().holatOzgartir(id, holat);
export const arizaOchirish = (id) => store().ochirish(id);
export const saqlashJoyi = () => (useBlob() ? "Vercel Blob (arizalar.json)" : "SQLite (arizalar.db)");
