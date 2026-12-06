/* bot-explore.js — 探索の自動操作。毎歩、現在地から幅優先探索 (氷の滑りも再現) で目標までの道を引き直す。
   目標の優先度: 宝箱・祭壇・スイッチ・鍵の扉 > 通常の敵 > 強敵 (HPに余裕があるとき) > 階の主 > 階段。
   HP が減ったら未使用の泉へ。敵には、背を向けていれば背後のマスへ回り込んでから当たる (先制狙い)。 */
'use strict';
const G = globalThis.G;
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

function k(x, y) { return x + ',' + y; }

/** 1回の移動の到着点 (氷は滑る)。敵に当たる・通れないなら null */
function moveFrom(run, x, y, d, blocked) {
  let nx = x + DX[d], ny = y + DY[d];
  if (blocked.has(k(nx, ny)) || !G.worldPassable(run, nx, ny)) return null;
  while (G.tileAt(run, nx, ny) === '=') {
    const sx = nx + DX[d], sy = ny + DY[d];
    if (blocked.has(k(sx, sy)) || !G.worldPassable(run, sx, sy)) break;
    nx = sx; ny = sy;
  }
  return [nx, ny];
}

/** 幅優先探索: 各到達点への最初の一手と距離 */
function bfs(run, blocked) {
  const w = run.world, start = k(w.x, w.y), info = new Map([[start, { d: 0, first: -1 }]]), q = [[w.x, w.y]];
  for (let qi = 0; qi < q.length; qi++) {
    const [x, y] = q[qi], cur = info.get(k(x, y));
    for (let d = 0; d < 4; d++) {
      const p = moveFrom(run, x, y, d, blocked);
      if (!p) continue;
      const key = k(p[0], p[1]);
      if (info.has(key)) continue;
      info.set(key, { d: cur.d + 1, first: cur.first < 0 ? d : cur.first });
      q.push(p);
    }
  }
  return info;
}

function mobsBlocked(run, exceptKey, avoidNear) {
  const S = G.worldState(run), set = new Set();
  Object.keys(S.mobs).forEach(function (key) {
    const m = S.mobs[key];
    if (S.gone[key] || key === exceptKey) return;
    set.add(k(m.x, m.y));
    if (avoidNear) for (let d = 0; d < 4; d++) set.add(k(m.x + DX[d], m.y + DY[d]));
  });
  return set;
}

/** 目標マス群のどれかへ向かう最初の一手。目標は「そこに立つ」マス */
function stepTo(run, goals, exceptKey) {
  for (const avoid of [true, false]) {
    const blocked = mobsBlocked(run, exceptKey, avoid);
    goals.forEach(function (g) { blocked.delete(g); });
    const info = bfs(run, blocked);
    let best = null;
    goals.forEach(function (g) { const v = info.get(g); if (v && v.first >= 0 && (!best || v.d < best.d)) best = v; });
    if (best) return best;
  }
  return null;
}

function adjacentStands(run, x, y) {
  const out = [];
  for (let d = 0; d < 4; d++) {
    const sx = x + DX[d], sy = y + DY[d];
    if (G.worldPassable(run, sx, sy)) out.push({ x: sx, y: sy, face: (d + 2) % 4 });
  }
  return out;
}

function dirTo(fx, fy, tx, ty) {
  for (let d = 0; d < 4; d++) if (fx + DX[d] === tx && fy + DY[d] === ty) return d;
  return -1;
}

function canUpgrade(run) { return run.deck.some(function (c) { return !c.up && G.CARDS[c.id].up; }); }

/** 調べたい物の一覧 [{x,y,v}] */
function interactTargets(run, mem) {
  const mi = G.mapInfo(run.world.map), S = G.worldState(run), w = run.world, out = [];
  const hp = run.hp / run.maxHp;
  mi.ents.forEach(function (e) {
    const t = e.def.t, used = S.used[e.key];
    if (t === 'chest' && !used) out.push({ x: e.x, y: e.y, v: 10 });
    else if (t === 'altar' && !used) out.push({ x: e.x, y: e.y, v: 6 });
    else if (t === 'switch' && !w.flags[mi.id + ':gate']) out.push({ x: e.x, y: e.y, v: 9 });
    else if (t === 'anvil' && !used && canUpgrade(run)) out.push({ x: e.x, y: e.y, v: 5 });
    else if (t === 'merchant' && !mem.shopped[mi.id + e.key] && run.gold >= 70) out.push({ x: e.x, y: e.y, v: 5, shop: mi.id + e.key });
    else if (t === 'spring' && !used && (hp < 0.55 || mem.wantBoss)) out.push({ x: e.x, y: e.y, v: hp < 0.55 ? 20 : 8 });
  });
  if (w.keys > 0) {
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
      if (mi.tiles[y][x] === '+' && !w.flags[mi.id + ':door:' + x + ',' + y]) out.push({ x: x, y: y, v: 9 });
    }
  }
  return out;
}

function mobTargets(run, mem) {
  const S = G.worldState(run), hp = run.hp / run.maxHp, out = [];
  Object.keys(S.mobs).forEach(function (key) {
    const m = S.mobs[key];
    if (S.gone[key]) return;
    if (m.pool === 'boss') { if (mem.wantBoss) out.push({ key: key, m: m, v: 4 }); return; }
    // 追ってくる敵が近いなら、逃げ回るより迎え撃つ (人間もそうする。逃げ続けると延々追いかけっこになる)
    const near = Math.abs(m.x - run.world.x) + Math.abs(m.y - run.world.y) <= 3;
    if (m.alert && near) { out.push({ key: key, m: m, v: 30 }); return; }
    if (m.pool === 'elite') { if (hp > 0.7) out.push({ key: key, m: m, v: 5 }); return; }
    if (hp > 0.4 || mem.desperate) out.push({ key: key, m: m, v: 7 });
  });
  return out;
}

function exploreAction(run, opts) {
  const mem = opts.mem, w = run.world, mi = G.mapInfo(w.map);
  if (mem.map !== w.map) { mem.map = w.map; mem.wantBoss = false; mem.patience = {}; }
  mem.mapSteps[w.map] = (mem.mapSteps[w.map] || 0) + 1;
  // 1) 向いている物が欲しい物なら調べる
  const f = G.facing(run);
  if (f) {
    const S = G.worldState(run);
    const want = f.k === 'door' ? w.keys > 0
      : f.k === 'chest' || f.k === 'altar' ? !S.used[f.ent.key]
        : f.k === 'switch' ? !w.flags[mi.id + ':gate']
          : f.k === 'anvil' ? !S.used[f.ent.key] && canUpgrade(run)
            : f.k === 'merchant' ? !mem.shopped[mi.id + f.ent.key] && run.gold >= 70
              : f.k === 'spring' ? !S.used[f.ent.key] && (run.hp / run.maxHp < 0.55 || mem.wantBoss) : false;
    if (want) {
      if (f.k === 'merchant') mem.shopped[mi.id + f.ent.key] = 1;
      return { t: 'act' };
    }
  }
  // 2) 候補を集めて、近さと価値で選ぶ
  const items = interactTargets(run, mem), mobs = mobTargets(run, mem);
  const plans = [];
  items.forEach(function (it) {
    const stands = adjacentStands(run, it.x, it.y);
    stands.forEach(function (s) {
      if (s.x === w.x && s.y === w.y) plans.push({ v: it.v + 100, first: s.face, d: 0 });   // もう隣: 向く
    });
    const st = stepTo(run, stands.map(function (s) { return k(s.x, s.y); }), null);
    if (st) plans.push({ v: it.v, first: st.first, d: st.d });
  });
  mobs.forEach(function (t) {
    const m = t.m;
    // 隣にいるなら: 向いていなければ向く。向いていれば、気づかれていない敵は「調べる」で先に殴る (先制)
    const dd = dirTo(w.x, w.y, m.x, m.y);
    if (dd >= 0) {
      if (w.dir !== dd) plans.push({ v: t.v + 100, first: dd, d: 0 });
      else plans.push({ v: t.v + 100, act: m.pool !== 'boss' && !m.alert, first: dd, d: 0 });
      return;
    }
    const st = stepTo(run, adjacentStands(run, m.x, m.y).map(function (s2) { return k(s2.x, s2.y); }), t.key) || stepTo(run, [k(m.x, m.y)], t.key);
    if (st) plans.push({ v: t.v, first: st.first, d: st.d });
  });
  // 主のほかに何もなければ主へ。主を倒したら階段へ
  if (!plans.length && !mem.wantBoss && !w.flags[mi.id + ':boss']) { mem.wantBoss = true; return exploreAction(run, opts); }
  if (w.flags[mi.id + ':boss'] && mi.def.next) {
    const goals = [];
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) if (mi.tiles[y][x] === '>') goals.push(k(x, y));
    const st = stepTo(run, goals, null);
    if (st && !plans.some(function (p) { return p.v >= 9; })) return { t: 'mv', d: st.first };
  }
  if (!plans.length && !mem.desperate) { mem.desperate = true; const r = exploreAction(run, opts); mem.desperate = false; return r; }
  if (!plans.length) return { t: 'mv', d: G.rint(opts.rng, 4) };
  plans.sort(function (a, b) { return (b.v - b.d * 0.35) - (a.v - a.d * 0.35); });
  return plans[0].act ? { t: 'act' } : { t: 'mv', d: plans[0].first };
}

function newMem() { return { shopped: {}, wantBoss: false, mapSteps: {}, patience: {} }; }

module.exports = { exploreAction: exploreAction, newMem: newMem };
