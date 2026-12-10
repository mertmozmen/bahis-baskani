// Resmi iddaa oranları (iddaa.com açık bülten akışı; Nesine, Misli, Bilyoner gibi yasal bayilerde oranlar aynıdır).
// Akış tarayıcıdan çekilir (CORS açık): oranlar anlıktır ve derleme sunucusunun konumundan etkilenmez.
// Maçlar takım adı + başlama saati ile eşleştirilir; iddaa marketleri modelin seçim anahtarlarına çevrilir.
import { cdf } from './canli-b.js';

const KAYNAK = st => `https://sportsbookv2.iddaa.com/sportsbook/events?st=${st}&type=0&version=0`;
const SAKLA = 'bb-iddaa-v1', OMUR = 10 * 60e3; // 10 dakikada bir tazelenir

const ATILAN = new Set(['fc', 'cf', 'sc', 'cd', 'ud', 'sd', 'ac', 'fk', 'sk', 'club', 'de', 'al', 'the', 'w', 'afc', 'bk', 'if', 'as', 'us', 'ss', 'cp', 'kv', 'sv', 'vfb', 'vfl', 'jk', 'spor', 'kulubu']);
const parca = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\((k|w|kadin|women)\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(x => x && !ATILAN.has(x));
const tutar = (t, u) => t === u || (t.length >= 4 && u.length >= 4 && (t.startsWith(u.slice(0, 4)) || u.startsWith(t.slice(0, 4)))) || (t.length === 1 && u.startsWith(t)) || (u.length === 1 && t.startsWith(u));
// tek başına takımı belirtmeyen kelimeler: eşleşirse sayılır ama "güçlü" eşleşme yerine geçmez
const ZAYIF = new Set(['san', 'santa', 'real', 'atletico', 'athletic', 'united', 'city', 'sporting', 'deportivo', 'union', 'club', 'cd', 'ud', 'ad', 'ce', 'ue', 'sd', 'cf', 'ca', 'cs', 'rc', 'fc', 'b', 'c', 'ii', 'u23', 'u21', 'u19', 'town', 'county', 'rovers', 'wanderers', 'inter', 'dinamo', 'dynamo', 'olimpico', 'olympic', 'racing', 'st', 'saint', 'de', 'del', 'la', 'los', 'las', 'el']);
// döner: { s: benzerlik (0–1), g: en az bir güçlü kelime eşleşti mi, tam: kısa adın bütün kelimeleri güçlü eşleşti mi }
function benzer(a, b) {
  const x = parca(a), y = parca(b); if (!x.length || !y.length) return { s: 0, g: false, tam: false };
  const [kisa, uzun] = x.length <= y.length ? [x, y] : [y, x];
  let n = 0, g = 0;
  for (const t of kisa) { const u = uzun.find(v => tutar(t, v)); if (u) { n++; if (!ZAYIF.has(t) && !ZAYIF.has(u) && t.length >= 3 && u.length >= 3) g++; } }
  return { s: n / kisa.length, g: g > 0, tam: g === kisa.filter(t => !ZAYIF.has(t)).length && g > 0 };
}
const kadinMi = s => /\((k|w)\)/i.test(s);

// ---- iddaa market kodları → modelin seçim anahtarları ---------------------------------
// Kodlar model olasılıklarıyla karşılaştırılarak doğrulandı (2/88 ilk yarı, 2/36 ikinci yarı, 2/60 ilk yarı alt/üst…).
function futbolOran(e) {
  const o = {};
  const koy = (k, v) => { if (v > 1) o[k] = v; };
  for (const m of e.m || []) {
    const by = Object.fromEntries((m.o || []).map(x => [x.n, x.odd])), L = m.sov != null ? parseFloat(m.sov) : null, kk = L != null ? Math.round(L * 10) : null;
    switch (`${m.t}/${m.st}`) {
      case '1/1': koy('ms1', by['1']); koy('msx', by['0']); koy('ms2', by['2']); break;
      case '2/92': koy('cs1x', by['1 ve 0']); koy('cs12', by['1 ve 2']); koy('csx2', by['0 ve 2']); break;
      case '2/101': if ([5, 15, 25, 35, 45].includes(kk)) { koy(`ust${kk}`, by['Üst']); koy(`alt${kk}`, by['Alt']); } break;
      case '2/89': koy('kgvar', by['Var']); koy('kgyok', by['Yok']); break;
      case '2/88': koy('iy1', by['1']); koy('iyx', by['0']); koy('iy2', by['2']); break;
      case '2/60': if (kk === 5 || kk === 15) { koy(`iyust${kk}`, by['Üst']); koy(`iyalt${kk}`, by['Alt']); } break;
      case '2/720': koy('iykgvar', by['Var']); koy('iykgyok', by['Yok']); break;
      case '2/91': koy('tek', by['Tek']); koy('cift', by['Çift']); break;
      case '2/603': if ([5, 15, 25].includes(kk)) { koy(`evust${kk}`, by['Üst']); koy(`evalt${kk}`, by['Alt']); } break;
      case '2/604': if ([5, 15, 25].includes(kk)) { koy(`depust${kk}`, by['Üst']); koy(`depalt${kk}`, by['Alt']); } break;
      case '2/100': if (L === -1) { koy('hnd1', by['1']); koy('hndx1', by['0']); } else if (L === 1) { koy('hnd2', by['2']); koy('hndx2', by['0']); } break;
    }
  }
  return o;
}
function basketOran(e) {
  const o = {}, cizgi = {};
  const koy = (k, v) => { if (v > 1) o[k] = v; };
  for (const m of e.m || []) {
    const by = Object.fromEntries((m.o || []).map(x => [x.n, x.odd])), L = m.sov != null ? parseFloat(m.sov) : null;
    switch (`${m.t}/${m.st}`) {
      case '1/2': koy('ms1', by['1']); koy('ms2', by['2']); break;
      case '2/113': if (L != null) { koy(`h:${L}:1`, by['1']); koy(`h:${L}:2`, by['2']); cizgi.h = L; } break; // ev sahibinin handikabı
      case '2/114': if (L != null) { koy(`t:${L}:u`, by['Üst']); koy(`t:${L}:a`, by['Alt']); cizgi.t = L; } break;
    }
  }
  return { o, cizgi };
}

// ---- çekme ve eşleştirme ------------------------------------------------------------------
async function akis(st) {
  const r = await fetch(KAYNAK(st), { credentials: 'omit' });
  if (!r.ok) throw new Error('iddaa ' + r.status);
  const j = await r.json();
  return j?.data?.events || [];
}

export function eslestir(fixtures, olaylar, kadinLig) {
  const out = {};
  const zaman = new Map(); // 15 dakikalık dilim → olaylar (hızlı arama)
  for (const e of olaylar) { const k = Math.floor(e.d / 900); if (!zaman.has(k)) zaman.set(k, []); zaman.get(k).push(e); }
  const kullanilan = new Map();
  for (const f of fixtures) {
    const t = Math.round(+new Date(f.date) / 60e3), kadin = kadinLig(f.lg), dilim = Math.floor(t / 15);
    let en = null;
    for (const e of [-2, -1, 0, 1, 2].flatMap(d => zaman.get(dilim + d) || [])) {
      if (Math.abs(e.d / 60 - t) > 30 || kadinMi(e.hn + e.an) !== kadin) continue;
      const h = benzer(f.home.n, e.hn), a = benzer(f.away.n, e.an);
      // iki tarafta da güçlü eşleşme ya da bir takım tam tutup öteki en az bir kelimede örtüşüyor
      // (bir takım aynı saatte iki maç oynayamaz; yeniden adlanan kulüpler böyle yakalanır)
      const ok = (h.g && a.g && h.s >= 0.5 && a.s >= 0.5) || ((h.tam && a.s > 0) || (a.tam && h.s > 0));
      if (!ok) continue;
      const puan = h.s + a.s + (h.g ? 0.5 : 0) + (a.g ? 0.5 : 0) - Math.abs(e.d / 60 - t) / 600;
      if (!en || puan > en.puan) en = { e, puan };
    }
    if (!en) continue;
    const once = kullanilan.get(en.e.i); // aynı iddaa maçı iki fikstüre eşlenmesin
    if (once && once.puan >= en.puan) continue;
    if (once) delete out[once.fid];
    kullanilan.set(en.e.i, { fid: f.id, puan: en.puan });
    if (f.sp === 'b') { const b = basketOran(en.e); if (Object.keys(b.o).length) out[f.id] = { ...b, ad: `${en.e.hn} – ${en.e.an}` }; }
    else { const o = futbolOran(en.e); if (Object.keys(o).length) out[f.id] = { o, ad: `${en.e.hn} – ${en.e.an}` }; }
  }
  return out;
}

let bellek = null, suren = null;
// fixtures: sitenin maç listesi · kadinLig: lig kimliği kadınlar ligi mi
export function iddaaYukle(fixtures, kadinLig) {
  if (bellek && Date.now() - bellek.at < OMUR) return Promise.resolve(bellek);
  if (!bellek) try { const s = JSON.parse(sessionStorage.getItem(SAKLA) || 'null'); if (s && Date.now() - s.at < OMUR) { bellek = s; return Promise.resolve(s); } } catch { /* özel sekme */ }
  if (suren) return suren;
  const fut = fixtures.filter(f => f.sp !== 'b'), bas = fixtures.filter(f => f.sp === 'b');
  suren = Promise.all([fut.length ? akis(1) : [], bas.length ? akis(2) : []]).then(([e1, e2]) => {
    bellek = { at: Date.now(), m: { ...eslestir(fut, e1, kadinLig), ...eslestir(bas, e2, kadinLig) } };
    try { sessionStorage.setItem(SAKLA, JSON.stringify(bellek)); } catch { /* yer yok */ }
    return bellek;
  }).finally(() => { suren = null; });
  return suren;
}
export const iddaaHazir = () => bellek && Date.now() - bellek.at < OMUR * 3 ? bellek : null;

// Basketbolda iddaa çizgileri modelin hazır çizgileriyle çakışmayabilir: olasılık modelin dağılımından hesaplanır
export function basketOlasilik(f, k) {
  const a = k.split(':'), b = f.b; if (!b?.sm || !b?.st) return null;
  if (a[0] === 'h') { const l = +a[1], p1 = 1 - cdf((-l - b.m) / b.sm); return a[2] === '1' ? p1 : 1 - p1; }
  if (a[0] === 't') { const l = +a[1], pu = 1 - cdf((l - b.t) / b.st); return a[2] === 'u' ? pu : 1 - pu; }
  return null;
}
