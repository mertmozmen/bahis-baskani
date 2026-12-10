// Bahis Başkanı — derleme: önbellekten tahminleri ve site verisini üretir (site/data/*)
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAGUES, EURO, SKOR, LAST_N } from './config.mjs';
import { buildBasket } from './build-basket.mjs';
import { PARAMS, fitLeague, predictGoals, buildStates, allProbs, jointProb, rate, countOver, poisAtLeast, sel, labelOf, COR_LINES, CARD_LINES } from '../site/js/model.js';
import { backtestLeague, score, loadLeague } from './backtest.mjs';
import { oneriler } from '../site/js/canli.js';
import { teamIndex, h2hIndex, features, learn, adjust, reasons, FKEYS } from './surpriz.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'data');
const NOW = Date.now();
const r3 = x => x == null ? null : Math.round(x * 1000) / 1000;
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const share = (a, f) => a.length ? a.filter(f).length / a.length : null;
const L = x => String(x).replace('.', ',');
const PMAXF = 0.74; // bu olasılığın üstü: adil oran 1,35'in altı

const MONTHS = { oca: 0, 'şub': 1, sub: 1, mar: 2, nis: 3, may: 4, haz: 5, tem: 6, 'ağu': 7, agu: 7, eyl: 8, eki: 9, kas: 10, ara: 11 };
function parseTrDate(s) {
  const m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]{3})\w*\s+(\d{4})/.exec(s || ''); if (!m) return null;
  const mo = MONTHS[m[2].toLocaleLowerCase('tr')]; if (mo == null) return null;
  return Date.UTC(+m[3], mo, +m[1], 23, 59);
}
const posGroup = (rosterPos, matchPos) => {
  if (['G', 'D', 'M', 'F'].includes(rosterPos)) return rosterPos;
  const p = (matchPos || '').toUpperCase();
  if (!p || p === 'SUB') return null;
  if (p === 'G' || p === 'GK') return 'G';
  if (/^(CD|LB|RB|D|CB|SW)/.test(p)) return 'D';
  if (/M/.test(p)) return 'M';
  return 'F';
};
const POS_TR = { G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' };

// ---- Takım görünümü -----------------------------------------------------
function teamRows(events, tid) {
  return events.filter(e => e.home.id === tid || e.away.id === tid).sort((a, b) => b.date.localeCompare(a.date)).slice(0, LAST_N).map(e => {
    const home = e.home.id === tid, me = home ? e.home : e.away, op = home ? e.away : e.home;
    const s = me.stats || {}, o = op.stats || {};
    return {
      id: e.id, c: e.lg, d: e.date, ha: home ? 'E' : 'D', opp: op.id, on: op.name, gf: me.score, ga: op.score, hf: me.ht, hg: op.ht,
      r: me.score > op.score ? 'G' : me.score === op.score ? 'B' : 'M',
      sh: s.sh ?? null, sot: s.sot ?? null, cor: s.cor ?? null, yc: s.yc ?? null, rc: s.rc ?? null, fc: s.fc ?? null, pos: s.pos ?? null, off: s.off ?? null,
      osh: o.sh ?? null, osot: o.sot ?? null, ocor: o.cor ?? null, oyc: o.yc ?? null, orc: o.rc ?? null, ref: e.ref || null,
      sc: e.goals.filter(g => g.t === tid && !g.og).map(g => g.pl.split(' ').slice(-1)[0] + ' ' + g.m + "'").join(', '),
    };
  });
}
function teamAgg(rows) {
  const n = rows.length; if (!n) return { n: 0 };
  const v = k => rows.map(r => r[k]).filter(x => x != null);
  return {
    n, w: rows.filter(r => r.r === 'G').length, d: rows.filter(r => r.r === 'B').length, l: rows.filter(r => r.r === 'M').length,
    form: rows.slice(0, 5).map(r => r.r).join(''),
    gf: r2(avg(v('gf'))), ga: r2(avg(v('ga'))),
    o15: r2(share(rows, r => r.gf + r.ga > 1.5)), o25: r2(share(rows, r => r.gf + r.ga > 2.5)), o35: r2(share(rows, r => r.gf + r.ga > 3.5)),
    btts: r2(share(rows, r => r.gf > 0 && r.ga > 0)), cs: r2(share(rows, r => r.ga === 0)), fts: r2(share(rows, r => r.gf === 0)),
    hf: r2(avg(v('hf'))), hg: r2(avg(v('hg'))), h05: r2(share(rows.filter(r => r.hf != null), r => r.hf + r.hg > 0.5)), h15: r2(share(rows.filter(r => r.hf != null), r => r.hf + r.hg > 1.5)),
    s2f: r2(avg(rows.filter(r => r.hf != null).map(r => r.gf - r.hf))), s2g: r2(avg(rows.filter(r => r.hf != null).map(r => r.ga - r.hg))),
    hw: r2(share(rows.filter(r => r.hf != null), r => r.hf > r.hg)), hd: r2(share(rows.filter(r => r.hf != null), r => r.hf === r.hg)),
    sh: r2(avg(v('sh'))), sot: r2(avg(v('sot'))), osh: r2(avg(v('osh'))), osot: r2(avg(v('osot'))),
    cor: r2(avg(v('cor'))), ocor: r2(avg(v('ocor'))), yc: r2(avg(v('yc'))), oyc: r2(avg(v('oyc'))), fc: r2(avg(v('fc'))), pos: r2(avg(v('pos'))),
    cards: r2(avg(rows.filter(r => r.yc != null).map(r => r.yc + (r.rc || 0)))),
  };
}
function teamPlayers(events, tid, roster) {
  const ms = events.filter(e => e.home.id === tid || e.away.id === tid).sort((a, b) => b.date.localeCompare(a.date)).slice(0, LAST_N);
  const rmap = new Map(roster.map(p => [p.id, p]));
  const agg = new Map();
  ms.forEach((e, idx) => {
    const me = e.home.id === tid ? e.home : e.away;
    for (const p of me.players || []) {
      const [id, name, mpos, st, min, g, a, sh, sot, fc, fs, yc, rc, sv] = p;
      let o = agg.get(id);
      if (!o) { o = { id, name, mpos: null, apps: 0, st: 0, min: 0, g: 0, a: 0, sh: 0, sot: 0, fc: 0, fs: 0, yc: 0, rc: 0, sv: 0, log: new Array(ms.length).fill(0), stl: new Array(ms.length).fill(0) }; agg.set(id, o); }
      if (!o.mpos && mpos && mpos !== 'SUB') o.mpos = mpos;
      o.apps++; o.st += st; o.min += min; o.g += g; o.a += a; o.sh += sh; o.sot += sot; o.fc += fc; o.fs += fs; o.yc += yc; o.rc += rc; o.sv += sv;
      o.log[idx] = min; o.stl[idx] = st;
    }
  });
  const out = [];
  for (const o of agg.values()) {
    const r = rmap.get(o.id); if (!r) continue; // artık kadroda değil
    out.push({ ...o, name: r.name || o.name, pos: posGroup(r.pos, o.mpos) || 'M', no: r.no, age: r.age, nMatches: ms.length });
  }
  return out.sort((a, b) => b.min - a.min);
}

// ---- Lig ---------------------------------------------------------------------
const history = existsSync(path.join(ROOT, 'cache', 'history.json')) ? JSON.parse(await readFile(path.join(ROOT, 'cache', 'history.json'), 'utf8')) : {};
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'takim'), { recursive: true });
await mkdir(path.join(OUT, 'lig'), { recursive: true });

const allFixtures = [], karne = { leagues: {}, at: new Date(NOW).toISOString() }, allRows = [];
const meta = { updatedAt: new Date(NOW).toISOString(), params: PARAMS, leagues: [], counts: { matches: 0, teams: 0, players: 0, absences: 0 } };
const finishedById = new Map();

const leagueOf = new Map(), globalEv = new Map(), oldEv = new Map();
const nrm = s => (s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const NOTLAR = existsSync(path.join(ROOT, 'veri', 'notlar.json')) ? JSON.parse(await readFile(path.join(ROOT, 'veri', 'notlar.json'), 'utf8')) : {};
const gecerli = n => n && n.not && (!n.bitis || +new Date(n.bitis + 'T23:59:59Z') > NOW);
const oyuncuNot = new Map((NOTLAR.oyuncu || []).filter(gecerli).map(n => [nrm(n.ad), n]));
const takimNot = (NOTLAR.takim || []).filter(gecerli);
const sched = new Map(), stand = new Map(); // takım → maç zamanları (oynanmış + fikstür), kupa/lig → puan durumu
const schedAdd = (id, t) => { let x = sched.get(id); if (!x) sched.set(id, x = new Set()); x.add(t); };
async function runComp(lg, c, o) {
  const events = o.events, evTeam = o.evTeam || o.events, lite = !!lg.lite;
  const macSoz = lg.euro ? 'maç' : 'lig maçı';
  const T = new Map(c.teams.map(t => [t.id, t]));
  const fit = o.fit || fitLeague(events, NOW);
  console.log(`${lg.name}: ${events.length} maç, ev ort. ${fit.goals.H.toFixed(2)} dep ort. ${fit.goals.A.toFixed(2)}, İY payı ${(fit.s * 100).toFixed(0)}%`);

  // geriye dönük test
  const bt = o.bt || backtestLeague(events, PARAMS);
  allRows.push(...bt);
  const sc = score(bt, sel);
  // model bu ligde taban tahmini (her maça lig ortalaması) geçemiyorsa seçimleri kuponlara alınmaz
  const weak = sc.n < 40 || sc.ll >= sc.llBase;
  karne.leagues[lg.id] = { name: lg.name, n: sc.n, acc: r3(sc.acc), ll: r3(sc.ll), llBase: r3(sc.llBase), brier: r3(sc.brier), lite: lite || undefined, ok: !weak };
  // market taban oranları (bu ligde modelin ortalama olasılığı)
  const base = {};
  const btB = o.btBase || bt;
  if (btB.length) for (const k of Object.keys(btB[0].pr)) base[k] = btB.reduce((s, r) => s + r.pr[k], 0) / btB.length;

  // mevkiye göre lig ortalamaları (90 dk başına)
  const posOf = new Map();
  for (const tid in c.rosters) for (const p of c.rosters[tid]) posOf.set(p.id, p.pos);
  const pri = { G: {}, D: {}, M: {}, F: {} }; for (const g in pri) pri[g] = { min: 0, g: 0, a: 0, sh: 0, sot: 0, yc: 0 };
  for (const e of events) if (NOW - e.t < 400 * 86400e3) for (const side of [e.home, e.away]) for (const p of side.players || []) {
    const g = posGroup(posOf.get(p[0]), p[2]); if (!g) continue;
    const o = pri[g]; o.min += p[4]; o.g += p[5]; o.a += p[6]; o.sh += p[7]; o.sot += p[8]; o.yc += p[11];
  }
  const prior90 = (g, k) => pri[g].min ? pri[g][k] / pri[g].min * 90 : 0;

  // takım dosyaları
  const teamData = new Map();
  for (const t of c.teams) {
    const rows = teamRows(evTeam, t.id);
    const agg = teamAgg(rows);
    const aggH = teamAgg(rows.filter(r => r.ha === 'E')), aggA = teamAgg(rows.filter(r => r.ha === 'D'));
    const players = teamPlayers(evTeam, t.id, c.rosters[t.id] || []);
    const abs = (c.absences || []).filter(a => a.teamId === t.id);
    const st = c.standings.find(s => s.id === t.id) || null;
    teamData.set(t.id, { rows, agg, aggH, aggA, players, abs, st });
  }
  meta.counts.matches += o.count ?? events.length; meta.counts.teams += c.teams.filter(t => !lg.euro || !leagueOf.has(t.id)).length; meta.counts.absences += (c.absences || []).filter(a => a.kind !== 'sınırda' && !(lg.euro && leagueOf.has(a.teamId))).length;

  for (const f of c.allFixtures || []) { const t = +new Date(f.date); schedAdd(f.home, t); schedAdd(f.away, t); }
  stand.set(lg.id, c.standings);
  // ---- fikstür tahminleri -----------------------------------------------
  const fixturesOut = [];
  for (const f of (c.fixtures || []).sort((a, b) => a.date.localeCompare(b.date))) {
    const ft = +new Date(f.date); if (ft < NOW - 2 * 3600e3) continue;
    const H = T.get(f.home), A = T.get(f.away); if (!H || !A) continue;
    const g0 = predictGoals(fit, f.home, f.away);
    const cor = rate(fit.cor, f.home, f.away), card = rate(fit.cards, f.home, f.away), sh = rate(fit.sh, f.home, f.away), sot = rate(fit.sot, f.home, f.away);

    // eksikler ve etkisi
    const sideInfo = {};
    for (const [key, tid] of [['h', f.home], ['a', f.away]]) {
      const td = teamData.get(tid); const pm = new Map(td.players.map(p => [p.id, p]));
      const teamGA = td.players.reduce((s, p) => s + p.g + p.a, 0) || 1;
      let attLoss = 0, defLoss = 0; const out = new Set(); const list = [];
      for (const a of td.abs) {
        const until = parseTrDate(a.until);
        const absent = a.kind !== 'sınırda' && !(until && until < ft - 12 * 3600e3);
        const p = a.pid ? pm.get(a.pid) : null;
        let imp = 0, note = '';
        if (p) {
          const rec = p.log.slice(0, 6).reduce((s, x) => s + x, 0) / (Math.min(6, p.nMatches) * 90 || 1); // son 6 maçta oynadığı süre payı
          const sh2 = (p.g + p.a) / teamGA;
          if (absent) { attLoss += sh2 * rec; if (p.pos === 'D' || p.pos === 'G') defLoss += rec; out.add(p.id); }
          imp = sh2 * rec + (p.pos === 'D' || p.pos === 'G' ? rec * 0.15 : 0);
          note = `${p.apps} maç, ${p.g} gol, ${p.a} asist`;
        }
        list.push({ n: a.name, pos: a.pos, why: a.reason, until: a.until || null, k: absent ? a.kind : (a.kind === 'sınırda' ? 'sınırda' : 'dönüyor'), imp: r3(imp), note });
      }
      list.sort((x, y) => (x.k === 'sınırda') - (y.k === 'sınırda') || y.imp - x.imp);
      sideInfo[key] = { out, list, attF: Math.max(0.75, 1 - 0.6 * attLoss), defF: Math.min(1.15, 1 + 0.04 * defLoss) };
    }
    const lh = g0.lh * sideInfo.h.attF * sideInfo.a.defF, la = g0.la * sideInfo.a.attF * sideInfo.h.defF;
    const m = { lh: r3(lh), la: r3(la), s: r3(g0.s), rho: PARAMS.rho };
    const st = buildStates(m), pr = allProbs(st);

    // oyuncular
    const pl = {};
    for (const [key, tid, lam, shPred, cardPred] of [['h', f.home, lh, sh.h, card.h], ['a', f.away, la, sh.a, card.a]]) {
      const td = teamData.get(tid); const out = sideInfo[key].out;
      const teamGF = Math.max(0.5, td.agg.gf || 1), teamSh = Math.max(4, td.agg.sh || 11), teamCards = Math.max(0.8, td.agg.cards || 2);
      const PM = 450; const list = [];
      for (const p of td.players) {
        if (out.has(p.id) || p.apps < 3) continue;
        const recent = p.log.slice(0, 8).filter(x => x > 0); if (!recent.length || p.log.slice(0, 6).every(x => x === 0)) continue;
        const expMin = avg(recent); const ps = p.stl.slice(0, 6).reduce((s, x) => s + x, 0) / Math.min(6, p.nMatches);
        const per = k => (p[k] + prior90(p.pos, k) * PM / 90) / ((p.min + PM) / 90);
        const f90 = expMin / 90;
        const lg_ = per('g') * f90 * (lam / teamGF), la_ = per('a') * f90 * (lam / teamGF);
        const sf = shPred / teamSh;
        const nt = oyuncuNot.get(nrm(p.name)); const ntOk = nt && (!nt.takim || nrm(nt.takim) === nrm(T.get(tid).name));
        list.push({ id: p.id, n: p.name, pos: p.pos, nt: ntOk ? nt.not : undefined, min: Math.round(expMin), ps: r2(ps), q: Math.min(0.55, lg_ / lam), la: r3(la_), sh: r3(per('sh') * f90 * sf), sot: r3(per('sot') * f90 * sf), yc: r3(Math.min(0.9, per('yc') * f90 * (cardPred / teamCards))), g: p.g, a: p.a, apps: p.apps });
      }
      const sq = list.reduce((s, x) => s + x.q, 0); if (sq > 0.92) for (const x of list) x.q *= 0.92 / sq;
      for (const x of list) x.q = r3(x.q);
      pl[key] = list.sort((x, y) => y.ps * 90 + y.min - (x.ps * 90 + x.min)).slice(0, 14).sort((x, y) => y.q - x.q);
    }

    // sayım marketleri
    let refF = 1;
    if (f.ref) { // hakem kart eğilimi
      const rm = events.filter(e => e.ref === f.ref && e.home.stats); if (rm.length >= 4) {
        const act = avg(rm.map(e => (e.home.stats.yc || 0) + (e.home.stats.rc || 0) + (e.away.stats.yc || 0) + (e.away.stats.rc || 0)));
        const lgAvg = fit.cards.H + fit.cards.A; refF = (act * rm.length + lgAvg * 8) / (lgAvg * (rm.length + 8));
      }
    }
    const cnt = lite ? null : { cor: { h: r2(cor.h), a: r2(cor.a), phi: r2(fit.phiCor) }, card: { h: r2(card.h * refF), a: r2(card.a * refF), phi: r2(fit.phiCard), refF: r2(refF) }, sh: { h: r2(sh.h), a: r2(sh.a) }, sot: { h: r2(sot.h), a: r2(sot.a) } };

    // ---- aday seçimler -------------------------------------------------------
    const cand = [];
    const SKEYS = ['ms1', 'msx', 'ms2', 'cs1x', 'cs12', 'csx2', 'hnd1', 'hnd2', 'ust15', 'ust25', 'ust35', 'alt15', 'alt25', 'alt35', 'alt45', 'kgvar', 'kgyok', 'evust5', 'evust15', 'evust25', 'depust5', 'depust15', 'evalt15', 'depalt15', 'iy1', 'iyx', 'iy2', 'iyust5', 'iyust15', 'iyalt15', 'iyalt5', '2yust5', '2yust15', '2yalt15', '2y1', '2y2', 'cg2', 'cg1', 'hyt', 'iykgyok', 'iyms11', 'iyms22', 'iymsx1', 'iymsx2'];
    for (const k of SKEYS) cand.push({ t: 's', k, g: sel(k).g, label: labelOf(k), p: pr[k], lift: pr[k] - (base[k] ?? pr[k]) });
    const corMean = cor.h + cor.a, cardMean = (card.h + card.a) * refF;
    if (!lite) for (const l of COR_LINES) { const p = countOver(corMean, fit.phiCor, l), b0 = countOver(fit.cor.H + fit.cor.A, fit.phiCor, l); cand.push({ t: 'c', st: 'cor', dir: 'u', line: l, g: 'kor', label: `Korner ${L(l)} Üst`, p, lift: p - b0 }, { t: 'c', st: 'cor', dir: 'a', line: l, g: 'kor', label: `Korner ${L(l)} Alt`, p: 1 - p, lift: b0 - p }); }
    if (!lite) for (const l of CARD_LINES) { const p = countOver(cardMean, fit.phiCard, l), b0 = countOver(fit.cards.H + fit.cards.A, fit.phiCard, l); cand.push({ t: 'c', st: 'card', dir: 'u', line: l, g: 'kart', label: `Kart ${L(l)} Üst`, p, lift: p - b0 }, { t: 'c', st: 'card', dir: 'a', line: l, g: 'kart', label: `Kart ${L(l)} Alt`, p: 1 - p, lift: b0 - p }); }
    for (const [key, lam] of [['h', lh], ['a', la]]) for (const x of pl[key]) {
      if (x.ps < 0.5) continue;
      const on = x.nt ? 0.1 : 0; // notu olan oyuncu sıralamada öne alınır (olasılığı değişmez)
      cand.push({ t: 'p', kind: 'gol', side: key, pid: x.id, q: x.q, g: 'oyuncu', label: `${x.n} gol atar`, p: 1 - Math.exp(-lam * x.q), lift: 0.05, on });
      cand.push({ t: 'p', kind: 'ga', side: key, pid: x.id, g: 'oyuncu', label: `${x.n} gol veya asist`, p: 1 - Math.exp(-(lam * x.q + x.la)), lift: 0.03, on });
      cand.push({ t: 'p', kind: 'sut2', side: key, pid: x.id, g: 'oyuncu-şut', label: `${x.n} 1,5 üst şut`, p: poisAtLeast(x.sh, 2), lift: 0, on });
      cand.push({ t: 'p', kind: 'isb1', side: key, pid: x.id, g: 'oyuncu-şut', label: `${x.n} isabetli şut 0,5 üst`, p: poisAtLeast(x.sot, 1), lift: 0, on });
    }
    // piyasa oranı ile karşılaştırma
    const od = f.odds || null;
    if (od) for (const cnd of cand) {
      if (cnd.t !== 's') continue;
      const mo = cnd.k === 'ms1' ? od.h : cnd.k === 'msx' ? od.d : cnd.k === 'ms2' ? od.a : (od.line != null && cnd.k === `ust${od.line * 10}`) ? od.over : (od.line != null && cnd.k === `alt${od.line * 10}`) ? od.under : null;
      if (mo) { cnd.mo = mo; cnd.val = r3(cnd.p * mo - 1); }
    }
    // seçim: 2 güvenli + 3 öne çıkan (bu maça özgü sapma) + 1 riskli (yüksek oran) + 1 oyuncu.
    // Adil oranı 1,35'in altında kalan (olasılığı %74'ü aşan) seçim önerilmez: getirisi riske değmez.
    const PMAX = 0.74;
    const top = [], seen = new Set();
    const take = (x, tag) => { top.push({ ...x, tag }); seen.add(x.g); };
    const nonP = cand.filter(x => x.t !== 'p');
    for (const x of nonP.filter(x => x.p >= 0.6 && x.p <= PMAX && x.lift >= 0.02).sort((a, b) => (b.p + 0.6 * b.lift) - (a.p + 0.6 * a.lift))) { if (seen.has(x.g)) continue; take(x, 'güvenli'); if (top.length >= 2) break; }
    for (const x of nonP.filter(x => x.p >= 0.45 && x.p <= 0.66).sort((a, b) => b.lift - a.lift)) { if (seen.has(x.g)) continue; take(x, 'öne çıkan'); if (top.length >= 5) break; }
    if (top.length < 3) for (const x of nonP.filter(x => x.p >= 0.55 && x.p <= PMAX).sort((a, b) => b.p - a.p)) { if (seen.has(x.g)) continue; take(x, 'güvenli'); if (top.length >= 4) break; }
    const risky = nonP.filter(x => x.t === 's' && x.p >= 0.22 && x.p <= 0.42 && x.lift >= 0.03 && !['msx', 'iyx'].includes(x.k)).sort((a, b) => b.lift - a.lift).find(x => !seen.has(x.g));
    if (risky) take(risky, 'riskli');
    const bestP = cand.filter(x => x.t === 'p' && x.p >= 0.45 && x.p <= PMAX).sort((a, b) => (b.p + b.on) - (a.p + a.on))[0];
    if (bestP) top.push({ ...bestP, tag: 'oyuncu' });
    const scorer = cand.filter(x => x.t === 'p' && x.kind === 'gol').sort((a, b) => b.p - a.p)[0] || null;
    // aynı maç kombineleri (skor tabanlı, kesin ortak olasılık)
    const CK = ['ms1', 'ms2', 'cs1x', 'csx2', 'cs12', 'ust15', 'ust25', 'alt35', 'alt25', 'kgvar', 'kgyok', 'iyust5', 'iyalt15', 'evust5', 'evust15', 'depust5', 'depust15', '2yust5', 'iy1', 'iy2', 'iyx'];
    const combos = [];
    for (let i = 0; i < CK.length; i++) for (let j = i + 1; j < CK.length; j++) {
      const a = CK[i], b = CK[j]; if (sel(a).g === sel(b).g) continue;
      const pj = jointProb(st, [{ t: 's', k: a }, { t: 's', k: b }]);
      if (pj < 0.36 || pj > 0.62) continue;
      if (pj > Math.min(pr[a], pr[b]) - 0.03) continue; // biri diğerini zaten içeriyor
      combos.push({ legs: [a, b], p: pj, lift: pj - (pr[a] * pr[b]), sc: pj + 0.6 * ((pr[a] - (base[a] ?? pr[a])) + (pr[b] - (base[b] ?? pr[b]))) });
    }
    combos.sort((x, y) => y.sc - x.sc);
    const smc = []; const usedLeg = new Map();
    for (const cb of combos) {
      if (cb.legs.some(k => (usedLeg.get(k) || 0) >= 1)) continue;
      cb.legs.forEach(k => usedLeg.set(k, (usedLeg.get(k) || 0) + 1));
      smc.push({ legs: cb.legs.map(k => ({ t: 's', k, label: labelOf(k) })), p: r3(cb.p) }); if (smc.length >= 3) break;
    }
    // oyunculu kombine: en olası golcü + takımının sonucu
    for (const [key, lam, k1] of [['h', lh, pr.ms1 >= 0.4 ? 'ms1' : 'cs1x'], ['a', la, pr.ms2 >= 0.4 ? 'ms2' : 'csx2']]) {
      const best = pl[key].filter(x => x.ps >= 0.5).sort((x, y) => y.q - x.q)[0]; if (!best) continue;
      const legs = [{ t: 'pg', side: key, q: best.q, pid: best.id, label: `${best.n} gol atar` }, { t: 's', k: k1, label: labelOf(k1) }];
      const pj = jointProb(st, legs); if (pj >= 0.2) smc.push({ legs, p: r3(pj) });
    }

    // ---- kısa analiz notları ---------------------------------------------------
    const hd = teamData.get(f.home), ad = teamData.get(f.away), notes = [];
    const fm = a => `${a.w}G ${a.d}B ${a.l}M`;
    notes.push(`${H.name} — son ${hd.agg.n} ${macSoz}: ${fm(hd.agg)}, maç başı ${L(hd.agg.gf)} attı, ${L(hd.agg.ga)} yedi. İç sahada (${hd.aggH.n} maç): ${fm(hd.aggH)}.`);
    notes.push(`${A.name} — son ${ad.agg.n} ${macSoz}: ${fm(ad.agg)}, maç başı ${L(ad.agg.gf)} attı, ${L(ad.agg.ga)} yedi. Deplasmanda (${ad.aggA.n} maç): ${fm(ad.aggA)}.`);
    notes.push(`2,5 üst biten maç oranı: ${H.name} %${Math.round(hd.agg.o25 * 100)}, ${A.name} %${Math.round(ad.agg.o25 * 100)}. Karşılıklı gol: %${Math.round(hd.agg.btts * 100)} ve %${Math.round(ad.agg.btts * 100)}.`);
    if (hd.agg.h05 != null && ad.agg.h05 != null) notes.push(`İlk yarıda gol görülen maç oranı: ${H.name} %${Math.round(hd.agg.h05 * 100)}, ${A.name} %${Math.round(ad.agg.h05 * 100)}. Model gollerin %${Math.round(g0.s * 100)} kadarını ilk yarıda bekliyor.`);
    for (const [key, t] of [['h', H], ['a', A]]) {
      const si = sideInfo[key]; const outs = si.list.filter(x => x.k === 'sakat' || x.k === 'cezalı');
      if (!outs.length) continue;
      const imp = outs.filter(x => x.imp > 0.03).slice(0, 3).map(x => `${x.n} (${x.note})`).join(', ');
      const eff = Math.round((1 - si.attF) * 100);
      notes.push(`${t.name} — ${outs.length} eksik${imp ? ': öne çıkanlar ' + imp : ''}.${eff >= 2 ? ` Gol beklentisi bu yüzden yaklaşık %${eff} düşürüldü.` : ''}`);
    }
    if (f.ref && refF !== 1) notes.push(`Hakem ${f.ref}: kart ortalaması lig ortalamasının ${refF > 1 ? 'üstünde' : 'altında'} (katsayı ${L(r2(refF))}).`);

    const fx = {
      id: f.id, lg: lg.id, lite: lite || undefined, kupon: weak ? false : undefined, date: f.date, venue: f.venue || null, ref: f.ref || null,
      home: { id: H.id, n: H.name, s: H.abbr, logo: H.logo, c: H.color || undefined }, away: { id: A.id, n: A.name, s: A.abbr, logo: A.logo, c: A.color || undefined },
      m, base: { lh: r3(g0.lh), la: r3(g0.la) }, cnt, odds: od,
      abs: { h: sideInfo.h.list, a: sideInfo.a.list }, eff: { h: r3(sideInfo.h.attF), a: r3(sideInfo.a.attF) }, pl,
      nots: takimNot.filter(n => [nrm(H.name), nrm(A.name)].includes(nrm(n.ad))).map(n => ({ ad: n.ad, not: n.not })),
      top: top.map(x => ({ ...x, p: r3(x.p), lift: r3(x.lift) })), scorer: scorer && { ...scorer, p: r3(scorer.p), lift: undefined }, smc, notes,
      form: { h: hd.agg.form, a: ad.agg.form }, rank: { h: hd.st?.rank ?? null, a: ad.st?.rank ?? null },
      pr: { ms1: r3(pr.ms1), msx: r3(pr.msx), ms2: r3(pr.ms2), ust25: r3(pr.ust25), kgvar: r3(pr.kgvar), iyust5: r3(pr.iyust5) },
    };
    fixturesOut.push(fx); allFixtures.push(fx);
    // tahmin geçmişi (maç başlamadan önceki son tahmin saklanır)
    history[f.id] = { id: f.id, lg: lg.id, date: f.date, h: H.name, a: A.name, hid: H.id, aid: A.id, at: new Date(NOW).toISOString(), pr: fx.pr, picks: fx.top.slice(0, 4).map(x => ({ t: x.t, k: x.k, st: x.st, dir: x.dir, line: x.line, kind: x.kind, side: x.side, pid: x.pid, label: x.label, p: x.p, tag: x.tag })) };
  }

  // lig dosyası
  const table = c.standings.map(s => {
    const t = T.get(s.id), td = teamData.get(s.id);
    return { ...s, n: t?.name, logo: t?.logo, form: td?.agg.form, gfA: td?.agg.gf, gaA: td?.agg.ga, o25: td?.agg.o25, btts: td?.agg.btts, cor: lite ? null : td?.agg.cor, cards: lite ? null : td?.agg.cards, h05: td?.agg.h05, att: r2(fit.goals.att[s.id]), def: r2(fit.goals.def[s.id]) };
  });
  await writeFile(path.join(OUT, 'lig', `${lg.id}.json`), JSON.stringify({ id: lg.id, name: lg.name, country: lg.country, euro: !!lg.euro, lite: lite || undefined, grp: lg.grp || undefined, ok: !weak, avg: { h: r2(fit.goals.H), a: r2(fit.goals.A), s: r2(fit.s), cor: lite ? null : r2(fit.cor.H + fit.cor.A), cards: lite ? null : r2(fit.cards.H + fit.cards.A) }, table, absAt: c.absencesAt }));
  for (const t of c.teams) {
    const td = teamData.get(t.id);
    let next = (c.allFixtures || []).filter(f => (f.home === t.id || f.away === t.id) && +new Date(f.date) > NOW).slice(0, 3).map(f => ({ id: f.id, d: f.date, ha: f.home === t.id ? 'E' : 'D', on: T.get(f.home === t.id ? f.away : f.home)?.name, pred: (c.fixtures || []).some(x => x.id === f.id) }));
    const tf = path.join(OUT, 'takim', `${t.id}.json`);
    let abs = td.abs.map(a => ({ n: a.name, pos: a.pos, why: a.reason, until: a.until || null, k: a.kind }));
    let st = td.st, stEu = lg.euro && td.st ? { ...td.st, lg: lg.id } : undefined;
    if (existsSync(tf)) {
      // Takım hem kendi liginde hem Avrupa'da: lig sırası ve lig listesi korunur, kupaya özel cezalar eklenir
      const old = JSON.parse(await readFile(tf, 'utf8'));
      next = [...old.next, ...next].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 4);
      if (lg.euro && !old.euro) { st = old.st; abs = [...old.abs, ...abs.filter(a => !old.abs.some(x => x.n === a.n && x.k === a.k)).map(a => ({ ...a, c: lg.id }))]; }
    } else meta.counts.players += td.players.length;
    await writeFile(path.join(OUT, 'takim', `${t.id}.json`), JSON.stringify({
      id: t.id, n: t.name, logo: t.logo, lg: leagueOf.get(t.id) || lg.id, euro: !!lg.euro, lite: lite || undefined, st, stEu, agg: td.agg, aggH: td.aggH, aggA: td.aggA, rows: td.rows,
      players: td.players.map(p => ({ id: p.id, n: p.name, pos: p.pos, no: p.no, age: p.age, apps: p.apps, st: p.st, min: p.min, g: p.g, a: p.a, sh: p.sh, sot: p.sot, fc: p.fc, fs: p.fs, yc: p.yc, rc: p.rc, sv: p.sv, l5: p.log.slice(0, 5) })),
      abs, next,
      att: r2(fit.goals.att[t.id]), def: r2(fit.goals.def[t.id]),
    }));
  }
  meta.leagues.push({ id: lg.id, name: lg.name, country: lg.country, short: lg.short, euro: !!lg.euro, lite: lite || undefined, c365: lg.c365, ok: !weak, teams: c.teams.map(t => ({ id: t.id, n: t.name, logo: t.logo })).sort((a, b) => a.n.localeCompare(b.n, 'tr')), fixtures: fixturesOut.length, absAt: c.absencesAt, fetchedAt: c.fetchedAt });
}

for (const lg of LEAGUES) {
  const c = loadLeague(lg.id);
  const events = Object.values(c.events).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of events) { e.t = +new Date(e.date); finishedById.set(e.id, e); globalEv.set(e.id, e); }
  for (const t of c.teams) leagueOf.set(t.id, lg.id);
  for (const e of Object.values(c.old || {})) { e.t = +new Date(e.date); oldEv.set(e.id, e); }
  await runComp(lg, c, { events });
}
// yalnızca skor verisi olan ligler: aynı gol modeli; korner, kart ve oyuncu marketleri yok
for (const lg of SKOR) {
  if (!existsSync(path.join(ROOT, 'cache', `${lg.id}.json`))) continue;
  const c = loadLeague(lg.id);
  const events = Object.values(c.events).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of events) { e.t = +new Date(e.date); e.lite = true; finishedById.set(e.id, e); globalEv.set(e.id, e); }
  for (const t of c.teams) leagueOf.set(t.id, lg.id);
  const minPrior = Math.min(150, Math.max(60, Math.floor(events.length * 0.35)));
  await runComp(lg, c, { events, bt: backtestLeague(events, PARAMS, minPrior) });
}

// ---- Avrupa kupaları: tek ortak model -----------------------------------------
// Kupalarda oynayan her takım kendi düğümüdür; kendi liglerindeki diğer rakipler
// "o ligin ortalama takımı" düğümünde toplanır. Böylece ligler arası güç farkı
// Avrupa maçları üzerinden öğrenilir.
{
  const eu = EURO.filter(l => existsSync(path.join(ROOT, 'cache', `${l.id}.json`))).map(l => [l, loadLeague(l.id)]);
  if (eu.length) {
    const own = new Set(); let season = new Date(NOW).getUTCFullYear();
    for (const [, c] of eu) {
      if (c.season) season = c.season;
      for (const e of Object.values(c.events)) { e.t = +new Date(e.date); finishedById.set(e.id, e); globalEv.set(e.id, e); own.add(e.home.id); own.add(e.away.id); }
      for (const e of Object.values(c.dom || {})) { e.t = +new Date(e.date); if (!globalEv.has(e.id)) globalEv.set(e.id, e); }
    }
    const all = [...globalEv.values()].sort((a, b) => a.date.localeCompare(b.date));
    const node = (id, l) => own.has(id) ? id : 'L:' + l;
    const model = all.filter(e => e.lg.startsWith('uefa') || own.has(e.home.id) || own.has(e.away.id))
      .map(e => e.lg.startsWith('uefa') ? e : { ...e, home: { ...e.home, id: node(e.home.id, e.lg) }, away: { ...e.away, id: node(e.away.id, e.lg) } });
    const fitEU = fitLeague(model, NOW);
    const start = Date.UTC(season, 6, 1);
    const btAll = backtestLeague(model, PARAMS, 300, false, m => m.lg.startsWith('uefa') && m.t >= start);
    console.log(`Avrupa modeli: ${model.length} maç, ${own.size} takım düğümü, geriye dönük test ${btAll.length} maç`);
    for (const [lg, c] of eu) await runComp(lg, c, { events: model, evTeam: all, fit: fitEU, bt: btAll.filter(r => r.m.lg === lg.id), btBase: btAll, count: Object.keys(c.events).length + Object.keys(c.dom || {}).length });
  }
}

// ---- sürpriz katmanı ------------------------------------------------------------
const idx = teamIndex([...globalEv.values()]);
const h2hOf = h2hIndex([...globalEv.values(), ...oldEv.values()]);
for (const e of globalEv.values()) { schedAdd(e.home.id, e.t); schedAdd(e.away.id, e.t); }
const schedArr = new Map([...sched].map(([id, s]) => [id, [...s].sort((a, b) => a - b)]));
const nextOf = (id, t) => { const a = schedArr.get(id); if (!a) return null; const n = a.find(x => x > t + 3600e3); return n == null ? null : (n - t) / 86400e3; };
const sRows = allRows.map(r => {
  const f = features(r.m, r.pr, idx, nextOf, h2hOf); const [a, b, c2, d] = r.st; const hg = a + c2, ag = b + d;
  return { ...f, r, y: (f.favHome ? ag > hg : hg > ag) ? 1 : 0, draw: hg === ag ? 1 : 0, t: r.m.t };
}).sort((a, b) => a.t - b.t);
const sModel = learn(sRows);
// sinyaller yalnızca çapraz doğrulamada modelin kendi olasılığını geçerse olasılığı değiştirir
const useAdj = sModel.chosen.length > 0 && sModel.best < sModel.raw - 1e-4;
const pUpset = f => useAdj ? adjust(sModel, f.pDog, f.x) : f.pDog;
// "favori var" demek için: favori en az %45 ve diğer taraftan en az 12 puan önde
const isClear = f => f.pFav >= 0.45 && f.pFav - f.pDog >= 0.12;
const lvlOf = p => p >= 0.25 ? 'yüksek' : p >= 0.18 ? 'orta' : 'düşük';
console.log(`Sürpriz katmanı: ${sModel.n} maç, sürpriz oranı %${(100 * sRows.filter(r => r.y).length / sRows.length).toFixed(1)}, log kayıp model ${sModel.raw.toFixed(4)} → sinyallerle ${sModel.best.toFixed(4)}; olasılığı değiştiren sinyal: ${useAdj ? sModel.chosen.join(', ') : 'yok'}`);
console.log('  tek tek etkiler (×1e-4, negatif = iyi):', FKEYS.map(k => `${k} ${(sModel.single[k] * 1e4).toFixed(1)}`).join(' | '));
{
  const clear = sRows.filter(isClear).map(r => ({ ...r, pS: pUpset(r), why: reasons(r) }));
  const grp = (rows, key) => { const o = {}; for (const r of rows) { const k = key(r); const g = (o[k] ||= { n: 0, exp: 0, hit: 0, fail: 0 }); g.n++; g.exp += r.pS; g.hit += r.y; g.fail += r.y + r.draw; } return Object.entries(o).map(([k, g]) => ({ k, n: g.n, exp: r3(g.exp / g.n), hit: r3(g.hit / g.n), fail: r3(g.fail / g.n) })); };
  const ord = ['yüksek', 'orta', 'düşük'];
  karne.surpriz = {
    n: clear.length, signals: FKEYS.map(k => ({ k, d: Math.round(sModel.single[k] * 1e5) / 10 })), used: useAdj ? sModel.chosen : [],
    levels: grp(clear, r => lvlOf(r.pS)).sort((a, b) => ord.indexOf(a.k) - ord.indexOf(b.k)),
    byWhy: grp(clear, r => r.why.pro.length >= 3 ? '3+' : String(r.why.pro.length)).sort((a, b) => a.k.localeCompare(b.k)),
    son: clear.filter(r => r.y && r.pDog <= 0.25).sort((a, b) => b.t - a.t).slice(0, 16).map(r => ({
      id: r.r.m.id, date: r.r.m.date, lg: r.r.m.lg, h: r.r.m.home.name, a: r.r.m.away.name, score: `${r.r.m.home.score}-${r.r.m.away.score}`,
      dog: r.dog.name, fav: r.fav.name, ev: !r.favHome, p: r3(r.pDog), why: r.why.pro.slice(0, 4).map(x => x.t),
    })),
  };
  console.log('  alarm düzeyine göre:', karne.surpriz.levels.map(l => `${l.k}: ${l.n} maç, beklenen %${(l.exp * 100).toFixed(0)} → gerçek %${(l.hit * 100).toFixed(0)}`).join(' | '));
  if (process.env.BB_MAC) for (const r of sRows.filter(r => (r.r.m.home.name + r.r.m.away.name).includes(process.env.BB_MAC))) console.log('  >>', r.r.m.date.slice(0, 10), r.r.m.home.name, `${r.r.m.home.score}-${r.r.m.away.score}`, r.r.m.away.name, 'ms1/x/2', [r.r.pr.ms1, r.r.pr.msx, r.r.pr.ms2].map(x => x.toFixed(2)).join('/'), reasons(r).pro.map(x => x.t).join(' '));
  console.log('  gerekçe sayısına göre:', karne.surpriz.byWhy.map(l => `${l.k}: ${l.n} maç, beklenen %${(l.exp * 100).toFixed(0)} → gerçek %${(l.hit * 100).toFixed(0)}`).join(' | '));
}

// ---- maç içi modelin sınanması: 30., 60. ve 75. dakikadaki skor ve kırmızı kartlarla -------------
{
  const acc = {}, byMin = {};
  for (const r of allRows) {
    const e = r.m; if (!e.goals || e.lite || e.home.ht == null) continue;
    // kendi kalesine goller: gol kaydındaki takımın hangi tarafı gösterdiği veriden doğrulanır
    const cnt = flip => { let h = 0, a = 0; for (const g of e.goals) { const home = (g.t === e.home.id) !== (flip && !!g.og); if (home) h++; else a++; } return h === e.home.score && a === e.away.score; };
    const flip = cnt(false) ? false : cnt(true) ? true : null; if (flip == null) continue;
    const sideOf = g => ((g.t === e.home.id) !== (flip && !!g.og)) ? 'h' : 'a';
    for (const T of [30, 60, 75]) {
      const before = g => T <= 45 ? g.p === 1 && g.m <= T : g.p === 1 || g.m <= T;
      const gb = e.goals.filter(before), ga = e.goals.filter(g => !before(g)).sort((x, y) => x.p - y.p || x.m - y.m);
      const red = side => (e.cards || []).filter(c => c.r && before(c) && c.t === (side === 'h' ? e.home.id : e.away.id)).length;
      const st = { state: 'in', ht: false, period: T <= 45 ? 1 : 2, min: T, h: { n: e.home.name, score: gb.filter(g => sideOf(g) === 'h').length, rc: red('h'), yc: 0, sot: null, cor: null }, a: { n: e.away.name, score: gb.filter(g => sideOf(g) === 'a').length, rc: red('a'), yc: 0, sot: null, cor: null } };
      const res = { h: e.home.score, a: e.away.score, next: ga.length ? sideOf(ga[0]) : null, h1: e.home.ht + e.away.ht };
      for (const x of oneriler({ lh: r.g.lh, la: r.g.la, s: r.g.s }, st).all) {
        if (!x.tier || !x.chk) continue;
        for (const o of [(acc[x.tier] ||= { n: 0, exp: 0, hit: 0 }), ((byMin[T] ||= {})[x.tier] ||= { n: 0, exp: 0, hit: 0 })]) { o.n++; o.exp += x.p; o.hit += x.chk(res) ? 1 : 0; }
      }
    }
  }
  const fmt = o => ['yüksek', 'orta', 'düşük'].filter(k => o[k]).map(k => ({ k, n: o[k].n, exp: r3(o[k].exp / o[k].n), hit: r3(o[k].hit / o[k].n) }));
  karne.canli = { tiers: fmt(acc), byMin: Object.entries(byMin).map(([m, o]) => ({ min: +m, tiers: fmt(o) })) };
  console.log('Maç içi model:', karne.canli.tiers.map(t => `${t.k}: ${t.n} öneri, beklenen %${(t.exp * 100).toFixed(1)} → gerçek %${(t.hit * 100).toFixed(1)}`).join(' | '));
}

// para akışı (Betfair borsası) satırlarını maçlarla eşleştir
const PARA = existsSync(path.join(ROOT, 'cache', 'para.json')) ? JSON.parse(await readFile(path.join(ROOT, 'cache', 'para.json'), 'utf8')) : { rows: [] };
const ALIAS2 = { utd: 'united', atl: 'atletico', st: 'saint', ath: 'athletic', munchen: 'munich', inter: 'internazionale', sporting: 'sporting', spurs: 'tottenham', wolves: 'wolverhampton', forest: 'nottingham' };
const toks = s => nrm(s).split(' ').filter(x => x && !['fc', 'cf', 'sc', 'ac', 'as', 'fk', 'sk', 'afc', 'cd', 'ud', 'rc', 'rcd', 'club', 'de', 'the', 'ca', 'ss', 'us'].includes(x)).map(x => ALIAS2[x] || x);
const sim = (a, b) => { const A = toks(a), B = toks(b); if (!A.length || !B.length) return 0; let hit = 0; for (const x of A) if (B.some(y => x === y || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y)))) hit++; return Math.min(1, hit / Math.min(A.length, B.length)); };
function paraOf(fx, k) {
  const t = +new Date(fx.date);
  const c = PARA.rows.filter(r => r.k === k && Math.abs(+new Date(r.date) - t) <= 10 * 60e3).map(r => ({ r, sh: sim(r.home, fx.home.n), sa: sim(r.away, fx.away.n) })).filter(x => x.sh >= 0.5 && x.sa >= 0.5).sort((a, b) => (b.sh + b.sa) - (a.sh + a.sa));
  if (!c.length || (c[1] && c[1].sh + c[1].sa >= c[0].sh + c[0].sa)) return null;
  const r = c[0].r, tot = r.v[0] + r.v[1] + r.v[2]; if (!tot) return null;
  return { o: r.o, n: r.n, v: r.v, tot, pct: r.v.map(v => r3(v / tot)), at: r.at };
}
// kupalarda lig aşaması baskısı: ilk 8 doğrudan, 9–24 play-off, 25+ elenir
function stakes(lgId, tid, name) {
  if (!lgId.startsWith('uefa')) return null;
  const st = stand.get(lgId) || [], me = st.find(s => s.id === tid); if (!me || me.p < 4 || st.length < 30) return null;
  const at = r => st.find(s => s.rank === r)?.pts; const p8 = at(8), p9 = at(9), p24 = at(24), p25 = at(25);
  const pu = d => d === 0 ? 'aynı puanda' : `${d} puan`;
  if (me.rank >= 25 && p24 - me.pts <= 4) return { need: true, t: `${name} ilk 24'ün dışında (24. sıra ile fark: ${pu(p24 - me.pts)}); puan kaybı elenmeye götürür.` };
  if (me.rank >= 17 && me.rank <= 24 && me.pts - p25 <= 2) return { need: true, t: `${name} play-off hattının hemen üstünde (25. sıra ile fark: ${pu(me.pts - p25)}).` };
  if (me.rank >= 9 && me.rank <= 14 && p8 - me.pts <= 2) return { need: true, t: `${name} ilk 8'in kapısında (8. sıra ile fark: ${pu(p8 - me.pts)}).` };
  if (me.rank <= 8 && me.pts - p9 >= 4) return { rahat: true, t: `${name} ilk 8'de rahat (9. sıranın ${me.pts - p9} puan önünde).` };
  return null;
}
const pc = x => '%' + Math.round(x * 100);
const fairOdd = p => L((1 / p).toFixed(2));
for (const fx of allFixtures) {
  const t = +new Date(fx.date);
  const m = { home: { id: fx.home.id, name: fx.home.n }, away: { id: fx.away.id, name: fx.away.n }, t };
  const f = features(m, fx.pr, idx, nextOf, h2hOf);
  // aralarındaki maçlar (ev sahibi takımın gözünden)
  const hm = h2hOf(fx.home.id, fx.away.id, t, 8);
  const rec = list => { const o = { n: list.length, w: 0, d: 0, l: 0, gf: 0, ga: 0 }; for (const e of list) { const hs = e.home.id === fx.home.id ? e.home.score : e.away.score, as = e.home.id === fx.home.id ? e.away.score : e.home.score; o.gf += hs; o.ga += as; if (hs > as) o.w++; else if (hs === as) o.d++; else o.l++; } return o; };
  fx.h2h = { list: hm.map(e => ({ d: e.date, c: e.lg, hid: e.home.id, hn: e.home.name, an: e.away.name, hs: e.home.score, as: e.away.score })), all: rec(hm), here: rec(hm.filter(e => e.home.id === fx.home.id)), there: rec(hm.filter(e => e.home.id !== fx.home.id)),
    o25: hm.length ? r2(share(hm, e => e.home.score + e.away.score > 2.5)) : null, btts: hm.length ? r2(share(hm, e => e.home.score > 0 && e.away.score > 0)) : null };
  // piyasa: para akışı + oran hareketi
  const pm = paraOf(fx, 'ms'), pa = paraOf(fx, 'au25');
  if (pm || pa) fx.para = { ms: pm, au: pa && { o: [pa.o[0], pa.o[2]], n: [pa.n[0], pa.n[2]], v: [pa.v[0], pa.v[2]], tot: pa.tot, pct: [pa.pct[0], pa.pct[2]], at: pa.at } };

  // sürpriz alarmı
  const pS = pUpset(f), pX = fx.pr.msx * (1 - pS) / (1 - f.pDog), pF = 1 - pS - pX;
  const clear = isClear(f);
  const why = reasons(f); const dogKey = f.favHome ? 'a' : 'h', favKey = f.favHome ? 'h' : 'a';
  const favEff = fx.eff[favKey], dogEff = fx.eff[dogKey];
  const outs = k => fx.abs[k].filter(x => (x.k === 'sakat' || x.k === 'cezalı') && x.imp > 0.03).slice(0, 3).map(x => x.n).join(', ');
  if (favEff <= 0.94) why.pro.push({ k: 'eksik', t: `${f.fav.name} eksik${outs(favKey) ? ' (' + outs(favKey) + ')' : ''}: gol beklentisi %${Math.round((1 - favEff) * 100)} düşürüldü.` });
  if (dogEff <= 0.94) why.con.push({ k: 'eksik', t: `${f.dog.name} eksik${outs(dogKey) ? ' (' + outs(dogKey) + ')' : ''}: gol beklentisi %${Math.round((1 - dogEff) * 100)} düşürüldü.` });
  const sd = stakes(fx.lg, f.dog.id, f.dog.name), sf = stakes(fx.lg, f.fav.id, f.fav.name);
  if (sd?.need) why.pro.push({ k: 'puan', t: sd.t }); if (sf?.rahat) why.pro.push({ k: 'puan', t: sf.t }); if (sf?.need) why.con.push({ k: 'puan', t: sf.t });
  if (pm && pm.tot >= 3000) {
    const di = f.favHome ? 2 : 0, fi = f.favHome ? 0 : 2, imp = pm.n.map(o => o ? 1 / o : 0), si = imp[0] + imp[1] + imp[2] || 1;
    if (pm.pct[di] - imp[di] / si >= 0.12) why.pro.push({ k: 'para', t: `Borsada eşleşen paranın ${pc(pm.pct[di])} kadarı ${f.dog.name} tarafında; oranın ima ettiği pay ${pc(imp[di] / si)}.` });
    else if (pm.pct[fi] - imp[fi] / si >= 0.2) why.con.push({ k: 'para', t: `Borsada eşleşen paranın ${pc(pm.pct[fi])} kadarı ${f.fav.name} tarafında.` });
  }
  const lvl = clear ? lvlOf(pS) : 'dengeli';
  const k = f.favHome ? 'ms2' : 'ms1', kDc = f.favHome ? 'csx2' : 'cs1x';
  fx.sur = { lvl, dog: dogKey, pS: r3(pS), pNot: r3(1 - pF), pF: r3(pF), k, kDc, label: labelOf(k), labelDc: labelOf(kDc), pro: why.pro.map(x => x.t), con: why.con.slice(0, 3).map(x => x.t) };
  // hüküm: kısa ve net
  const one = why.pro[0]?.t, two = why.pro[1]?.t;
  let h;
  if (!clear) h = `Favori yok. ${f.fav.name} kâğıt üstünde yarım adım önde (${pc(f.pFav)}), ama maç sonucunda taraf tutmak yazı turadan farksız. ${fx.lite ? 'Gol marketlerine bak.' : 'Gol ve korner marketlerine bak.'}`;
  else if (lvl === 'yüksek') h = `${f.fav.name} favori görünüyor (${pc(pF)}) ama bu maç tuzak. ${f.dog.name} kazanırsa şaşırmam: ihtimal ${pc(pS)}, adil oran ${fairOdd(pS)}.${one ? ' ' + one : ''}${two ? ' ' + two : ''}`;
  else if (lvl === 'orta') h = `${f.fav.name} favori (${pc(pF)}), ama rahat bir maç değil. ${f.dog.name} için sürpriz ihtimali ${pc(pS)}.${one ? ' ' + one : ''}`;
  else if (pF >= PMAXF) h = `${f.fav.name} net favori (${pc(pF)}). ${f.dog.name} için sayılar bir şey söylemiyor; sürpriz beklemiyorum. Ama adil oran ${fairOdd(pF)}: tek başına oynamaya değmez, handikaba ya da gol marketlerine bak.`;
  else h = `${f.fav.name} favori (${pc(pF)}). Sürpriz ihtimali düşük (${pc(pS)}).${why.con[0] ? ' ' + why.con[0].t : ''}`;
  fx.hukum = h;
  if (lvl === 'yüksek') { // sürpriz seçimi öne çıkanlara eklenir ve canlı geçmişte notlanır
    const pick = { t: 's', k, g: 'ms', label: labelOf(k), p: r3(pS), lift: 0, tag: 'sürpriz' };
    fx.top = [...fx.top.filter(x => !(x.t === 's' && x.k === k)), pick];
    const hh = history[fx.id]; if (hh && !hh.picks.some(x => x.tag === 'sürpriz')) hh.picks.push({ t: 's', k, label: pick.label, p: pick.p, tag: 'sürpriz' });
  }
  // canlı ekran için: maç başladıktan sonra fikstürden düşse de maç öncesi beklentiler saklanır
  if (history[fx.id]) { history[fx.id].live = { home: fx.home, away: fx.away, venue: fx.venue, m: fx.m, cnt: fx.cnt, pr: fx.pr }; history[fx.id].hukum = fx.hukum; }
}
const surprizler = allFixtures.filter(f => f.sur && f.kupon !== false && (f.sur.lvl === 'yüksek' || f.sur.lvl === 'orta')).sort((a, b) => (b.sur.lvl === 'yüksek') - (a.sur.lvl === 'yüksek') || b.sur.pS - a.sur.pS);

// ---- basketbol ----------------------------------------------------------------------
const basket = await buildBasket({ ROOT, OUT, NOW, history, meta });
allFixtures.push(...basket.fixtures);
karne.basket = basket.karne;

// ---- kuponlar (farklı maçlardan, bağımsız kabul edilir) -------------------------
allFixtures.sort((a, b) => a.date.localeCompare(b.date));
const first = allFixtures.length ? +new Date(allFixtures[0].date) : NOW;
const near = allFixtures.filter(f => f.kupon !== false && +new Date(f.date) <= first + 4.5 * 86400e3);
const legOf = (f, x) => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, label: x.label, p: x.p, lift: x.lift, t: x.t, k: x.k, g: x.g, tag: x.tag, st: x.st, dir: x.dir, line: x.line, kind: x.kind, side: x.side, pid: x.pid, q: x.q, mo: x.mo || null });
const pickFrom = (filter, sort) => {
  const per = [];
  for (const f of near) { const xs = f.top.filter(filter); if (xs.length) per.push(legOf(f, xs.sort(sort)[0])); }
  return per.sort((a, b) => b.p - a.p);
};
const byP = (a, b) => b.p - a.p;
const mk = (id, name, desc, legs, guven) => legs.length >= 2 ? { id, name, desc, guven, legs, p: r3(legs.reduce((s, l) => s * l.p, 1)) } : null;
// çeşitlilik: bir kuponda aynı ligden en çok bir seçim (yetmezse ikinci tur)
const div = (legs, n) => { const out = [], seenLg = new Set(); for (const l of legs) { if (out.length >= n) break; if (seenLg.has(l.lg)) continue; seenLg.add(l.lg); out.push(l); } for (const l of legs) { if (out.length >= n) break; if (!out.includes(l)) out.push(l); } return out; };
const sporOf = new Map(allFixtures.map(f => [f.id, f.sp === 'b' ? 'b' : 'f']));
const trSaat = d => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }).format(new Date(d)) % 24;
const gece = l => { const t = +new Date(l.date); return t > NOW && t < NOW + 30 * 3600e3 && trSaat(l.date) < 8; }; // Türkiye saatiyle 00:00–08:00 arası başlayanlar
const strong = pickFrom(x => x.tag === 'güvenli', byP);
const surLegs = surprizler.filter(f => near.includes(f)).map(f => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, label: f.sur.label, p: f.sur.pS, t: 's', k: f.sur.k, g: 'ms', tag: 'sürpriz' }));
const riskLegs = pickFrom(x => x.tag === 'riskli', byP).sort((a, b) => b.lift - a.lift);
const coupons = [
  mk('kasa', 'Kasa Kuponu', 'En güvenilir iki seçim. Tek tek oranlar 1,35 ve üstü; 1,20’lik seçim yok.', div(strong, 2), 'yüksek'),
  mk('uclu', 'Başkanın Üçlüsü', 'En güvenilir üç seçim', div(strong, 3), 'yüksek'),
  mk('gece', 'Gece Kuponu', 'Türkiye saatiyle gece 00:00–08:00 arasında başlayan en yakın maçlardan en güvenilir seçimler', div(strong.filter(gece), 3), 'orta'),
  mk('basket', 'Basketbol Kuponu', 'Basketbol maçlarından en güvenilir üç seçim', div(strong.filter(l => sporOf.get(l.fid) === 'b'), 3), 'orta'),
  mk('gol', 'Gol Kuponu', 'Alt/üst ve karşılıklı gol seçimleri', div(pickFrom(x => ['au', 'kg', 'evau', 'depau'].includes(x.g) && x.tag !== 'riskli', byP), 3), 'orta'),
  mk('yari', 'İlk Yarı Kuponu', 'İlk yarı ve yarı marketleri', div(pickFrom(x => ['iy', 'iyau', '2y', '2yau', 'cokgol', 'iyms', 'yarigol', 'iykg'].includes(x.g) && x.tag !== 'riskli', byP), 3), 'orta'),
  mk('kornerkart', 'Korner – Kart Kuponu', 'Korner ve kart çizgileri', pickFrom(x => x.t === 'c', byP).slice(0, 3), 'orta'),
  mk('oyuncu', 'Oyuncu Kuponu', 'Oyuncu şut ve gol katkısı seçimleri', pickFrom(x => x.t === 'p', byP).slice(0, 3), 'orta'),
  mk('dortlu', 'Dengeli Dörtlü', 'Maça özgü öne çıkan dört seçim, daha yüksek oran', div(pickFrom(x => x.tag === 'öne çıkan' && x.p >= 0.5, byP), 4), 'düşük'),
  mk('golcu', 'Golcü Kuponu', 'Gol atma olasılığı en yüksek üç oyuncu', near.filter(f => f.scorer).map(f => legOf(f, f.scorer)).sort(byP).slice(0, 3), 'düşük'),
  mk('riskli', 'Riskli İkili', 'Yüksek oranlı iki seçim. Tutma ihtimali düşük, getirisi yüksek.', div(riskLegs, 2), 'düşük'),
  mk('surpriz', 'Sürpriz Kuponu', 'Sürpriz alarmı verilen maçlarda favoriye karşı', div(surLegs, 3), 'düşük'),
  mk('yuksek', 'Yüksek Oran', 'Üç riskli seçim birden. Kasanın küçük bir kısmıyla denenir.', div(riskLegs, 3), 'düşük'),
].filter(Boolean);
const bankolar = div(strong.filter(l => l.p >= 0.62), 8);
const macIci = near.flatMap(f => (f.smc || []).slice(0, 1).map(s => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, legs: s.legs, p: s.p }))).sort(byP).slice(0, 8);

// ---- tahmin geçmişini notla ---------------------------------------------------
function grade(pk, e) {
  if (pk.t === 'b') return e.q !== undefined ? basket.grade(pk.k, e) : null;
  const a = e.home.ht, b = e.away.ht, c2 = e.home.score - a, d = e.away.score - b;
  if (pk.t === 's') return a == null ? null : sel(pk.k).fn(a, b, c2, d);
  if (pk.t === 'c') {
    const s = e.home.stats, t = e.away.stats; if (!s || !t) return null;
    const v = pk.st === 'cor' ? (s.cor ?? NaN) + (t.cor ?? NaN) : (s.yc || 0) + (s.rc || 0) + (t.yc || 0) + (t.rc || 0);
    if (Number.isNaN(v)) return null; return pk.dir === 'u' ? v > pk.line : v < pk.line;
  }
  if (pk.t === 'p') {
    const side = pk.side === 'h' ? e.home : e.away; const p = (side.players || []).find(x => x[0] === pk.pid);
    if (!p) return null; // oynamadı → geçersiz
    return pk.kind === 'gol' ? p[5] > 0 : pk.kind === 'ga' ? p[5] + p[6] > 0 : pk.kind === 'sut2' ? p[7] >= 2 : pk.kind === 'isb1' ? p[8] >= 1 : null;
  }
  return null;
}
const graded = [];
for (const id of Object.keys(history)) {
  const h = history[id], e = finishedById.get(id) || basket.finished.get(id);
  if (!e) { if (NOW - +new Date(h.date) > 21 * 86400e3) delete history[id]; continue; }
  h.score = `${e.home.score}-${e.away.score}`; h.ht = e.home.ht == null ? null : `${e.home.ht}-${e.away.ht}`;
  for (const pk of h.picks) { const g = grade(pk, e); pk.won = g == null ? null : !!g; }
  graded.push(h);
}
graded.sort((a, b) => b.date.localeCompare(a.date));
const gp = graded.flatMap(h => h.picks.filter(p => p.won != null));
const gecmis = { n: graded.length, picks: gp.length, won: gp.filter(p => p.won).length, expected: r2(gp.reduce((s, p) => s + p.p, 0)), list: graded.slice(0, 80) };
await writeFile(path.join(ROOT, 'cache', 'history.json'), JSON.stringify(history));
// başlamış ama fikstürden düşmüş maçlar (canlı ekran için maç öncesi beklentiler)
const canli = Object.values(history).filter(h => h.live && !finishedById.has(h.id) && !basket.finished.has(h.id) && NOW - +new Date(h.date) < 3.5 * 3600e3 && !allFixtures.some(f => f.id === h.id)).map(h => ({ id: h.id, lg: h.lg, date: h.date, ...h.live }));

// ---- karne (geriye dönük test) -------------------------------------------------
const tot = score(allRows, sel);
const MK_NAMES = { ms1: 'Maç sonucu (favori taraf)', ust25: '2,5 Alt/Üst', kgvar: 'Karşılıklı Gol', iyust5: 'İlk yarı 0,5 Alt/Üst', ust15: '1,5 Alt/Üst', ust35: '3,5 Alt/Üst', iyust15: 'İlk yarı 1,5 Alt/Üst', '2yust15': 'İkinci yarı 1,5 Alt/Üst', cs1x: 'Çifte şans (1X / X2)', kor95: 'Korner 9,5 Alt/Üst', kart45: 'Kart 4,5 Alt/Üst' };
karne.total = { n: tot.n, acc: r3(tot.acc), ll: r3(tot.ll), llBase: r3(tot.llBase), brier: r3(tot.brier), base: tot.base.map(r3) };
karne.markets = Object.entries(tot.mk).map(([k, v]) => ({ k, name: MK_NAMES[k] || k, n: v.n, hit: r3(v.hit / v.n) }));
karne.bins = Object.entries(tot.bins).map(([b, v]) => ({ lo: b * 10, n: v.n, pred: r3(v.sp / v.n), hit: r3(v.hit / v.n) })).sort((a, b) => a.lo - b.lo);
console.log(`Karne: ${tot.n} maç, MS isabet %${(tot.acc * 100).toFixed(1)}, logloss ${tot.ll.toFixed(3)} (taban ${tot.llBase.toFixed(3)})`);
console.log(karne.bins.map(b => `${b.lo}-${b.lo + 10}: tahmin ${(b.pred * 100).toFixed(0)}% → gerçek ${(b.hit * 100).toFixed(0)}% (${b.n})`).join(' | '));

meta.counts.fixtures = allFixtures.length;
await writeFile(path.join(OUT, 'meta.json'), JSON.stringify(meta));
await writeFile(path.join(OUT, 'fikstur.json'), JSON.stringify({ at: meta.updatedAt, fixtures: allFixtures, bankolar, coupons, macIci, canli, surprizler: surprizler.slice(0, 10).map(f => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, lvl: f.sur.lvl, label: f.sur.label, k: f.sur.k, p: f.sur.pS, why: f.sur.pro[0] || null })) }));
await writeFile(path.join(OUT, 'karne.json'), JSON.stringify(karne));
await writeFile(path.join(OUT, 'gecmis.json'), JSON.stringify(gecmis));
console.log(`Yazıldı: ${allFixtures.length} maç tahmini, ${coupons.length} kupon, ${bankolar.length} banko, geçmiş ${gecmis.n} maç`);
