'use strict';
/* smoke-world.js — 探索の簡易動作確認 (でたらめに歩き、戦闘はとりあえずターン終了で進める) */
const path = require('path');
['core', 'cards', 'enemies', 'relics', 'combat', 'world', 'maps', 'run'].forEach(f => require(path.join(__dirname, '..', 'js', f + '.js')));
const G = globalThis.G;
const run = G.newRun({ seed: process.argv[2] || 'w1', diff: 'normal', element: 'fire' });
console.log(run.phase, run.world.map, run.world.x, run.world.y, 'mobs', Object.keys(G.worldState(run).mobs).length);
const r = { s: 5 };
let steps = 0;
const seen = {};
while (steps++ < 4000 && run.phase !== 'defeat' && run.phase !== 'victory') {
  const L = G.legal(run);
  seen[run.phase] = (seen[run.phase] || 0) + 1;
  let a = L[G.rint(r, L.length)];
  if (run.phase === 'combat') a = L.find(x => x.t === 'allout') || L.find(x => x.t === 'play') || L[L.length - 1];
  if (!G.act(run, a)) { console.log('illegal?', run.phase, a); break; }
}
console.log('after', steps, run.phase, run.world.map, run.world.x, run.world.y, 'hp', run.hp, 'stats', JSON.stringify(run.stats), JSON.stringify(seen));
