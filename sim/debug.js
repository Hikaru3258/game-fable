// 1ランを追跡表示するデバッグ用: node sim/debug.js <seed> <diff> <element> [fromTurn]
'use strict';
const path = require('path');
['core', 'cards', 'enemies', 'relics', 'combat', 'run', 'text'].forEach(f => require(path.join(__dirname, '..', 'js', f + '.js')));
const G = globalThis.G, bot = require('./bot.js');
const [seed, diff, element, fromTurn] = process.argv.slice(2);
const run = G.newRun({ seed, diff, element });
const o = { rng: { s: G.hashSeed('bot' + seed) }, pick: 'smart' };
let steps = 0;
while (run.phase !== 'victory' && run.phase !== 'defeat' && steps++ < 30000) {
  const c = run.combat;
  if (run.phase === 'combat' && c.turn > 40) break;
  const a = bot.decide(run, o);
  if (run.phase === 'combat' && c.turn >= (+fromTurn || 1e9)) {
    const s = u => Object.keys(u.st).map(k => k + u.st[k]).join(',');
    if (a.t === 'end') console.log(`T${c.turn} END  p ${c.p.hp}/${c.p.maxHp} blk${c.p.block} [${s(c.p)}] | ` + c.enemies.map(e => `${e.id} ${e.hp} blk${e.block} [${s(e)}] -> ${e.move}`).join(' | '));
    else console.log(`   play ${G.cardName(c.hand[a.i])} E${c.energy} hand:${c.hand.map(G.cardName).join(',')}`);
  }
  if (!G.act(run, a)) { console.log('ILLEGAL', a); break; }
}
console.log(run.phase, 'act', run.act, 'floor', run.floor, 'hp', run.hp, 'deck', run.deck.map(G.cardName).join(','), 'relics', run.relics.join(','));
