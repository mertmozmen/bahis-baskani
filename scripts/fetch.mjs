// Bahis Başkanı — veri çekme hattı
// ESPN açık akışından maç/istatistik/kadro/fikstür, Transfermarkt'tan sakat-cezalı listesi.
// Biten maçlar cache/<lig>.json içinde saklanır ve bir daha indirilmez.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAGUES, EURO, TR_NAMES, TM_TEAM_OVERRIDES, FIXTURE_DAYS, ESPN, UA } from './config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'cache');
const ONLY = process.argv.find(a => a.startsWith('--lig='))?.slice(6);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i === tries - 1) { console.warn('  ! alınamadı:', url, e.message); return null; }
      await sleep(800 * (i + 1));
    }
  }
}
async function getText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9', 'Accept': 'text/html' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i === tries - 1) { console.warn('  ! alınamadı:', url, e.message); return null; }
      await sleep(1500 * (i + 1));
    }
  }
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const minuteOf = clock => {
  if (!clock) return null;
  const m = /(\d+)'(?:\+(\d+))?/.exec(clock.displayValue || '');
  if (m) return parseInt(m[1], 10);
  return clock.value != null ? Math.max(1, Math.ceil(clock.value / 60)) : null;
};
export const trName = n => TR_NAMES[n] || n;

// ---- Maç özeti → sıkıştırılmış kayıt -------------------------------------
function compactEvent(sum, leagueId) {
  const comp = sum?.header?.competitions?.[0];
  if (!comp) return null;
  const st = comp.status?.type;
  if (!st?.completed) return null;
  const sides = {};
  for (const c of comp.competitors) {
    sides[c.homeAway] = {
      id: c.team.id, name: trName(c.team.displayName),
      score: num(c.score), ht: c.linescores?.[0] ? num(c.linescores[0].displayValue) : null,
    };
  }
  if (!sides.home || !sides.away || sides.home.score == null) return null;
  // takım istatistikleri
  const MAP = { foulsCommitted: 'fc', yellowCards: 'yc', redCards: 'rc', offsides: 'off', wonCorners: 'cor', saves: 'sav', possessionPct: 'pos', totalShots: 'sh', shotsOnTarget: 'sot', accuratePasses: 'pa', totalPasses: 'pt', blockedShots: 'blk', totalTackles: 'tkl' };
  for (const t of sum.boxscore?.teams || []) {
    const side = t.team.id === sides.home.id ? sides.home : sides.away;
    const s = {};
    for (const x of t.statistics || []) if (MAP[x.name]) s[MAP[x.name]] = num(x.displayValue);
    if (Object.keys(s).length) side.stats = s;
  }
  // oyuncular: [id, ad, mevki, ilk11, dk, gol, asist, şut, isabetli, faul, faul alınan, sarı, kırmızı, kurtarış, yenilen gol]
  for (const r of sum.rosters || []) {
    const side = r.team.id === sides.home.id ? sides.home : sides.away;
    side.formation = r.formation || null;
    side.players = [];
    for (const p of r.roster || []) {
      const s = Object.fromEntries((p.stats || []).map(x => [x.name, x.value]));
      const played = p.starter || p.subbedIn;
      if (!played) continue;
      const plays = p.plays || [];
      const subMin = plays.filter(x => x.substitution).map(x => minuteOf(x.clock)).filter(x => x != null);
      const redMin = plays.filter(x => x.redCard).map(x => minuteOf(x.clock)).filter(x => x != null)[0];
      let from = 0, to = 90;
      if (p.starter) { if (p.subbedOut && subMin.length) to = Math.min(90, subMin[subMin.length - 1]); }
      else { from = subMin.length ? Math.min(89, subMin[0]) : 75; if (p.subbedOut && subMin.length > 1) to = Math.min(90, subMin[subMin.length - 1]); }
      if (redMin != null) to = Math.min(to, redMin);
      const min = Math.max(1, to - from);
      side.players.push([
        p.athlete.id, p.athlete.displayName, p.position?.abbreviation || '', p.starter ? 1 : 0, min,
        s.totalGoals || 0, s.goalAssists || 0, s.totalShots || 0, s.shotsOnTarget || 0,
        s.foulsCommitted || 0, s.foulsSuffered || 0, s.yellowCards || 0, s.redCards || 0, s.saves || 0, s.goalsConceded || 0,
      ]);
    }
  }
  // goller ve kartlar
  const goals = [], cards = [];
  for (const k of sum.keyEvents || []) {
    const ty = (k.type?.text || '').toLowerCase();
    const m = minuteOf(k.clock), per = k.period?.number || (m > 45 ? 2 : 1);
    const who = k.participants?.[0]?.athlete;
    if (k.scoringPlay && !k.shootout) goals.push({ m, p: per, t: k.team?.id, pl: who?.displayName || '', pid: who?.id || '', pen: ty.includes('penalty') ? 1 : 0, og: ty.includes('own') ? 1 : 0 });
    else if (ty.includes('card')) cards.push({ m, p: per, t: k.team?.id, pl: who?.displayName || '', r: ty.includes('red') ? 1 : 0 });
  }
  // devre skoru yoksa gol dakikalarından türet
  if (sides.home.ht == null && goals.length === sides.home.score + sides.away.score) {
    sides.home.ht = goals.filter(g => g.p === 1 && g.t === sides.home.id).length;
    sides.away.ht = goals.filter(g => g.p === 1 && g.t === sides.away.id).length;
  }
  return {
    id: sum.header.id, lg: leagueId, date: comp.date,
    ref: sum.gameInfo?.officials?.[0]?.displayName || null,
    venue: sum.gameInfo?.venue?.fullName || null,
    home: sides.home, away: sides.away, goals, cards,
  };
}

const amToDec = v => (v == null || v === 0 ? null : +(v > 0 ? 1 + v / 100 : 1 + 100 / -v).toFixed(2));
function extractOdds(sum) {
  const o = (sum?.pickcenter || [])[0] || (sum?.odds || [])[0];
  if (!o) return null;
  const out = {
    src: o.provider?.name || null,
    h: amToDec(o.homeTeamOdds?.moneyLine), d: amToDec(o.drawOdds?.moneyLine), a: amToDec(o.awayTeamOdds?.moneyLine),
    line: o.overUnder ?? null, over: amToDec(o.overOdds), under: amToDec(o.underOdds),
    // açılış oranları (oran hareketi için)
    oh: amToDec(+o.moneyline?.home?.open?.odds || null), od: amToDec(+o.moneyline?.draw?.open?.odds || null), oa: amToDec(+o.moneyline?.away?.open?.odds || null),
  };
  return (out.h || out.over) ? out : null;
}

// ---- Transfermarkt sakat / cezalı ------------------------------------------
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
function parseTM(html, kind) {
  const rows = html.split(/<tr class="(?:odd|even)">/).slice(1);
  const out = [];
  for (const r of rows) {
    const name = /class="?hauptlink"?>\s*<a title="([^"]+)"/.exec(r)?.[1];
    const cm = /no-border-rechts"><a title="([^"]+)" href="\/([^/"]+)\//.exec(r);
    const club = cm?.[1], slug = cm?.[2] || '';
    if (!name || !club || /\bU(19|21|23)\b|\s(II|B)\s*$/.test(club)) continue;
    const pos = strip(/<\/tr>\s*<tr>\s*<td>([^<]*)<\/td>/.exec(r)?.[1] || '');
    const tds = [...r.matchAll(/<td class="(links[^"]*|zentriert|rechts)"[^>]*>([\s\S]*?)<\/td>/g)].map(m => [m[1], strip(m[2])]);
    let reason = tds.find(t => t[0].startsWith('links'))?.[1] || '';
    let until = tds.find(t => t[0] === 'zentriert')?.[1] || '';
    let k = kind;
    if (!reason) {
      // "Sınırdaki oyuncular" tablosu: sebep yok, yalnızca sarı kart sayısı var
      const yc = /<td class="zentriert hauptlink">(\d+)<\/td>/.exec(r)?.[1];
      if (!yc) continue;
      k = 'sınırda'; reason = `Sarı kart sınırında (${yc} sarı)`; until = '';
    }
    out.push({ name: name.replace(/&#039;/g, "'"), club: club.replace(/&amp;/g, '&').trim(), pos, reason, until, kind: k, slug });
  }
  return out;
}
async function fetchAbsences(lg) {
  if (!lg.tmSlug) return null;
  const base = `https://www.transfermarkt.com.tr/${lg.tmSlug}`;
  const all = [];
  for (const [seg, kind] of [['verletztespieler', 'sakat'], ['sperrenausfaelle', 'cezalı']]) {
    for (let page = 1; page <= 4; page++) {
      const html = await getText(`${base}/${seg}/${lg.tmKind || 'wettbewerb'}/${lg.tmCode}${page > 1 ? '/page/' + page : ''}`);
      if (!html) { if (page === 1) return null; break; }
      const rows = parseTM(html, kind);
      all.push(...rows);
      if (!new RegExp(`/page/${page + 1}["/]`).test(html)) break;
      await sleep(700);
    }
    await sleep(700);
  }
  return all;
}

export const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/đ/g, 'd').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['fc', 'cf', 'ac', 'afc', 'as', 'ss', 'ssc', 'us', 'uc', 'jk', 'sk', 'fk', 'sfk', 'bb', 'ud', 'cd', 'rcd', 'rc', 'ca', 'club', 'calcio', 'de', 'futbol', 'kulubu', 'spor', 'real', 'bc', '1907', '1909', 'hellas', 'and', 'hove', 'sc', 'sv', 'vfb', 'vfl', 'tsg', 'rb', 'ogc', 'losc', 'krc', 'kaa', 'rsc', 'nk', 'gnk', 'hnk', 'pfc', 'fcsb', 'if', 'bk', 'ff', 'il', 'aik', 'ifk', '04', '05', '1899', 'the', 'city']);
// Türkçe / Almanca şehir adları → ESPN'deki yazım
const ALIAS = { munih: 'munich', munchen: 'munich', mailand: 'milan', milano: 'milan', neapel: 'napoli', rom: 'roma', athen: 'athens', atina: 'athens', lissabon: 'lisbon', lizbon: 'lisbon', kopenhagen: 'copenhagen', kopenhag: 'copenhagen', prag: 'prague', wien: 'vienna', viyana: 'vienna', belgrad: 'belgrade', warschau: 'warsaw', varsova: 'warsaw', bukarest: 'bucharest', bukres: 'bucharest', nikosia: 'nicosia', lefkosa: 'nicosia', genua: 'genoa', saloniki: 'thessaloniki', selanik: 'thessaloniki', brussel: 'brussels', bruksel: 'brussels', sevilla: 'seville', glasgow: 'glasgow', kiew: 'kyiv', kiev: 'kyiv', moskau: 'moscow', zagreb: 'zagreb', marsilya: 'marseille', internazionale: 'inter', inter: 'inter', lissabonn: 'lisbon', sporting: 'sporting', pilsen: 'plzen', bern: 'bern', donezk: 'donetsk', istanbul: '' };
const teamTokens = s => norm(s).split(' ').map(t => ALIAS[t] ?? t).filter(t => t && !STOP.has(t));
function matchTeam(tmClub, teams, slug = '') {
  const key = norm(tmClub);
  if (TM_TEAM_OVERRIDES[key]) return teams.find(t => t.espnName === TM_TEAM_OVERRIDES[key])?.id || null;
  let best = null, bestScore = 0;
  for (const src of [tmClub, slug.replace(/-/g, ' ')]) {
    const a = teamTokens(src); if (!a.length) continue;
    for (const t of teams) for (const cand of [t.name, t.espnName, t.short, t.loc]) {
      const b = teamTokens(cand || ''); if (!b.length) continue;
      let hit = 0;
      for (const x of a) { if (b.includes(x)) hit += 1; else if (x.length > 4 && b.some(y => y.length > 4 && (y.startsWith(x) || x.startsWith(y)))) hit += 0.8; }
      const score = hit / Math.max(a.length, b.length) + 0.01 * hit;
      if (score > bestScore) { bestScore = score; best = t.id; }
    }
  }
  return bestScore >= 0.5 ? best : null;
}
function matchPlayer(name, roster) {
  const n = norm(name); const toks = n.split(' ');
  let hit = roster.find(p => norm(p.name) === n);
  if (hit) return hit.id;
  const last = toks[toks.length - 1], first = toks[0];
  const cands = roster.filter(p => { const q = norm(p.name).split(' '); return q[q.length - 1] === last; });
  if (cands.length === 1) return cands[0].id;
  hit = cands.find(p => norm(p.name)[0] === first[0]);
  if (hit) return hit.id;
  hit = roster.find(p => { const q = norm(p.name).split(' '); return toks.every(t => q.includes(t)) || q.every(t => toks.includes(t)); });
  return hit ? hit.id : null;
}

// ---- Lig başına akış -----------------------------------------------------
async function runLeague(lg, known = new Set()) {
  console.log(`\n== ${lg.name} (${lg.id})`);
  const cacheFile = path.join(CACHE, `${lg.id}.json`);
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf8')) : { events: {} };
  cache.events ||= {}; if (lg.euro) cache.dom ||= {}; else { cache.old ||= {}; cache.oldSeasons ||= {}; }

  const tj = await getJSON(`${ESPN}/${lg.id}/teams`);
  const teams = (tj?.sports?.[0]?.leagues?.[0]?.teams || []).map(x => ({
    id: x.team.id, espnName: x.team.displayName, name: trName(x.team.displayName),
    short: x.team.shortDisplayName || x.team.displayName, abbr: x.team.abbreviation, loc: x.team.location || null,
    logo: x.team.logos?.[0]?.href || null, color: x.team.color || null,
  }));
  if (!teams.length) throw new Error('takım listesi boş');

  // takvimler: bu sezon, geçen sezon, fikstür
  let seasonYear = null;
  const finished = new Map(), fixtures = new Map(), domFinished = new Map();
  const now = Date.now();
  await pool(teams, 5, async t => {
    const cur = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}/schedule`);
    seasonYear ||= cur?.season?.year;
    const prev = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}/schedule?season=${(cur?.season?.year || new Date().getFullYear()) - 1}`);
    const fix = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}/schedule?fixture=true`);
    for (const src of [cur, prev]) for (const e of src?.events || []) {
      const c = e.competitions?.[0]; if (!c?.status?.type?.completed) continue;
      finished.set(e.id, e.date);
    }
    for (const e of fix?.events || []) {
      const c = e.competitions?.[0]; const ty = c?.status?.type;
      if (!c || ty?.completed || ty?.name !== 'STATUS_SCHEDULED') continue;
      if (new Date(e.date).getTime() < now - 3 * 3600e3) continue;
      const sides = Object.fromEntries(c.competitors.map(x => [x.homeAway, x.team.id]));
      fixtures.set(e.id, { id: e.id, date: e.date, home: sides.home, away: sides.away, venue: c.venue?.fullName || null });
    }
    if (!lg.euro && cur?.season?.year) for (const yr of [2, 3, 4].map(k => cur.season.year - k)) { // aralarındaki eski maçlar için: yalnızca skor
      if ((cache.oldSeasons?.[t.id] || []).includes(yr)) continue;
      const old = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}/schedule?season=${yr}`);
      if (!old) continue;
      for (const e of old.events || []) {
        const c = e.competitions?.[0]; if (!c?.status?.type?.completed) continue;
        const sd = Object.fromEntries(c.competitors.map(x => [x.homeAway, x]));
        const sc = x => +(x?.score?.value ?? x?.score?.displayValue ?? x?.score);
        if (!sd.home || !sd.away || Number.isNaN(sc(sd.home)) || Number.isNaN(sc(sd.away))) continue;
        cache.old[e.id] = { id: e.id, date: e.date, lg: lg.id, home: { id: sd.home.team.id, name: trName(sd.home.team.displayName), score: sc(sd.home) }, away: { id: sd.away.team.id, name: trName(sd.away.team.displayName), score: sc(sd.away) } };
      }
      (cache.oldSeasons[t.id] ||= []).push(yr);
    }
    if (lg.euro) { // takımın kendi ligi ve bu sezonki lig maçları
      const info = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}`);
      t.dom = info?.team?.leagueAbbrev || null;
      if (t.dom && /^[a-z]{3}\.1$/.test(t.dom)) {
        const ds = await getJSON(`${ESPN}/${t.dom}/teams/${t.id}/schedule`);
        for (const e of ds?.events || []) if (e.competitions?.[0]?.status?.type?.completed) domFinished.set(e.id, t.dom);
      }
    }
  });
  console.log(`  takım ${teams.length}, biten maç ${finished.size}, fikstür ${fixtures.size}, sezon ${seasonYear}`);

  // eksik maç özetleri
  const missing = [...finished.keys()].filter(id => !cache.events[id]);
  console.log(`  indirilecek maç: ${missing.length}`);
  let done = 0, bad = 0;
  await pool(missing, 6, async id => {
    const sum = await getJSON(`${ESPN}/${lg.id}/summary?event=${id}`);
    const ev = sum && compactEvent(sum, lg.id);
    if (ev) cache.events[id] = ev; else bad++;
    if (++done % 100 === 0) console.log(`   … ${done}/${missing.length}`);
  });
  if (bad) console.log(`  özetlenemeyen maç: ${bad}`);
  if (lg.euro) {
    for (const id of Object.keys(cache.dom)) if (known.has(id)) delete cache.dom[id];
    const dm = [...domFinished.keys()].filter(id => !cache.dom[id] && !known.has(id));
    console.log(`  indirilecek iç lig maçı: ${dm.length}`); done = 0;
    await pool(dm, 6, async id => {
      const slug = domFinished.get(id);
      const sum = await getJSON(`${ESPN}/${slug}/summary?event=${id}`);
      const ev = sum && compactEvent(sum, slug);
      if (ev) cache.dom[id] = ev;
      if (++done % 200 === 0) console.log(`   … ${done}/${dm.length}`);
    });
    for (const id of Object.keys(cache.dom)) known.add(id);
  }

  // kadrolar
  const rosters = {};
  await pool(teams, 5, async t => {
    const r = await getJSON(`${ESPN}/${lg.id}/teams/${t.id}/roster`);
    rosters[t.id] = (r?.athletes || []).map(p => ({
      id: p.id, name: p.displayName, pos: p.position?.abbreviation || '', posName: p.position?.displayName || '',
      age: p.age ?? null, no: p.jersey || null, nat: p.citizenship || null,
    }));
  });

  // yaklaşan maçlar: önümüzdeki FIXTURE_DAYS gün; boşsa en yakın tur
  let up = [...fixtures.values()].sort((a, b) => a.date.localeCompare(b.date));
  const horizon = now + FIXTURE_DAYS * 86400e3;
  let sel = up.filter(f => new Date(f.date).getTime() <= horizon);
  if (!sel.length && up.length) { const first = new Date(up[0].date).getTime(); sel = up.filter(f => new Date(f.date).getTime() <= first + 4 * 86400e3); }
  await pool(sel, 5, async f => {
    const sum = await getJSON(`${ESPN}/${lg.id}/summary?event=${f.id}`);
    f.odds = extractOdds(sum);
    f.ref = sum?.gameInfo?.officials?.[0]?.displayName || null;
    f.venue ||= sum?.gameInfo?.venue?.fullName || null;
  });
  // her takımın bir sonraki maçı (takım sayfası için)
  const nextOf = {};
  for (const f of up) for (const tid of [f.home, f.away]) nextOf[tid] ||= f.id;

  // puan durumu
  const sj = await getJSON(`https://site.api.espn.com/apis/v2/sports/soccer/${lg.id}/standings`);
  const standings = (sj?.children?.[0]?.standings?.entries || []).map(e => {
    const s = Object.fromEntries(e.stats.map(x => [x.name, x.value]));
    return { id: e.team.id, rank: s.rank, p: s.gamesPlayed, w: s.wins, d: s.ties, l: s.losses, gf: s.pointsFor, ga: s.pointsAgainst, pts: s.points };
  }).sort((a, b) => a.rank - b.rank);

  // sakat / cezalı
  let absences = cache.absences || [], absAt = cache.absencesAt || null;
  const raw = await fetchAbsences(lg);
  if (raw && raw.length) {
    const unmatchedClubs = new Set();
    absences = raw.map(a => {
      const teamId = matchTeam(a.club, teams, a.slug);
      if (!teamId) unmatchedClubs.add(a.club);
      const pid = teamId ? matchPlayer(a.name, rosters[teamId] || []) : null;
      return { ...a, teamId, pid };
    }).filter(a => a.teamId);
    absAt = new Date().toISOString();
    const noPid = absences.filter(a => !a.pid).length;
    console.log(`  sakat/cezalı: ${absences.length} (oyuncu eşleşmeyen ${noPid})` + (unmatchedClubs.size ? ` — eşleşmeyen kulüp: ${[...unmatchedClubs].join(', ')}` : ''));
  } else console.log('  ! sakat/cezalı listesi alınamadı, eldeki korunuyor');

  cache.league = lg.id; cache.season = seasonYear; cache.fetchedAt = new Date().toISOString();
  cache.teams = teams; cache.rosters = rosters; cache.fixtures = sel; cache.allFixtures = up.slice(0, 80);
  cache.nextOf = nextOf; cache.standings = standings; cache.absences = absences; cache.absencesAt = absAt;
  await mkdir(CACHE, { recursive: true });
  await writeFile(cacheFile, JSON.stringify(cache));
  console.log(`  kayıt: ${Object.keys(cache.events).length} maç, ${sel.length} yaklaşan maç`);
}

// ---- Para akışı: Betfair borsasında eşleşen bahis hacmi (arbworld.net üzerinden) -------------
async function fetchMoney() {
  const file = path.join(CACHE, 'para.json');
  const old = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { rows: [] };
  const rows = [];
  for (const [k, page] of [['ms', '1x2'], ['au25', 'over-under-2-5']]) {
    const html = await getText(`https://arbworld.net/moneyway/football/${page}`, 2);
    const m = html && /<script type="application\/json" id="table-snapshot">([\s\S]*?)<\/script>/.exec(html);
    if (!m) { console.log(`  ! para akışı (${page}) alınamadı`); continue; }
    let data; try { data = JSON.parse(m[1]).data || []; } catch { continue; }
    for (const x of data) rows.push({ k, date: x.date.replace(' ', 'T') + 'Z', lig: x.leage, home: x.home, away: x.away, o: [x.coef_1, x.coef_x, x.coef_2], n: [x.coef_1_new, x.coef_x_new, x.coef_2_new], v: [x.volume_1, x.volume_x, x.volume_2].map(v => Math.round(v || 0)), at: x.last_update.replace(' ', 'T') + 'Z' });
  }
  if (!rows.length) { console.log('  ! para akışı alınamadı, eldeki korunuyor'); return; }
  // bu turda görünmeyen ama henüz oynanmamış maçların son bilinen değerleri korunur
  const key = r => r.k + '|' + r.date + '|' + r.home + '|' + r.away, seen = new Set(rows.map(key));
  for (const r of old.rows || []) if (!seen.has(key(r)) && +new Date(r.date) > Date.now() - 4 * 3600e3) rows.push(r);
  await writeFile(file, JSON.stringify({ at: new Date().toISOString(), rows }));
  console.log(`\n== Para akışı: ${rows.length} satır`);
}

const known = new Set();
for (const lg of LEAGUES) {
  if (ONLY && lg.id !== ONLY) continue;
  try { await runLeague(lg); } catch (e) { console.error(`!! ${lg.id} başarısız:`, e.message); process.exitCode = 1; }
}
// Avrupa kupaları: dört ligin önbelleğindeki maçlar yeniden indirilmez
for (const lg of LEAGUES) { const f = path.join(CACHE, `${lg.id}.json`); if (existsSync(f)) for (const id of Object.keys(JSON.parse(await readFile(f, 'utf8')).events || {})) known.add(id); }
for (const lg of EURO) {
  if (ONLY && lg.id !== ONLY) continue;
  try { await runLeague(lg, known); } catch (e) { console.error(`!! ${lg.id} başarısız:`, e.message); process.exitCode = 1; }
}
if (!ONLY || ONLY === 'para') await fetchMoney();
