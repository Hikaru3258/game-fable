#!/usr/bin/env node
/* sim.js — bot による大量シミュレーション。
   使い方: node sim/sim.js [--n 1000] [--diff all|easy|normal|hard] [--pick smart|random|fuzz]
                           [--tag 名前] [--workers 9] [--budget 90] [--cards] [--quiet]
   出力: 勝率・属性別勝率・死因・クラッシュ/進行不能/不変条件違反・決定性検証。
        sim/results/<tag>.json に保存。 */
'use strict';
const path = require('path');
const fs = require('fs');
const { fork } = require('child_process');

const ROOT = path.join(__dirname, '..');
require('./load.js');
const G = globalThis.G;
const bot = require('./bot.js');
// 調整用: SIM_DIFF='{"normal":{"hpMul":2}}' で難易度の値を上書き (ワーカーにも環境変数で伝わる)
if (process.env.SIM_DIFF) { const o = JSON.parse(process.env.SIM_DIFF); Object.keys(o).forEach(function (k) { Object.assign(G.DIFF[k], o[k]); }); }

const ELEMENTS = ['fire', 'ice', 'storm', 'shadow'];
const MAX_STEPS = 80000, STALL_TURNS = 40, MAP_STEP_LIMIT = 6000;

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
}

function checkInvariants(run) {
  const bad = function (m) { return 'invariant: ' + m; };
  if (!Number.isInteger(run.hp) || run.hp < 0 || run.hp > run.maxHp) return bad('hp ' + run.hp + '/' + run.maxHp);
  if (!Number.isInteger(run.gold) || run.gold < 0) return bad('gold ' + run.gold);
  if (run.deck.length < 1) return bad('empty deck');
  const c = run.combat;
  if (c && run.phase === 'combat') {
    if (!Number.isInteger(c.energy) || c.energy < 0) return bad('energy ' + c.energy);
    if (c.hand.length > G.HAND_MAX) return bad('hand ' + c.hand.length);
    if (!Number.isInteger(c.p.hp) || !Number.isInteger(c.p.block) || c.p.block < 0) return bad('player hp/block');
    for (const e of c.enemies) {
      if (!Number.isInteger(e.hp) || e.hp < 0 || !Number.isInteger(e.block) || e.block < 0) return bad('enemy hp/block ' + e.id);
      for (const k in e.st) if (!Number.isInteger(e.st[k])) return bad('enemy status ' + k);
    }
    for (const k in c.p.st) if (!Number.isInteger(c.p.st[k])) return bad('player status ' + k);
    const uids = {};
    for (const pile of [c.draw, c.hand, c.discard, c.exhaust]) for (const x of pile) { if (uids[x.uid]) return bad('duplicate card uid'); uids[x.uid] = 1; }
  }
  return null;
}

/** 進み具合の目安 (倒した敵シンボルの数)。カードのリフト計算で「その時点まで生き残った」を数えるのに使う */
function progress(run) {
  let n = 0;
  Object.keys(run.world.maps).forEach(function (id) { n += Object.keys(run.world.maps[id].gone).length; });
  return Math.min(39, n);
}

function playOne(seed, diff, element, opts) {
  const rec = { seed: seed, diff: diff, element: element, result: null, act: 0, floor: 0, where: '', enc: '', err: '',
    maxTurn: 0, fights: [], deck: [], relics: [], acq: [], steps: 0 };
  let run;
  try {
    run = G.newRun({ seed: seed, diff: diff, element: element });
    const o = { rng: { s: G.hashSeed('bot' + seed) }, pick: opts.pick, budget: opts.budget, width: opts.width, weights: opts.weights,
      mem: bot.newMem(), retries: opts.retries || 0 };
    let fight = null;
    while (run.phase !== 'victory' && !(run.phase === 'defeat' && !(run.checkpoint && run.deaths < o.retries))) {
      if (++rec.steps > MAX_STEPS) { rec.result = 'stuck'; rec.err = 'step limit in phase ' + run.phase; break; }
      if (!G.legal(run).length) { rec.result = 'stuck'; rec.err = 'no legal action in phase ' + run.phase; break; }
      if (run.phase === 'explore' && (o.mem.mapSteps[run.world.map] || 0) > MAP_STEP_LIMIT) { rec.result = 'stuck'; rec.err = 'wandering on ' + run.world.map + ' at ' + run.world.x + ',' + run.world.y; break; }
      if (run.phase === 'combat') {
        const c = run.combat;
        if (!fight || fight.c !== c) fight = { c: c, enc: c.enemies.map(function (e) { return e.id; }).join('+'), kind: c.kind, hp0: c.p.hp, act: run.act };
        if (c.turn > rec.maxTurn) rec.maxTurn = c.turn;
        if (c.turn > STALL_TURNS) { rec.result = 'stuck'; rec.err = 'combat stalled vs ' + fight.enc; break; }
      }
      // fuzz: 合法手から完全に無作為に選ぶ (bot が通らない変な状態を踏ませてクラッシュを探す)
      const a = opts.pick === 'fuzz' && run.phase !== 'explore' ? G.pick(o.rng, G.legal(run)) : bot.decide(run, o);
      const had = {}, nRel = run.relics.length;
      run.deck.forEach(function (c) { had[c.uid] = 1; });
      const before = fight && run.phase === 'combat' ? fight : null;
      if (!a || !G.act(run, a)) { rec.result = 'crash'; rec.err = 'illegal action ' + JSON.stringify(a) + ' in ' + run.phase; break; }
      if (before && run.phase !== 'combat') {
        rec.fights.push({ enc: before.enc, kind: before.kind, act: before.act, lost: before.hp0 - run.hp, turns: before.c.turn, died: run.phase === 'defeat' });
        fight = null;
      }
      const prog = progress(run);
      run.deck.forEach(function (c) { if (!had[c.uid]) rec.acq.push([c.id, prog]); });
      if (run.relics.length > nRel) run.relics.slice(nRel).forEach(function (id) { rec.acq.push([id, prog]); });
      const inv = checkInvariants(run);
      if (inv) { rec.result = 'crash'; rec.err = inv; break; }
    }
    if (!rec.result) rec.result = run.phase === 'victory' ? 'win' : 'lose';
    if (rec.result === 'lose' && rec.fights.length) { const f = rec.fights[rec.fights.length - 1]; rec.where = f.kind; rec.enc = f.enc; }
    // 決定性検証: 行動ログを再生して同じ結果になるか
    if (opts.verify && (rec.result === 'win' || rec.result === 'lose')) {
      const again = G.replay(seed, diff, element, run.log);
      const sig = function (r) { return JSON.stringify([r.phase, r.hp, r.maxHp, r.gold, r.world, r.deck, r.relics, r.rng, r.deaths]); };
      rec.replayOk = sig(again) === sig(run);
      // セーブ/ロード検証: JSON往復しても同じ状態か
      rec.saveOk = JSON.stringify(JSON.parse(JSON.stringify(run))) === JSON.stringify(run);
    }
  } catch (e) {
    rec.result = 'crash'; rec.err = String(e && e.stack || e).split('\n').slice(0, 3).join(' | ');
  }
  if (run) {
    rec.act = run.act; rec.floor = progress(run); rec.hp = run.hp; rec.deaths = run.deaths; rec.stats = run.stats;
    rec.deck = run.deck.map(function (c) { return c.id; });
    rec.relics = run.relics.slice();
  }
  return rec;
}

// ---------------- ワーカー ----------------
if (process.argv[2] === '__worker') {
  process.on('message', function (job) {
    const out = [];
    for (let i = job.from; i < job.to; i++) {
      if (process.env.SIM_TRACE) process.stderr.write('S ' + job.diff + ' ' + job.prefix + '-' + i + ' ' + Date.now() + '\n');
      out.push(playOne(job.prefix + '-' + i, job.diff, ELEMENTS[i % 4], Object.assign({ verify: i % 10 === 0 }, job.opts)));
    }
    process.send(out, function () { process.exit(0); });
  });
  return;
}

// ---------------- 集計 ----------------
function pct(a, b) { return b ? (100 * a / b).toFixed(1) + '%' : '-'; }

function aggregate(recs) {
  const n = recs.length, A = { n: n, win: 0, lose: 0, crash: 0, stuck: 0, byEl: {}, deathAct: [0, 0, 0], deathKind: {}, deathEnc: {},
    noDeathWin: 0, deaths: 0, stat: {}, enc: {}, cards: {}, relics: {}, replayChecked: 0, replayBad: 0, saveBad: 0, maxTurn: 0, errors: [], avgFloor: 0, avgDeck: 0 };
  // 生存バイアスと属性差を除いたリフト: 「入手時点まで生き残った同属性ラン」の勝率を基準にする
  const reach = {}, winsEl = {};
  recs.forEach(function (r) {
    const a = reach[r.element] = reach[r.element] || new Array(40).fill(0);
    const top = r.result === 'win' ? 39 : r.floor;
    for (let f = 0; f <= top && f < 40; f++) a[f]++;
    if (r.result === 'win') winsEl[r.element] = (winsEl[r.element] || 0) + 1;
  });
  A.adj = {};
  recs.forEach(function (r) {
    const seen = {};
    r.acq.forEach(function (q) {
      if (seen[q[0]]) return; seen[q[0]] = 1;
      const base = (winsEl[r.element] || 0) / reach[r.element][Math.min(39, q[1])];
      const c = A.adj[q[0]] = A.adj[q[0]] || { n: 0, sum: 0 };
      c.n++; c.sum += (r.result === 'win' ? 1 : 0) - base;
    });
  });
  recs.forEach(function (r) {
    A[r.result]++;
    if (r.result === 'win' && !r.deaths) A.noDeathWin++;
    A.deaths += r.deaths || 0;
    if (r.stats) ['pre', 'ambush', 'breaks', 'allouts', 'maxCombo', 'bestHit', 'steps', 'battles', 'elites', 'bosses'].forEach(function (k) { A.stat[k] = (A.stat[k] || 0) + (r.stats[k] || 0) / n; });
    const el = A.byEl[r.element] = A.byEl[r.element] || { n: 0, win: 0 };
    el.n++; if (r.result === 'win') el.win++;
    A.avgFloor += r.floor / n; A.avgDeck += r.deck.length / n;
    if (r.maxTurn > A.maxTurn) A.maxTurn = r.maxTurn;
    if (r.result === 'lose') {
      A.deathAct[r.act]++;
      A.deathKind[r.where] = (A.deathKind[r.where] || 0) + 1;
      A.deathEnc[r.enc] = (A.deathEnc[r.enc] || 0) + 1;
    }
    if (r.result === 'crash' || r.result === 'stuck') A.errors.push({ seed: r.seed, diff: r.diff, element: r.element, result: r.result, err: r.err });
    if (r.replayOk !== undefined) { A.replayChecked++; if (!r.replayOk) A.replayBad++; if (!r.saveOk) A.saveBad++; }
    r.fights.forEach(function (f) {
      const e = A.enc[f.enc] = A.enc[f.enc] || { n: 0, lost: 0, turns: 0, died: 0, kind: f.kind, act: f.act };
      e.n++; e.lost += f.lost; e.turns += f.turns; if (f.died) e.died++;
    });
    const seen = {};
    r.deck.forEach(function (id) { if (!seen[id]) { seen[id] = 1; const c = A.cards[id] = A.cards[id] || { n: 0, win: 0 }; c.n++; if (r.result === 'win') c.win++; } });
    r.relics.forEach(function (id) { const c = A.relics[id] = A.relics[id] || { n: 0, win: 0 }; c.n++; if (r.result === 'win') c.win++; });
  });
  return A;
}

function printSummary(diff, A, showCards) {
  const L = [];
  L.push('=== ' + diff + '  (n=' + A.n + ') ===');
  L.push('一度も倒れずクリア ' + pct(A.noDeathWin, A.n) + '   やり直し込みクリア ' + pct(A.win, A.n) + '   平均やり直し ' + (A.deaths / A.n).toFixed(2));
  L.push('1回あたり平均: ' + Object.keys(A.stat).map(function (k) { return k + ' ' + A.stat[k].toFixed(1); }).join('  '));
  L.push('勝率 ' + pct(A.win, A.n) + '   クラッシュ ' + A.crash + '   進行不能 ' + A.stuck + '   最長戦闘 ' + A.maxTurn + 'T'
    + '   リプレイ不一致 ' + A.replayBad + '/' + A.replayChecked + '   セーブ往復不一致 ' + A.saveBad);
  L.push('属性別: ' + Object.keys(A.byEl).map(function (k) { return k + ' ' + pct(A.byEl[k].win, A.byEl[k].n); }).join('  ')
    + '   平均到達階 ' + A.avgFloor.toFixed(1) + '  平均デッキ ' + A.avgDeck.toFixed(1));
  L.push('敗北した層: 1層 ' + A.deathAct[0] + ' / 2層 ' + A.deathAct[1] + ' / 3層 ' + A.deathAct[2]
    + '   種別: ' + Object.keys(A.deathKind).map(function (k) { return k + ' ' + A.deathKind[k]; }).join(' '));
  const encs = Object.keys(A.enc).map(function (k) { return Object.assign({ k: k }, A.enc[k]); });
  encs.sort(function (a, b) { return a.act - b.act || b.lost / b.n - a.lost / a.n; });
  L.push('遭遇別 (層 種別 回数 平均被ダメ 平均T 死亡率):');
  encs.forEach(function (e) {
    L.push('  ' + (e.act + 1) + ' ' + e.kind.padEnd(6) + ' ' + e.k.padEnd(28) + String(e.n).padStart(5) + (e.lost / e.n).toFixed(1).padStart(7)
      + (e.turns / e.n).toFixed(1).padStart(6) + pct(e.died, e.n).padStart(8));
  });
  if (showCards) {
    const base = A.win / A.n;
    const rows = Object.keys(A.adj).filter(function (id) { return G.CARDS[id] && G.CARDS[id].rar !== 's' && G.CARDS[id].rar !== 'x'; })
      .map(function (id) { const c = A.adj[id]; return { id: id, n: c.n, lift: 100 * c.sum / c.n }; });
    rows.sort(function (a, b) { return b.lift - a.lift; });
    L.push('カード別 勝率リフト (入手ランの勝率 − 入手時点まで生存した同属性ランの勝率, 単位pt):');
    rows.forEach(function (r) { const d = G.CARDS[r.id]; L.push('  ' + (d.name + '(' + r.id + ')').padEnd(26) + d.el.padEnd(7) + d.rar + String(r.n).padStart(6) + r.lift.toFixed(1).padStart(7)); });
    const rr = Object.keys(A.adj).filter(function (id) { return G.RELICS[id]; }).map(function (id) { const c = A.adj[id]; return { id: id, n: c.n, lift: 100 * c.sum / c.n }; });
    rr.sort(function (a, b) { return b.lift - a.lift; });
    L.push('レリック別 リフト: ' + rr.map(function (r) { return r.id + ' ' + r.lift.toFixed(0) + '(' + r.n + ')'; }).join('  '));
  }
  if (A.errors.length) { L.push('エラー (先頭10件):'); A.errors.slice(0, 10).forEach(function (e) { L.push('  ' + JSON.stringify(e)); }); }
  return L.join('\n');
}

function runBatch(diff, n, opts, workers, prefix) {
  return new Promise(function (resolve, reject) {
    const recs = [], chunk = Math.ceil(n / workers);
    let pending = 0;
    for (let w = 0; w < workers; w++) {
      const from = w * chunk, to = Math.min(n, from + chunk);
      if (from >= to) break;
      pending++;
      const ch = fork(__filename, ['__worker']);
      ch.on('message', function (out) { out.forEach(function (r) { recs.push(r); }); });
      ch.on('exit', function (code) { if (code) reject(new Error('worker exit ' + code)); else if (--pending === 0) resolve(recs); });
      ch.send({ from: from, to: to, diff: diff, opts: opts, prefix: prefix });
    }
  });
}

async function main() {
  const n = parseInt(arg('n', '1000'), 10);
  const diffArg = arg('diff', 'all');
  const diffs = diffArg === 'all' ? ['easy', 'normal', 'hard'] : [diffArg];
  const tag = arg('tag', 'latest');
  const weightsFile = arg('weights', null);
  const opts = { retries: parseInt(arg('retries', '0'), 10), pick: arg('pick', 'smart'), budget: parseInt(arg('budget', '90'), 10), width: parseInt(arg('width', '2'), 10),
    weights: weightsFile ? JSON.parse(fs.readFileSync(weightsFile, 'utf8')) : null };
  const workers = parseInt(arg('workers', '9'), 10);
  const result = { tag: tag, n: n, opts: { pick: opts.pick, budget: opts.budget, width: opts.width }, date: new Date().toISOString(), diffs: {} };
  const t0 = Date.now();
  for (const d of diffs) {
    const recs = await runBatch(d, n, opts, workers, arg('prefix', 'SIM'));
    const A = aggregate(recs);
    result.diffs[d] = A;
    process.stdout.write(printSummary(d, A, !!arg('cards', false)) + '\n\n');
  }
  process.stdout.write('所要時間 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's\n');
  const dir = path.join(__dirname, 'results');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, tag + '.json'), JSON.stringify(result, null, 1));
}

if (require.main === module) main().catch(function (e) { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
module.exports = { playOne: playOne };
