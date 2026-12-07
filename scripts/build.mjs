// Bahis Başkanı — derleme: önbellekten tahminleri ve site verisini üretir (site/data/*)
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAGUES, EURO, LAST_N } from './config.mjs';
import { PARAMS, fitLeague, predictGoals, buildStates, allProbs, jointProb, rate, countOver, poisAtLeast, sel, labelOf, COR_LINES, CARD_LINES } from '../site/js/model.js';
import { backtestLeague, score, loadLeague } from './backtest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'data');
const NOW = Date.now();
const r3 = x => x == null ? null : Math.round(x * 1000) / 1000;
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const share = (a, f) => a.length ? a.filter(f).length / a.length : null;
const L = x => String(x).replace('.', ',');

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

const leagueOf = new Map(), globalEv = new Map();
async function runComp(lg, c, o) {
  const events = o.events, evTeam = o.evTeam || o.events;
  const macSoz = lg.euro ? 'maç' : 'lig maçı';
  const T = new Map(c.teams.map(t => [t.id, t]));
  const fit = o.fit || fitLeague(events, NOW);
  console.log(`${lg.name}: ${events.length} maç, ev ort. ${fit.goals.H.toFixed(2)} dep ort. ${fit.goals.A.toFixed(2)}, İY payı ${(fit.s * 100).toFixed(0)}%`);

  // geriye dönük test
  const bt = o.bt || backtestLeague(events, PARAMS);
  allRows.push(...bt);
  const sc = score(bt, sel);
  karne.leagues[lg.id] = { name: lg.name, n: sc.n, acc: r3(sc.acc), ll: r3(sc.ll), llBase: r3(sc.llBase), brier: r3(sc.brier) };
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
        list.push({ id: p.id, n: p.name, pos: p.pos, min: Math.round(expMin), ps: r2(ps), q: Math.min(0.55, lg_ / lam), la: r3(la_), sh: r3(per('sh') * f90 * sf), sot: r3(per('sot') * f90 * sf), yc: r3(Math.min(0.9, per('yc') * f90 * (cardPred / teamCards))), g: p.g, a: p.a, apps: p.apps });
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
    const cnt = { cor: { h: r2(cor.h), a: r2(cor.a), phi: r2(fit.phiCor) }, card: { h: r2(card.h * refF), a: r2(card.a * refF), phi: r2(fit.phiCard), refF: r2(refF) }, sh: { h: r2(sh.h), a: r2(sh.a) }, sot: { h: r2(sot.h), a: r2(sot.a) } };

    // ---- aday seçimler -------------------------------------------------------
    const cand = [];
    const SKEYS = ['ms1', 'msx', 'ms2', 'cs1x', 'cs12', 'csx2', 'hnd1', 'hnd2', 'ust15', 'ust25', 'ust35', 'alt15', 'alt25', 'alt35', 'alt45', 'kgvar', 'kgyok', 'evust5', 'evust15', 'evust25', 'depust5', 'depust15', 'evalt15', 'depalt15', 'iy1', 'iyx', 'iy2', 'iyust5', 'iyust15', 'iyalt15', 'iyalt5', '2yust5', '2yust15', '2yalt15', '2y1', '2y2', 'cg2', 'cg1', 'hyt', 'iykgyok', 'iyms11', 'iyms22', 'iymsx1', 'iymsx2'];
    for (const k of SKEYS) cand.push({ t: 's', k, g: sel(k).g, label: labelOf(k), p: pr[k], lift: pr[k] - (base[k] ?? pr[k]) });
    const corMean = cor.h + cor.a, cardMean = (card.h + card.a) * refF;
    for (const l of COR_LINES) { const p = countOver(corMean, fit.phiCor, l), b0 = countOver(fit.cor.H + fit.cor.A, fit.phiCor, l); cand.push({ t: 'c', st: 'cor', dir: 'u', line: l, g: 'kor', label: `Korner ${L(l)} Üst`, p, lift: p - b0 }, { t: 'c', st: 'cor', dir: 'a', line: l, g: 'kor', label: `Korner ${L(l)} Alt`, p: 1 - p, lift: b0 - p }); }
    for (const l of CARD_LINES) { const p = countOver(cardMean, fit.phiCard, l), b0 = countOver(fit.cards.H + fit.cards.A, fit.phiCard, l); cand.push({ t: 'c', st: 'card', dir: 'u', line: l, g: 'kart', label: `Kart ${L(l)} Üst`, p, lift: p - b0 }, { t: 'c', st: 'card', dir: 'a', line: l, g: 'kart', label: `Kart ${L(l)} Alt`, p: 1 - p, lift: b0 - p }); }
    for (const [key, lam] of [['h', lh], ['a', la]]) for (const x of pl[key]) {
      if (x.ps < 0.5) continue;
      cand.push({ t: 'p', kind: 'gol', side: key, pid: x.id, q: x.q, g: 'oyuncu', label: `${x.n} gol atar`, p: 1 - Math.exp(-lam * x.q), lift: 0.05 });
      cand.push({ t: 'p', kind: 'ga', side: key, pid: x.id, g: 'oyuncu', label: `${x.n} gol veya asist`, p: 1 - Math.exp(-(lam * x.q + x.la)), lift: 0.03 });
      cand.push({ t: 'p', kind: 'sut2', side: key, pid: x.id, g: 'oyuncu-şut', label: `${x.n} 1,5 üst şut`, p: poisAtLeast(x.sh, 2), lift: 0 });
      cand.push({ t: 'p', kind: 'isb1', side: key, pid: x.id, g: 'oyuncu-şut', label: `${x.n} isabetli şut 0,5 üst`, p: poisAtLeast(x.sot, 1), lift: 0 });
    }
    // piyasa oranı ile karşılaştırma
    const od = f.odds || null;
    if (od) for (const cnd of cand) {
      if (cnd.t !== 's') continue;
      const mo = cnd.k === 'ms1' ? od.h : cnd.k === 'msx' ? od.d : cnd.k === 'ms2' ? od.a : (od.line != null && cnd.k === `ust${od.line * 10}`) ? od.over : (od.line != null && cnd.k === `alt${od.line * 10}`) ? od.under : null;
      if (mo) { cnd.mo = mo; cnd.val = r3(cnd.p * mo - 1); }
    }
    // seçim: 2 güvenli (yüksek olasılık) + 3 öne çıkan (bu maça özgü sapma) + 1 oyuncu
    const top = [], seen = new Set();
    const take = (x, tag) => { top.push({ ...x, tag }); seen.add(x.g); };
    const nonP = cand.filter(x => x.t !== 'p');
    for (const x of nonP.filter(x => x.p >= 0.68 && x.p <= 0.84 && x.lift >= 0.02).sort((a, b) => b.p - a.p)) { if (seen.has(x.g)) continue; take(x, 'güvenli'); if (top.length >= 2) break; }
    for (const x of nonP.filter(x => x.p >= 0.5 && x.p <= 0.76).sort((a, b) => b.lift - a.lift)) { if (seen.has(x.g)) continue; take(x, 'öne çıkan'); if (top.length >= 5) break; }
    if (top.length < 3) for (const x of nonP.filter(x => x.p >= 0.6 && x.p <= 0.84).sort((a, b) => b.p - a.p)) { if (seen.has(x.g)) continue; take(x, 'güvenli'); if (top.length >= 4) break; }
    const bestP = cand.filter(x => x.t === 'p' && x.p >= 0.5 && x.p <= 0.84).sort((a, b) => b.p - a.p)[0];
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
    notes.push(`İlk yarıda gol görülen maç oranı: ${H.name} %${Math.round(hd.agg.h05 * 100)}, ${A.name} %${Math.round(ad.agg.h05 * 100)}. Model gollerin %${Math.round(g0.s * 100)} kadarını ilk yarıda bekliyor.`);
    for (const [key, t] of [['h', H], ['a', A]]) {
      const si = sideInfo[key]; const outs = si.list.filter(x => x.k === 'sakat' || x.k === 'cezalı');
      if (!outs.length) continue;
      const imp = outs.filter(x => x.imp > 0.03).slice(0, 3).map(x => `${x.n} (${x.note})`).join(', ');
      const eff = Math.round((1 - si.attF) * 100);
      notes.push(`${t.name} — ${outs.length} eksik${imp ? ': öne çıkanlar ' + imp : ''}.${eff >= 2 ? ` Gol beklentisi bu yüzden yaklaşık %${eff} düşürüldü.` : ''}`);
    }
    if (f.ref && refF !== 1) notes.push(`Hakem ${f.ref}: kart ortalaması lig ortalamasının ${refF > 1 ? 'üstünde' : 'altında'} (katsayı ${L(r2(refF))}).`);

    const fx = {
      id: f.id, lg: lg.id, date: f.date, venue: f.venue || null, ref: f.ref || null,
      home: { id: H.id, n: H.name, s: H.abbr, logo: H.logo }, away: { id: A.id, n: A.name, s: A.abbr, logo: A.logo },
      m, base: { lh: r3(g0.lh), la: r3(g0.la) }, cnt, odds: od,
      abs: { h: sideInfo.h.list, a: sideInfo.a.list }, pl,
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
    return { ...s, n: t?.name, logo: t?.logo, form: td?.agg.form, gfA: td?.agg.gf, gaA: td?.agg.ga, o25: td?.agg.o25, btts: td?.agg.btts, cor: td?.agg.cor, cards: td?.agg.cards, h05: td?.agg.h05, att: r2(fit.goals.att[s.id]), def: r2(fit.goals.def[s.id]) };
  });
  await writeFile(path.join(OUT, 'lig', `${lg.id}.json`), JSON.stringify({ id: lg.id, name: lg.name, country: lg.country, euro: !!lg.euro, avg: { h: r2(fit.goals.H), a: r2(fit.goals.A), s: r2(fit.s), cor: r2(fit.cor.H + fit.cor.A), cards: r2(fit.cards.H + fit.cards.A) }, table, absAt: c.absencesAt }));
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
      id: t.id, n: t.name, logo: t.logo, lg: leagueOf.get(t.id) || lg.id, euro: !!lg.euro, st, stEu, agg: td.agg, aggH: td.aggH, aggA: td.aggA, rows: td.rows,
      players: td.players.map(p => ({ id: p.id, n: p.name, pos: p.pos, no: p.no, age: p.age, apps: p.apps, st: p.st, min: p.min, g: p.g, a: p.a, sh: p.sh, sot: p.sot, fc: p.fc, fs: p.fs, yc: p.yc, rc: p.rc, sv: p.sv, l5: p.log.slice(0, 5) })),
      abs, next,
      att: r2(fit.goals.att[t.id]), def: r2(fit.goals.def[t.id]),
    }));
  }
  meta.leagues.push({ id: lg.id, name: lg.name, country: lg.country, short: lg.short, euro: !!lg.euro, teams: c.teams.map(t => ({ id: t.id, n: t.name, logo: t.logo })).sort((a, b) => a.n.localeCompare(b.n, 'tr')), fixtures: fixturesOut.length, absAt: c.absencesAt, fetchedAt: c.fetchedAt });
}

for (const lg of LEAGUES) {
  const c = loadLeague(lg.id);
  const events = Object.values(c.events).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of events) { e.t = +new Date(e.date); finishedById.set(e.id, e); globalEv.set(e.id, e); }
  for (const t of c.teams) leagueOf.set(t.id, lg.id);
  await runComp(lg, c, { events });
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

// ---- kuponlar (farklı maçlardan, bağımsız kabul edilir) -------------------------
allFixtures.sort((a, b) => a.date.localeCompare(b.date));
const first = allFixtures.length ? +new Date(allFixtures[0].date) : NOW;
const near = allFixtures.filter(f => +new Date(f.date) <= first + 4.5 * 86400e3);
const legOf = (f, x) => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, label: x.label, p: x.p, t: x.t, k: x.k, g: x.g, tag: x.tag, st: x.st, dir: x.dir, line: x.line, kind: x.kind, side: x.side, pid: x.pid, q: x.q, mo: x.mo || null });
const pickFrom = (filter, sort) => {
  const per = [];
  for (const f of near) { const xs = f.top.filter(filter); if (xs.length) per.push(legOf(f, xs.sort(sort)[0])); }
  return per.sort((a, b) => b.p - a.p);
};
const byP = (a, b) => b.p - a.p;
const mk = (id, name, desc, legs) => legs.length >= 2 ? { id, name, desc, legs, p: r3(legs.reduce((s, l) => s * l.p, 1)) } : null;
const strong = pickFrom(x => x.tag === 'güvenli', byP);
const coupons = [
  mk('ikili', 'Sağlam İkili', 'Olasılığı en yüksek iki seçim', strong.slice(0, 2)),
  mk('uclu', 'Başkanın Üçlüsü', 'Olasılığı en yüksek üç seçim', strong.slice(0, 3)),
  mk('dortlu', 'Dengeli Dörtlü', 'Maça özgü öne çıkan dört seçim, daha yüksek oran', pickFrom(x => x.tag === 'öne çıkan' && x.p >= 0.55, byP).slice(0, 4)),
  mk('gol', 'Gol Kuponu', 'Alt/üst ve karşılıklı gol seçimleri', pickFrom(x => ['au', 'kg', 'evau', 'depau'].includes(x.g), byP).slice(0, 3)),
  mk('yari', 'İlk Yarı Kuponu', 'İlk yarı ve yarı marketleri', pickFrom(x => ['iy', 'iyau', '2y', '2yau', 'cokgol', 'iyms', 'yarigol', 'iykg'].includes(x.g), byP).slice(0, 3)),
  mk('oyuncu', 'Oyuncu Kuponu', 'Oyuncu şut ve gol katkısı seçimleri', pickFrom(x => x.t === 'p', byP).slice(0, 3)),
  mk('golcu', 'Golcü Kuponu', 'Gol atma olasılığı en yüksek üç oyuncu', near.filter(f => f.scorer).map(f => legOf(f, f.scorer)).sort(byP).slice(0, 3)),
  mk('kornerkart', 'Korner – Kart Kuponu', 'Korner ve kart çizgileri', pickFrom(x => x.t === 'c', byP).slice(0, 3)),
].filter(Boolean);
// sürpriz: maç sonucu tarafında modelin piyasadan/tabandan ayrıştığı orta-düşük olasılıklar
{
  const sur = [];
  for (const f of near) {
    const o = [['ms1', f.pr.ms1], ['msx', f.pr.msx], ['ms2', f.pr.ms2]].filter(x => x[1] >= 0.3 && x[1] <= 0.5).sort((a, b) => b[1] - a[1])[0];
    if (o) sur.push({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, label: labelOf(o[0]), p: o[1], t: 's', k: o[0], g: 'ms' });
  }
  const c3 = mk('surpriz', 'Sürpriz Kupon', 'Düşük olasılık, yüksek oran: üç maç sonucu', sur.sort(byP).slice(0, 3));
  if (c3) coupons.push(c3);
}
const bankolar = strong.filter(l => l.p >= 0.7).slice(0, 8);
const macIci = near.flatMap(f => f.smc.slice(0, 1).map(s => ({ fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, lg: f.lg, legs: s.legs, p: s.p }))).sort(byP).slice(0, 8);

// ---- tahmin geçmişini notla ---------------------------------------------------
function grade(pk, e) {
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
  const h = history[id], e = finishedById.get(id);
  if (!e) { if (NOW - +new Date(h.date) > 21 * 86400e3) delete history[id]; continue; }
  h.score = `${e.home.score}-${e.away.score}`; h.ht = `${e.home.ht}-${e.away.ht}`;
  for (const pk of h.picks) { const g = grade(pk, e); pk.won = g == null ? null : !!g; }
  graded.push(h);
}
graded.sort((a, b) => b.date.localeCompare(a.date));
const gp = graded.flatMap(h => h.picks.filter(p => p.won != null));
const gecmis = { n: graded.length, picks: gp.length, won: gp.filter(p => p.won).length, expected: r2(gp.reduce((s, p) => s + p.p, 0)), list: graded.slice(0, 80) };
await writeFile(path.join(ROOT, 'cache', 'history.json'), JSON.stringify(history));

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
await writeFile(path.join(OUT, 'fikstur.json'), JSON.stringify({ at: meta.updatedAt, fixtures: allFixtures, bankolar, coupons, macIci }));
await writeFile(path.join(OUT, 'karne.json'), JSON.stringify(karne));
await writeFile(path.join(OUT, 'gecmis.json'), JSON.stringify(gecmis));
console.log(`Yazıldı: ${allFixtures.length} maç tahmini, ${coupons.length} kupon, ${bankolar.length} banko, geçmiş ${gecmis.n} maç`);
