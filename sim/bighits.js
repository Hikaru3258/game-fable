// 大ダメージの出現頻度を測る: node sim/bighits.js [n] [diff]
'use strict';
const path = require('path');
['core', 'cards', 'enemies', 'relics', 'combat', 'run'].forEach(f => require(path.join(__dirname, '..', 'js', f + '.js')));
const G = globalThis.G, bot = require('./bot.js');
const n = +(process.argv[2] || 300), diff = process.argv[3] || 'normal', EL = ['fire', 'ice', 'storm', 'shadow'];
let runs = 0, fights = 0, b30 = 0, b60 = 0, b100 = 0, best = 0, runsWith = 0, ultPlays = 0, ultDmg = 0;
G.logFx = true;
for (let i = 0; i < n; i++) {
  const run = G.newRun({ seed: 'BH' + i, diff, element: EL[i % 4] }), o = { rng: { s: i }, pick: 'smart' };
  let had = false, steps = 0;
  while (run.phase !== 'victory' && run.phase !== 'defeat' && steps++ < 30000) {
    const inC = run.phase === 'combat', c0 = run.combat;
    G.logFx = false;
    const a = bot.decide(run, o);   // bot の先読みが演出ログに混ざらないよう止める
    G.logFx = true; G.fxLog.length = 0;
    const ult = inC && a.t === 'play' && G.CARDS[c0.hand[a.i].id].ult;
    G.act(run, a);
    let sum = 0;
    G.fxLog.forEach(e => {
      if (e.t !== 'hit' || e.who === 0 || e.src !== 0) return;
      sum += e.n;
      if (e.n >= 30) { b30++; had = true; } if (e.n >= 60) b60++; if (e.n >= 100) b100++; if (e.n > best) best = e.n;
    });
    if (ult) { ultPlays++; ultDmg += sum; }
    if (inC && run.phase !== 'combat') fights++;
  }
  runs++; if (had) runsWith++;
}
console.log(`${diff} runs=${runs} fights=${fights} 30+=${b30} (${(b30 / fights).toFixed(2)}/戦) 60+=${b60} 100+=${b100} 最大=${best} 30+を1回以上見たラン=${(100 * runsWith / runs).toFixed(0)}% 奥義使用=${ultPlays} 奥義平均ダメ=${(ultDmg / Math.max(1, ultPlays)).toFixed(1)}`);
