// Bahis Başkanı — ek ligler: yalnızca skor verisi olan futbol ligleri ve basketbol
// Futbol (SKOR) ve bazı basketbol ligleri Flashscore sonuç sayfalarından, NBA ve NCAA ESPN skor tablosundan okunur.
// Biten maçlar cache/ içinde saklanır; her çalıştırmada yalnızca son sayfa ve fikstür yenilenir.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKOR, BASKET, FIXTURE_DAYS, BASKET_DAYS, UA, TR_NAMES } from './config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'cache');
const ONLY = process.argv.find(a => a.startsWith('--lig='))?.slice(6);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FS = 'https://www.flashscore.com', FEED = 'https://local-global.flashscore.ninja/2/x/feed', LOGO = 'https://static.flashscore.com/res/image/data/';

async function get(url, headers = {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en', ...headers }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (r.ok) return await r.text();
      if (r.status === 403 || r.status === 410) { console.log(`  ! ${r.status}: ${url}`); return null; }
    } catch { /* yeniden dene */ }
    await sleep(900 * (i + 1));
  }
  console.log(`  ! alınamadı: ${url}`); return null;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

// ---- Flashscore -----------------------------------------------------------------
const parseFeed = txt => (txt || '').split('~').map(r => Object.fromEntries(r.split('¬').filter(Boolean).map(kv => { const i = kv.indexOf('÷'); return [kv.slice(0, i), kv.slice(i + 1)]; }))).filter(r => r.AA);
const embedded = (html, key) => { const m = new RegExp("initialFeeds\\['" + key + "'\\]\\s*=\\s*\\{\\s*data:\\s*`([\\s\\S]*?)`,").exec(html || ''); return m ? parseFeed(m[1]) : null; };
const trn = n => TR_NAMES[n] || n; // Fenerbahce → Fenerbahçe
const num = v => v == null || v === '' || Number.isNaN(+v) ? null : +v;
const team = (r, s) => ({ id: 'f' + r[s ? 'PY' : 'PX'], name: trn(r[s ? 'AF' : 'AE']), abbr: r[s ? 'WN' : 'WM'] || (r[s ? 'AF' : 'AE'] || '').slice(0, 3).toUpperCase(), logo: r[s ? 'OB' : 'OA'] ? LOGO + r[s ? 'OB' : 'OA'] : null });
const iso = r => new Date(+r.AD * 1000).toISOString();

// bir lig sayfasının bütün sonuçları (ilk sayfa gömülü gelir, devamı akıştan)
async function fsResults(slug, haveAll) {
  const html = await get(`${FS}/${slug}/results/`); if (!html) return null;
  const recs = embedded(html, 'results'); if (!recs) return null;
  const sport = /"sport_id":(\d+)/.exec(html)?.[1], cid = /country_id = (\d+);tournament_id = "(\w+)"/.exec(html), season = /seasonId: (\d+)/.exec(html)?.[1];
  if (!haveAll(recs) && sport && cid && season) {
    for (let p = 1; p <= 80; p++) {
      const more = parseFeed(await get(`${FEED}/tr_${sport}_${cid[1]}_${cid[2]}_${season}_${p}_3_en_1`, { 'x-fsign': 'SW9D1eZo' }));
      if (!more.length) break; recs.push(...more);
      if (haveAll(more)) break;
      await sleep(150);
    }
  }
  return { recs, season: season || null };
}
async function fsFixtures(slug) { return embedded(await get(`${FS}/${slug}/fixtures/`), 'fixtures') || []; }
// geçen sezonun sonuçları: arşivdeki en yeni sezon, içinde bulunulan sezonla aynı değilse o alınır
async function fsPrev(slug, isCurrent) {
  const html = await get(`${FS}/${slug}/archive/`); if (!html) return null;
  const base = slug.split('/').slice(0, 2).join('/'), last = slug.split('/')[2];
  const all = [...new Set([...html.matchAll(new RegExp(`${last}-(\\d{4}(?:-\\d{4})?)\\\\?/`, 'g'))].map(m => m[1]))].sort().reverse();
  for (const y of all.slice(0, 2)) {
    const ps = `${base}/${last}-${y}`, res = await fsResults(ps, () => false);
    if (res?.recs.length && !res.recs.some(isCurrent)) return { slug: ps, recs: res.recs };
  }
  return null;
}

// ---- futbol: skor ligleri --------------------------------------------------------
const okSoccer = r => r.AB === '3' && r.AC === '3' && num(r.AG) != null && num(r.AH) != null;
function soccerEvent(r, lg, grp, cur) {
  const hs = num(r.AG), as = num(r.AH), h2 = num(r.BC), a2 = num(r.BD);
  const ht = h2 != null && a2 != null && h2 <= hs && a2 <= as; // ikinci yarı golleri verilmişse devre skoru çıkarılır
  return { id: 'f' + r.AA, date: iso(r), lg: lg.id, grp, cur, rnd: r.ER || null, home: { ...team(r, 0), score: hs, ht: ht ? hs - h2 : null }, away: { ...team(r, 1), score: as, ht: ht ? as - a2 : null }, goals: [] };
}
function table(events, teams) {
  const T = new Map();
  for (const t of teams) T.set(t.id, { id: t.id, grp: t.grp, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
  for (const e of events) {
    const h = T.get(e.home.id), a = T.get(e.away.id); if (!h || !a) continue;
    h.p++; a.p++; h.gf += e.home.score; h.ga += e.away.score; a.gf += e.away.score; a.ga += e.home.score;
    if (e.home.score > e.away.score) { h.w++; a.l++; h.pts += 3; } else if (e.home.score < e.away.score) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
  }
  const out = [...T.values()].sort((x, y) => (x.grp || 0) - (y.grp || 0) || y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
  let g = null, r = 0; for (const s of out) { if (s.grp !== g) { g = s.grp; r = 0; } s.rank = ++r; }
  return out;
}
async function runSkor(lg) {
  console.log(`\n== ${lg.name} (${lg.id})`);
  const file = path.join(CACHE, `${lg.id}.json`);
  const cache = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { events: {} };
  cache.events ||= {}; cache.prev ||= {}; cache.seasons ||= {};
  const fixtures = new Map(), teams = new Map(); let ok = 0;
  await pool(lg.fs, 3, async (slug, gi) => {
    const grp = lg.grp ? gi + 1 : undefined;
    const res = await fsResults(slug, part => part.some(r => cache.events['f' + r.AA]));
    if (!res) { console.log(`  ! sonuç sayfası okunamadı: ${slug}`); return; }
    ok++; const recs = res.recs;
    // yeni sezon başladıysa eski kayıtlar "geçen sezon" olur
    if (cache.seasons[slug] && res.season && cache.seasons[slug] !== res.season) for (const e of Object.values(cache.events)) if (e.grp === grp) e.cur = false;
    if (res.season) cache.seasons[slug] = res.season;
    for (const r of recs) if (okSoccer(r)) { const e = soccerEvent(r, lg, grp, true); cache.events[e.id] = e; }
    for (const r of await fsFixtures(slug)) {
      if (r.AB !== '1' || !r.PX || !r.PY) continue;
      fixtures.set('f' + r.AA, { id: 'f' + r.AA, date: iso(r), home: 'f' + r.PX, away: 'f' + r.PY, grp, rnd: r.ER || null });
      for (const s of [0, 1]) { const t = team(r, s); if (!teams.has(t.id)) teams.set(t.id, { ...t, grp }); }
    }
    for (const r of recs) for (const s of [0, 1]) { const t = team(r, s); if (!teams.has(t.id)) teams.set(t.id, { ...t, grp }); }
    // geçen sezon (bir kez): takım güçlerinin ilk tahmini için
    if (lg.prev !== false && !cache.prev[slug]) {
      const pv = await fsPrev(slug, r => !!cache.events['f' + r.AA]);
      if (pv) { let n = 0; for (const r of pv.recs) if (okSoccer(r)) { const e = soccerEvent(r, lg, grp, false); e.prev = true; cache.events[e.id] = e; n++; } cache.prev[slug] = pv.slug; console.log(`  geçen sezon (${pv.slug.split('/').pop()}): ${n} maç`); }
    }
    await sleep(200);
  });
  if (!ok) throw new Error('hiçbir sonuç sayfası okunamadı');
  const now = Date.now(), up = [...fixtures.values()].filter(f => +new Date(f.date) > now - 3 * 3600e3 && !cache.events[f.id]).sort((a, b) => a.date.localeCompare(b.date));
  const teamList = [...teams.values()];
  const curEv = Object.values(cache.events).filter(e => e.cur);
  cache.league = lg.id; cache.lite = true; cache.fetchedAt = new Date().toISOString();
  cache.teams = teamList; cache.rosters = {}; cache.absences = []; cache.absencesAt = null;
  cache.fixtures = up.filter(f => +new Date(f.date) < now + FIXTURE_DAYS * 86400e3); cache.allFixtures = up.slice(0, lg.grp ? 400 : 80);
  cache.standings = table(curEv, teamList);
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify(cache));
  const noHt = Object.values(cache.events).filter(e => e.home.ht == null).length;
  console.log(`  kayıt: ${Object.keys(cache.events).length} maç (bu sezon ${curEv.length}, devre skoru olmayan ${noHt}), ${teamList.length} takım, ${cache.fixtures.length} yaklaşan maç`);
}

// ---- basketbol ---------------------------------------------------------------------
function bTable(games, teams) {
  const T = new Map(teams.map(t => [t.id, { id: t.id, p: 0, w: 0, l: 0, pf: 0, pa: 0 }]));
  for (const g of games) { const h = T.get(g.home.id), a = T.get(g.away.id); if (!h || !a) continue; h.p++; a.p++; h.pf += g.home.score; h.pa += g.away.score; a.pf += g.away.score; a.pa += g.home.score; if (g.home.score > g.away.score) { h.w++; a.l++; } else { a.w++; h.l++; } }
  const out = [...T.values()].filter(s => s.p).sort((x, y) => y.w / y.p - x.w / x.p || (y.pf - y.pa) / y.p - (x.pf - x.pa) / x.p);
  out.forEach((s, i) => { s.rank = i + 1; }); return out;
}
async function saveBasket(lg, cache, teams, fixtures, days) {
  const now = Date.now();
  const cur = Object.values(cache.games).filter(g => !g.prev);
  cache.league = lg.id; cache.sp = 'b'; cache.fetchedAt = new Date().toISOString();
  cache.teams = [...teams.values()];
  const up = [...fixtures.values()].filter(f => +new Date(f.date) > now - 3 * 3600e3 && !cache.games[f.id]).sort((a, b) => a.date.localeCompare(b.date));
  cache.fixtures = up.filter(f => +new Date(f.date) < now + days * 86400e3); cache.allFixtures = up.slice(0, 400);
  cache.standings = bTable(cur, cache.teams);
  await mkdir(CACHE, { recursive: true });
  await writeFile(path.join(CACHE, `b.${lg.id}.json`), JSON.stringify(cache));
  console.log(`  kayıt: ${Object.keys(cache.games).length} maç (bu sezon ${cur.length}), ${cache.teams.length} takım, ${cache.fixtures.length} yaklaşan maç`);
}
const loadB = async lg => { const f = path.join(CACHE, `b.${lg.id}.json`); const c = existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : { games: {} }; c.games ||= {}; c.prev ||= {}; return c; };

async function runBasketFS(lg) {
  console.log(`\n== ${lg.name} (${lg.id})`);
  const cache = await loadB(lg), teams = new Map(), fixtures = new Map();
  const game = (r, prev) => {
    const q = []; for (const [a, b] of [['BA', 'BB'], ['BC', 'BD'], ['BE', 'BF'], ['BG', 'BH']]) if (num(r[a]) != null && num(r[b]) != null) q.push([num(r[a]), num(r[b])]);
    return { id: 'f' + r.AA, date: iso(r), home: { id: 'f' + r.PX, name: trn(r.AE), score: num(r.AG) }, away: { id: 'f' + r.PY, name: trn(r.AF), score: num(r.AH) }, q: q.length === 4 ? q : null, ot: r.AC !== '3', prev: prev || undefined };
  };
  const okB = r => r.AB === '3' && ['3', '10'].includes(r.AC) && num(r.AG) > 20 && num(r.AH) > 20;
  for (const slug of lg.fs) {
    const res = await fsResults(slug, part => part.some(r => cache.games['f' + r.AA]));
    if (!res) throw new Error('sonuç sayfası okunamadı');
    const recs = res.recs; cache.seasons ||= {};
    if (cache.seasons[slug] && res.season && cache.seasons[slug] !== res.season) for (const g of Object.values(cache.games)) g.prev = true;
    if (res.season) cache.seasons[slug] = res.season;
    for (const r of recs) { if (okB(r)) cache.games['f' + r.AA] = game(r); for (const s of [0, 1]) { const t = team(r, s); teams.set(t.id, t); } }
    for (const r of await fsFixtures(slug)) { if (r.AB !== '1' || !r.PX || !r.PY) continue; fixtures.set('f' + r.AA, { id: 'f' + r.AA, date: iso(r), home: 'f' + r.PX, away: 'f' + r.PY }); for (const s of [0, 1]) { const t = team(r, s); teams.set(t.id, t); } }
    if (!cache.prev[slug]) {
      const pv = await fsPrev(slug, r => !!cache.games['f' + r.AA]);
      if (pv) { let n = 0; for (const r of pv.recs) if (okB(r)) { cache.games['f' + r.AA] = game(r, true); n++; } cache.prev[slug] = pv.slug; console.log(`  geçen sezon (${pv.slug.split('/').pop()}): ${n} maç`); }
    }
  }
  for (const t of cache.teams || []) if (!teams.has(t.id)) teams.set(t.id, t);
  await saveBasket(lg, cache, teams, fixtures, BASKET_DAYS);
}

async function runBasketESPN(lg) {
  console.log(`\n== ${lg.name} (${lg.id})`);
  const cache = await loadB(lg); cache.days ||= {};
  const teams = new Map((cache.teams || []).map(t => [t.id, t])), fixtures = new Map();
  const now = new Date(), y = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const start = +new Date(`${y}-${lg.start}T12:00:00Z`), days = [];
  for (let t = start; t <= +now + (BASKET_DAYS + 1) * 86400e3; t += 86400e3) days.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, ''));
  const todo = days.filter(d => !cache.days[d]); let fail = 0;
  await pool(todo, 4, async d => {
    const txt = await get(`https://site.api.espn.com/apis/site/v2/sports/basketball/${lg.espn}/scoreboard?dates=${d}&limit=500${lg.groups ? '&groups=' + lg.groups : ''}`);
    let j; try { j = JSON.parse(txt); } catch { fail++; return; }
    let open = false;
    for (const e of j.events || []) {
      const c = e.competitions?.[0], H = c?.competitors?.find(x => x.homeAway === 'home'), A = c?.competitors?.find(x => x.homeAway === 'away');
      if (!H?.team?.id || !A?.team?.id || /^TBD/i.test(H.team.displayName || 'TBD') || /^TBD/i.test(A.team.displayName || 'TBD')) continue;
      const tm = x => ({ id: 'e' + (lg.groups ? 'w' : '') + x.team.id, name: x.team.displayName, abbr: x.team.abbreviation || x.team.shortDisplayName, logo: x.team.logo || null, color: x.team.color || null });
      const h = tm(H), a = tm(A); teams.set(h.id, h); teams.set(a.id, a);
      const st = c.status?.type || {}, id = 'e' + e.id;
      if (st.completed && st.name === 'STATUS_FINAL') {
        const ls = x => (x.linescores || []).map(q => +q.value), lh = ls(H), la = ls(A);
        const per = lg.groups ? (lh.length >= 4 ? 4 : lh.length) : 4; // NCAA kadınlar da dört çeyrek oynar
        const q = lh.length >= per && per === 4 ? [0, 1, 2, 3].map(i => [lh[i], la[i]]) : null;
        cache.games[id] = { id, date: e.date, home: { id: h.id, name: h.name, score: +H.score }, away: { id: a.id, name: a.name, score: +A.score }, q, ot: lh.length > 4, neutral: c.neutralSite || undefined };
      } else if (st.state === 'pre') {
        const o = c.odds?.[0];
        fixtures.set(id, { id, date: e.date, home: h.id, away: a.id, neutral: c.neutralSite || undefined, venue: c.venue?.fullName || null, odds: o ? { sp: num(o.spread), ou: num(o.overUnder), mlh: num(o.homeTeamOdds?.moneyLine), mla: num(o.awayTeamOdds?.moneyLine) } : null });
        open = true;
      } else if (st.state === 'in') open = true;
    }
    // iki günden eski ve bütün maçları bitmiş günler bir daha sorulmaz
    if (!open && +new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T00:00:00Z`) < Date.now() - 2 * 86400e3) cache.days[d] = 1;
  });
  if (fail === todo.length && todo.length) throw new Error('skor tablosu okunamadı');
  await saveBasket(lg, cache, teams, fixtures, BASKET_DAYS);
}

for (const lg of SKOR) {
  if (ONLY && lg.id !== ONLY) continue;
  try { await runSkor(lg); } catch (e) { console.error(`!! ${lg.id} başarısız:`, e.message); process.exitCode = 1; }
}
for (const lg of BASKET) {
  if (ONLY && lg.id !== ONLY) continue;
  try { await (lg.espn ? runBasketESPN(lg) : runBasketFS(lg)); } catch (e) { console.error(`!! ${lg.id} başarısız:`, e.message); process.exitCode = 1; }
}
