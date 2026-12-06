#!/usr/bin/env node
/* maps.test.js — マップの検証: 全階で鍵・仕掛けを順に解けばボスと階段に届くか、
   宝箱・祭壇などに全て届くか、氷で抜け出せなくなる場所 (詰み) がないか。
   敵シンボルは倒せば消えるので通れるものとして扱う。 実行: node test/maps.test.js */
'use strict';
const path = require('path');
require('../sim/load.js');
const G = globalThis.G;
let failed = 0, passed = 0;
function ok(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL ' + msg); } }

function fakeRun(id) {
  return { world: { map: id, flags: {}, keys: 0, maps: { [id]: { mobs: {}, gone: {}, used: {} } } } };
}
// 1回の移動 (氷なら滑る) の到着点。動けなければ null
function moveFrom(run, x, y, d) {
  let nx = x + G.DX[d], ny = y + G.DY[d];
  if (!G.worldPassable(run, nx, ny)) return null;
  while (G.tileAt(run, nx, ny) === '=') {
    const sx = nx + G.DX[d], sy = ny + G.DY[d];
    if (!G.worldPassable(run, sx, sy)) break;
    nx = sx; ny = sy;
  }
  return [nx, ny];
}
function reach(run, sx, sy) {
  const seen = new Set([sx + ',' + sy]), q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.shift();
    for (let d = 0; d < 4; d++) {
      const p = moveFrom(run, x, y, d);
      if (p && !seen.has(p[0] + ',' + p[1])) { seen.add(p[0] + ',' + p[1]); q.push(p); }
    }
  }
  return seen;
}
function adjacentTo(set, x, y) {
  for (let d = 0; d < 4; d++) if (set.has((x + G.DX[d]) + ',' + (y + G.DY[d]))) return true;
  return false;
}

Object.keys(G.MAPS).forEach(id => {
  const mi = G.mapInfo(id), run = fakeRun(id), done = new Set();
  let R, changed = true;
  // 解ける順に鍵・スイッチを使っていく
  while (changed) {
    changed = false;
    R = reach(run, mi.start.x, mi.start.y);
    mi.ents.forEach(e => {
      if (done.has(e.key)) return;
      const t = e.def.t;
      const touch = t === 'mob' || t === 'tip' ? R.has(e.key) || adjacentTo(R, e.x, e.y) : adjacentTo(R, e.x, e.y);
      if (!touch) return;
      done.add(e.key); changed = true;
      if (t === 'chest' && e.def.item.key) run.world.keys++;
      if (t === 'switch') run.world.flags[id + ':gate'] = 1;
      if (t === 'mob' && e.def.pool === 'boss') run.world.flags[id + ':boss'] = 1;
    });
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
      // v6: 隠し壁・属性の仕掛けは「調べれば開く」(属性の力は持っている前提)
      const ch = mi.tiles[y][x];
      if ((ch === '*' || G.OBSTACLES[ch]) && adjacentTo(R, x, y)) {
        const k = id + (ch === '*' ? ':hid:' : ':obs:') + x + ',' + y;
        if (!run.world.flags[k]) { run.world.flags[k] = 1; changed = true; }
      }
      if (mi.tiles[y][x] === '+' && run.world.keys > 0 && !run.world.flags[id + ':door:' + x + ',' + y] && adjacentTo(R, x, y)) {
        run.world.keys--;
        const st = [[x, y]];
        while (st.length) {
          const [a, b] = st.pop();
          if (mi.tiles[b] && mi.tiles[b][a] === '+' && !run.world.flags[id + ':door:' + a + ',' + b]) {
            run.world.flags[id + ':door:' + a + ',' + b] = 1;
            for (let d = 0; d < 4; d++) st.push([a + G.DX[d], b + G.DY[d]]);
          }
        }
        changed = true;
      }
    }
  }
  mi.ents.forEach(e => ok(done.has(e.key), id + ': ' + e.def.t + ' "' + e.ch + '" at ' + e.key + ' に届かない'));
  // 下り階段
  if (mi.def.next) {
    let stairs = false;
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) if (mi.tiles[y][x] === '>' && R.has(x + ',' + y)) stairs = true;
    ok(stairs, id + ': 階段に届かない');
    ok(!!G.MAPS[mi.def.next], id + ': next のマップがない');
  }
  // 詰み: 到達できるどの場所からも入口へ戻れること (全ての仕掛けを解いた状態と、何もしていない状態の両方)
  [run, fakeRun(id)].forEach((rr, k) => {
    const all = reach(rr, mi.start.x, mi.start.y);
    let stuck = 0;
    all.forEach(p => {
      const [x, y] = p.split(',').map(Number);
      if (!reach(rr, x, y).has(mi.start.x + ',' + mi.start.y)) { stuck++; if (stuck <= 3) console.log('  stuck at', id, p, k ? '(初期)' : '(解放後)'); }
    });
    ok(stuck === 0, id + ': 戻れなくなる場所が ' + stuck + ' か所');
  });
  // 巡回路が通れる場所にあるか
  mi.ents.forEach(e => {
    if (e.def.t !== 'mob' || !e.def.path) return;
    e.def.path.forEach(p => ok(G.worldPassable(run, p[0], p[1]), id + ': 巡回点 ' + p + ' が壁'));
  });
  console.log(id, mi.def.name, mi.w + 'x' + mi.h, '実体', mi.ents.length, '到達', R.size);
});
console.log('\npassed ' + passed + ' / failed ' + failed);
process.exit(failed ? 1 : 0);
