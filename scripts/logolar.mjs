// ESPN takım logolarını siteyle birlikte sunar.
// a.espncdn.com Türkiye'deki bazı ağlardan açılmıyor (TLS bağlantısı kesiliyor), logolar boş kalıyordu.
// Bu betik site/data altındaki JSON'larda geçen ESPN logo adreslerini bulur, küçültülmüş PNG olarak
// site/img/logo/ içine indirir (algowai.shop eşitlemesi yalnız css/js/img/data klasörlerini alır) ve JSON'lardaki adresi yerel yola çevirir. İnen logolar cache/logo/ içinde
// saklanır ("veri" dalına yazılır), sonraki çalıştırmalarda yalnızca yeniler indirilir.
// İnemeyen logo orijinal adresiyle kalır (ziyaretçinin ağı açıyorsa yine görünür).
import { readdir, readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const KOK = path.resolve(import.meta.dirname, '..');
const VERI = path.join(KOK, 'site', 'data');
const HEDEF = path.join(KOK, 'site', 'img', 'logo');
const ONBELLEK = path.join(KOK, 'cache', 'logo');
const BOY = 96; // kartta 40px, maç sayfasında ~56px; 2x ekran için yeter
const RE = /https:\/\/a\.espncdn\.com\/i\/teamlogos\/[^"\s?]+\.png/g;

const dosyaAdi = u => u.replace('https://a.espncdn.com/i/teamlogos/', '').replace(/\/500\//, '/').replace(/[^a-z0-9.]+/gi, '-').toLowerCase();

async function jsonlar(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await jsonlar(p)); else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

async function indir(u, hedef) {
  const yol = u.replace('https://a.espncdn.com', '');
  for (const adres of [`https://a.espncdn.com/combiner/i?img=${yol}&w=${BOY}&h=${BOY}`, u]) {
    try {
      const r = await fetch(adres, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) continue;
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length < 100 || b.readUInt32BE(0) !== 0x89504e47) continue; // PNG imzası
      await writeFile(hedef, b);
      return true;
    } catch { /* sıradaki adres */ }
  }
  return false;
}

async function havuz(isler, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < isler.length) await fn(isler[i++]); }));
}

const dosyalar = await jsonlar(VERI);
const metin = new Map();
const adresler = new Set();
for (const p of dosyalar) {
  const s = await readFile(p, 'utf8'); metin.set(p, s);
  for (const m of s.matchAll(RE)) adresler.add(m[0]);
}
await mkdir(HEDEF, { recursive: true }); await mkdir(ONBELLEK, { recursive: true });

const hazir = new Map(); let yeni = 0, eski = 0, hata = 0;
await havuz([...adresler], 8, async u => {
  const ad = dosyaAdi(u), hedef = path.join(HEDEF, ad), ob = path.join(ONBELLEK, ad);
  if (existsSync(ob) && (await stat(ob)).size > 100) { await copyFile(ob, hedef); eski++; hazir.set(u, ad); return; }
  if (await indir(u, hedef)) { await copyFile(hedef, ob); yeni++; hazir.set(u, ad); return; }
  hata++;
});

let degisen = 0;
for (const [p, s] of metin) {
  const t = s.replace(RE, u => hazir.has(u) ? `img/logo/${hazir.get(u)}` : u);
  if (t !== s) { await writeFile(p, t); degisen++; }
}
console.log(`Logolar: ${adresler.size} adres · önbellekten ${eski} · yeni ${yeni} · inemeyen ${hata} · ${degisen} JSON güncellendi`);
