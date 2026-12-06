/* bot.js — 自動プレイbot。
   戦闘: 1ターン内のカード使用順を探索 (上位K手のみ展開する深さ優先 + 静的評価)。
         複製側の乱数は付け替えるので、山札の順番を「のぞき見」しない。
   それ以外 (経路・報酬・店・イベント): ヒューリスティック。
   opts.pick = 'smart' | 'random'  (random はカード強度の統計を取るための無作為ピック) */
'use strict';
const G = globalThis.G;
const explore = require('./bot-explore.js');

const POWER_VALUE = { pyre: 5, dynamo: 11, frostAura: 4, permafrost: 18, energize: 26, sage: 15, tempest: 5,
  ember: 7, harmony: 2.5, darkPact: 5, ritual: 13, thorns: 3.5, str: 7, dex: 7, charge: 5,
  flow: 6, chainDraw: 9, comboGuard: 6, breaker: 8, alloutUp: 4,
  fervor: 8, flameAura: 6, blockCombo: 5, conduct: 4, overclock: 10, lifesteal: 5, miasma: 6 };

function st(u, k) { return u.st[k] || 0; }

function evalCombat(c) {
  const p = c.p;
  if (c.over === 'lose' || p.hp <= 0) return -1e7;
  if (c.over === 'win') return 1e6 + p.hp * 60 + p.maxHp * 30;
  const en = c.enemies.filter(function (e) { return e.hp > 0; });
  let incoming = 0, total = 0, score = 0;
  const press = 1 + Math.max(0, c.turn - 6) * 0.12;   // 長引くほど攻めを優先
  const bolt = st(p, 'charge');
  for (let i = 0; i < en.length; i++) {
    const e = en[i], it = G.intent(c, e);
    let burn = st(e, 'burn');
    // 燃焼は敵の行動前に発動する: これで倒せるなら攻撃は来ない
    const dies = burn >= e.hp;
    if (!dies) incoming += it.dmg * it.times;
    total += e.hp + e.block * 0.6;
    score -= (e.hp + e.block * 0.6) * (1 + 6 / (e.maxHp + 10)) * press;
    score -= 14;                                     // 生存している敵1体ごとのペナルティ
    score += Math.min(e.hp, burn * 1.8) * 0.85;
    const v = st(e, 'vuln'), w = st(e, 'weak');
    if (v > 1) score += 3 + 2.5 * Math.min(v - 1, 3);
    if (e.shMax && !e.broken) score += 3 * (e.shMax - e.sh) / e.shMax;   // シールドを削った分 (ブレイクが近い)
    if (e.broken) score += 5;
    if (w > 1) score += 2 + 2 * Math.min(w - 1, 3);
    score -= st(e, 'str') * 2.5;
    if (dies) score += 14 + e.hp;
  }
  score += Math.min(bolt * en.length, total) * 0.9;
  const endBlock = p.block + st(p, 'frostAura') + (c.relics.indexOf('frostring') >= 0 && p.block === 0 ? 5 : 0);
  const net = Math.max(0, incoming - endBlock) + st(p, 'burn');
  const effHp = p.hp - net;
  if (effHp <= 0) return -5e6 + effHp * 100 + score;
  const ratio = effHp / p.maxHp;
  score += effHp * (2.2 + 3.5 * (1 - ratio)) + p.maxHp * 2;
  if (incoming > 0 && st(p, 'thorns')) score += st(p, 'thorns') * 1.5;
  // 永続効果は残り戦闘時間に比例して価値がある
  const f = Math.max(0.25, Math.min(2.6, total / 45));
  for (const k in POWER_VALUE) { const n = st(p, k); if (n) score += POWER_VALUE[k] * n * f; }
  score += st(p, 'nextBlock') * 0.7 + st(p, 'nextEnergy') * 6 + st(p, 'dbl') * 5;
  const spare = Math.max(0, endBlock - incoming);
  score += Math.min(spare, 25) * (st(p, 'permafrost') ? 0.5 : 0.03);
  score -= c.discard.concat(c.draw).filter(function (x) { return x.id === 'wound' || x.id === 'daze'; }).length * 0.8;
  return score;
}

function combatMoves(c) {
  const out = [], seen = {};
  if (G.canAllOut(c)) out.push({ t: 'allout' });
  for (let i = 0; i < c.hand.length; i++) {
    if (!G.canPlay(c, i)) continue;
    const inst = c.hand[i], key = inst.id + '+' + inst.up;
    if (seen[key]) continue;
    seen[key] = 1;
    if (G.cardDef(inst).target) {
      const a = G.aliveEnemies(c);
      for (let k = 0; k < a.length; k++) out.push({ t: 'play', i: i, target: a[k].uid });
    } else out.push({ t: 'play', i: i });
  }
  return out;
}

function cloneCombat(c, salt) {
  const n = JSON.parse(JSON.stringify(c));
  n.rng.s = (n.rng.s ^ 0x5bd1e995 ^ (salt * 7919)) | 0;   // 本物の乱数列を見せない
  return n;
}

// 現在の状態からの最良スコアと最初の一手を返す
function search(c, budget, width) {
  let bestScore = evalCombat(c), bestMove = { t: 'end' };
  if (c.over) return { score: bestScore, move: bestMove };
  const moves = combatMoves(c), kids = [];
  for (let i = 0; i < moves.length && budget.n > 0; i++) {
    budget.n--;
    const n = cloneCombat(c, budget.n);
    const mv = moves[i];
    if (!(mv.t === 'allout' ? G.allOut(n) : G.playCard(n, mv.i, mv.target))) continue;
    kids.push({ move: moves[i], state: n, score: evalCombat(n) });
  }
  kids.sort(function (a, b) { return b.score - a.score; });
  for (let i = 0; i < kids.length; i++) {
    let s = kids[i].score;
    if (i < width && budget.n > 0 && !kids[i].state.over) s = Math.max(s, search(kids[i].state, budget, width).score);
    if (s > bestScore) { bestScore = s; bestMove = kids[i].move; }
  }
  return { score: bestScore, move: bestMove };
}

function combatAction(run, opts) {
  return search(run.combat, { n: opts.budget || 90 }, opts.width || 2).move;
}

// ---------- カード評価 (ピック用) ----------
function cardScore(run, def, opts) {
  if (opts.weights && opts.weights[def.id] != null) return opts.weights[def.id];
  let s = { c: 1.0, u: 1.35, r: 1.9, s: 0.3, x: -5 }[def.rar];
  const same = run.deck.filter(function (x) { return G.CARDS[x.id].el === def.el; }).length;
  if (def.el === run.element) s += 0.45;
  else if (def.el !== 'n' && same >= 2) s += 0.25;
  else if (def.el === 'n') s += 0.1;
  else s -= 0.1;
  const atk = run.deck.filter(function (x) { return G.CARDS[x.id].type === 'atk'; }).length;
  const skl = run.deck.filter(function (x) { return G.CARDS[x.id].type === 'skl'; }).length;
  if (def.type === 'atk' && atk > skl + 3) s -= 0.3;
  if (def.type === 'skl' && skl > atk + 3) s -= 0.3;
  if (def.type === 'pow') s += 0.15;
  const dup = run.deck.filter(function (x) { return x.id === def.id; }).length;
  if (dup >= 1 && def.type === 'pow') s -= 1.2;
  if (dup >= 2) s -= 0.5;
  return s;
}
function takeThreshold(run) {
  const n = run.deck.length;
  return n < 16 ? 0.6 : n < 22 ? 1.2 : n < 28 ? 1.6 : 2.1;
}

function eventFxValue(run, fx) {
  const h = run.hp / run.maxHp;
  let v = 0;
  fx.forEach(function (op) {
    switch (op[0]) {
      case 'gold': v += op[1] / 22; break;
      case 'hp': v += op[1] < 0 ? op[1] * (0.12 + (1 - h) * 0.5) : Math.min(op[1], run.maxHp - run.hp) * 0.15; break;
      case 'hpPct': v += Math.min(run.maxHp * op[1] / 100, run.maxHp - run.hp) * 0.15; break;
      case 'maxHp': v += op[1] * 0.3; break;
      case 'card': v += op[1] === 'rare' ? 1.6 : op[1] === 'element' ? 1.3 : 0.5; break;
      case 'relic': v += 4; break;
      case 'curse': v -= 3.5; break;
      case 'upgrade': v += op[1] * 1.2; break;
      case 'pick': v += op[1] === 'remove' ? 1.6 : op[1] === 'upgrade' ? 1.5 : 1.2; break;
      case 'removeBasic': v += op[1] * 1.3; break;
      case 'transform': v += op[1] * 0.5; break;
      case 'chance': v += (op[1] * eventFxValue(run, op[2]) + (100 - op[1]) * eventFxValue(run, op[3])) / 100; break;
      default: break;
    }
  });
  return v;
}

function pickAction(run, opts) {
  const idx = G.pickable(run), mode = run.pick.mode;
  let best = idx[0], bestV = -1e9;
  idx.forEach(function (i) {
    const inst = run.deck[i], d = G.CARDS[inst.id];
    let v;
    if (mode === 'remove') v = d.rar === 'x' ? 10 : inst.id === 'strike' ? 5 : inst.id === 'defend' ? 4 : -cardScore(run, d, opts);
    else v = cardScore(run, d, opts) + (d.rar === 's' ? -0.5 : 0);
    v += G.rnd(opts.rng) * 0.2;
    if (v > bestV) { bestV = v; best = i; }
  });
  return { t: 'pick', i: best };
}

/** 現在の局面で bot が選ぶ行動を返す */
function decide(run, opts) {
  const r = opts.rng;
  switch (run.phase) {
    case 'combat': return combatAction(run, opts);
    case 'explore': return explore.exploreAction(run, opts);
    case 'defeat': return run.deaths < (opts.retries || 0) ? { t: 'retry' } : null;
    case 'worldmap': return { t: 'travel', to: run.world.maps.b1 && run.flags && !run.flags.b1boss ? 'b1' : 'b1' };
    case 'victory': return { t: 'continue' };
    case 'reward': {
      const step = run.reward.steps[run.reward.i];
      if (step.k === 'summary') return { t: 'skip' };
      if (step.k === 'relic') return { t: 'take', i: G.rint(r, step.opts.length) };
      if (opts.pick === 'random') {
        if (G.rnd(r) < 0.15 || run.deck.length >= 30) return { t: 'skip' };
        return { t: 'take', i: G.rint(r, step.opts.length) };
      }
      let bi = -1, bv = takeThreshold(run);
      step.opts.forEach(function (inst, i) {
        const v = cardScore(run, G.CARDS[inst.id], opts) + (inst.up ? 0.2 : 0) + G.rnd(r) * 0.15;
        if (v > bv) { bv = v; bi = i; }
      });
      return bi < 0 ? { t: 'skip' } : { t: 'take', i: bi };
    }
    case 'event': {
      if (run.event.done) return { t: 'leave' };
      const E = G.eventDef(run);
      let bi = -1, bv = -1e9;
      E.opts.forEach(function (o, i) {
        if (!G.eventOptOk(run, o)) return;
        const v = eventFxValue(run, o.fx) + G.rnd(r) * 0.2;
        if (v > bv) { bv = v; bi = i; }
      });
      return { t: 'choose', i: bi };
    }
    case 'shop': {
      const sh = run.shop;
      for (let i = 0; i < sh.relics.length; i++) if (!sh.relics[i].sold && run.gold >= sh.relics[i].price) return { t: 'buy', k: 'relic', i: i };
      const junk = run.deck.some(function (c) { return c.id === 'strike' || c.id === 'defend' || c.id === 'curse'; });
      if (!sh.removed && junk && run.gold >= run.removeCost && G.pickable({ pick: { mode: 'remove' }, deck: run.deck }).length) return { t: 'buy', k: 'remove' };
      let bi = -1, bv = opts.pick === 'random' ? -1 : Math.max(1.5, takeThreshold(run));
      sh.cards.forEach(function (it, i) {
        if (it.sold || run.gold < it.price) return;
        const v = opts.pick === 'random' ? G.rnd(r) : cardScore(run, G.CARDS[it.inst.id], opts);
        if (v > bv) { bv = v; bi = i; }
      });
      if (bi >= 0 && run.deck.length < 30) return { t: 'buy', k: 'card', i: bi };
      return { t: 'leave' };
    }
    case 'pick': return pickAction(run, opts);
    default: return null;
  }
}

module.exports = { decide: decide, evalCombat: evalCombat, cardScore: cardScore, newMem: explore.newMem };
