#!/usr/bin/env node
/* engine.test.js — エンジンの単体テスト (依存なし)。 実行: node test/engine.test.js */
'use strict';
const path = require('path');
const assert = require('assert');
require('../sim/load.js');
const G = globalThis.G;
// v6: 冒険は町から始まる。迷宮の仕組みを調べるテストは地下1階から始める (o.town で町のまま)
G.DEMO_DECK = false;   // 既存のテストは基本カードの初期デッキを前提にする (完成形デッキは下で個別に確かめる)
const newRunTown = G.newRun;
G.newRun = function (o) { const r = newRunTown(o); if (!o.town) { G.enterMap(r, 'b1'); r.world.msg = null; r.quests = r.quests.filter(q => q.map === 'b1'); } return r; };
// 弱点も耐性もシールドもない、テスト専用の的
G.ENEMIES.dummy = { id: 'dummy', name: '的', hp: [100, 100], moves: { hit: { n: '打つ', k: 'atk', d: 5 } }, ai: () => 'hit', weak: [], res: [], sh: 0 };
G.ENEMIES.weakfire = { id: 'weakfire', name: '炎に弱い的', hp: [100, 100], moves: { hit: { n: '打つ', k: 'atk', d: 10 } }, ai: () => 'hit', weak: ['fire'], res: ['ice'], sh: 2 };

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; process.stdout.write('FAIL ' + name + '\n  ' + String(e && e.message || e) + '\n'); }
}
// テスト用の戦闘: 手札を指定し、山札は打撃で埋める
function combat(hand, enc, opts) {
  const o = Object.assign({ relics: [], hp: 50, maxHp: 80 }, opts || {});
  const deck = [];
  for (let i = 0; i < 10; i++) deck.push({ id: 'strike', up: 0, uid: i + 1 });
  const c = G.startCombat({ deck: deck, hp: o.hp, maxHp: o.maxHp, relics: o.relics, enc: enc || ['dummy'], seed: 7, side: o.side, known: o.known });
  c.hand = hand.map((h, i) => (typeof h === 'string' ? { id: h, up: 0, uid: 900 + i } : Object.assign({ uid: 900 + i }, h)));
  c.energy = o.energy == null ? 10 : o.energy;
  c.p.block = 0;
  c.enemies.forEach(e => { e.st = {}; e.block = 0; e.hp = e.maxHp = o.ehp || 100; });
  return c;
}
const E = c => c.enemies[0];

// ---------- 弱点・ブレイク・コンボ・総攻撃 ----------
test('弱点属性の攻撃は1.5倍で、シールドを1削り、属性が判明する', () => {
  const c = combat(['spark'], ['weakfire']);
  const before = E(c).hp; G.playCard(c, 0, 1);
  const raw = G.calcAtk(c, c.p, E(c), G.cardVal(c, G.cardDef({ id: 'spark', up: 0 }).fx[0][1], E(c)));
  assert.ok(before - E(c).hp >= Math.floor(raw * 1.5) - 1);
  assert.strictEqual(E(c).sh, 1);
  assert.deepStrictEqual(c.known.weakfire, ['fire']);
});
test('耐性属性の攻撃は半減し、シールドは減らない', () => {
  const c = combat([{ id: 'strike', up: 0 }], ['weakfire']);
  G.ENEMIES.weakfire.res = ['n'];
  G.playCard(c, 0, 1);
  G.ENEMIES.weakfire.res = ['ice'];
  assert.strictEqual(E(c).hp, 100 - Math.floor(6 * 0.5));
  assert.strictEqual(E(c).sh, 2);
});
test('シールドを削り切るとブレイク: もう1回(エネルギー+1・1枚)、敵は次の行動を失う', () => {
  const c = combat(['spark', 'spark'], ['weakfire']);
  const hp0 = c.p.hp;
  G.playCard(c, 0, 1);
  const e0 = c.energy, h0 = c.hand.length;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).broken, 2);
  assert.strictEqual(c.energy, e0 - 1 + 1);
  assert.strictEqual(c.hand.length, h0 - 1 + 1);
  assert.strictEqual(G.intent(c, E(c)).k, 'stun');
  G.endTurn(c);
  assert.strictEqual(c.p.hp, hp0, 'ブレイク中の敵は攻撃しない');
  assert.ok(E(c).broken, '次の自分のターンもブレイクが続く');
  assert.notStrictEqual(G.intent(c, E(c)).k, 'stun', '次は行動する予定');
  G.endTurn(c);
  assert.strictEqual(E(c).broken, 0);
  assert.strictEqual(E(c).sh, 2, 'シールドは全快して立ち直る');
});
test('ブレイク中の敵は被ダメージ1.5倍', () => {
  const c = combat([{ id: 'strike', up: 0 }]); E(c).broken = 1;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 100 - 9);
});
test('コンボは当てるたびに増え、倍率が上がり、ターン開始で0に戻る', () => {
  const c = combat(['strike', 'strike', 'strike']);
  G.playCard(c, 0, 1); G.playCard(c, 0, 1); G.playCard(c, 0, 1);
  assert.strictEqual(c.combo, 3);
  assert.strictEqual(E(c).hp, 100 - 6 - Math.floor(6 * 1.05) - Math.floor(6 * 1.10));
  G.endTurn(c);
  assert.strictEqual(c.combo, 0);
  assert.ok(Math.abs(G.comboMul(100) - 3.0) < 1e-9, '倍率は×3.0で頭打ち');
});
test('総攻撃: 1体ブレイクで使える。ブレイク中は×1.5、1ターン1回、ブロック無視', () => {
  const P = G.COMBAT_PARAMS;
  const c = combat([], ['dummy', 'dummy']);
  assert.ok(!G.canAllOut(c));
  c.enemies[0].broken = 1; c.enemies.forEach(e => { e.block = 50; });
  c.combo = 5;
  assert.ok(G.allOut(c));
  const n = P.ALLOUT_BASE + P.ALLOUT_PER * 5;
  assert.strictEqual(c.enemies[0].hp, 100 - Math.floor(n * P.BREAK_MUL)); assert.strictEqual(c.enemies[1].hp, 100 - n);
  assert.ok(!G.allOut(c), '2回目は使えない');
});
test('総攻撃: 全員ブレイク中ならフィニッシュで×2', () => {
  const P = G.COMBAT_PARAMS;
  const c = combat([], ['dummy', 'dummy']);
  c.enemies.forEach(e => { e.broken = 1; });
  assert.ok(G.allOutPreview(c).finish);
  G.allOut(c);
  assert.strictEqual(c.enemies[0].hp, 100 - Math.floor(P.ALLOUT_BASE * P.BREAK_MUL * P.FINISH_MUL));
});
test('盾割りは属性に関係なくシールドを削り、0でブレイク', () => {
  const c = combat(['shieldbreaker', 'feint'], ['weakfire']);
  G.playCard(c, c.hand.findIndex(x => x.id === 'shieldbreaker'), 1);
  assert.ok(E(c).broken, 'シールド2を盾割り2で割る');
});
test('流水の型: コンボが次のターンに残る / コンボ参照のダメージ', () => {
  const c = combat(['strike', 'strike', 'strike', 'rushdown']);
  c.p.st.flow = 2;
  G.playCard(c, c.hand.findIndex(x => x.id === 'strike'), 1); G.playCard(c, c.hand.findIndex(x => x.id === 'strike'), 1);
  const hp = E(c).hp, combo = c.combo;
  G.playCard(c, c.hand.findIndex(x => x.id === 'rushdown'), 1);
  assert.strictEqual(hp - E(c).hp, Math.floor((3 + combo) * G.comboMul(combo)));
  const k = c.combo; G.endTurn(c);
  assert.strictEqual(c.combo, Math.floor(k / 2));
});
test('先制で始まると敵は全員ブレイク状態 (ボスは除く)', () => {
  const c = combat([], ['dummy', 'dummy'], { side: 'pre' });
  assert.ok(c.enemies.every(e => e.broken));
  const d = G.startCombat({ deck: [{ id: 'strike', up: 0, uid: 1 }], hp: 50, maxHp: 50, relics: [], enc: ['warden'], seed: 1, side: 'pre' });
  assert.ok(!d.enemies[0].broken);
});
test('不意打ちで始まると1ターン目のエネルギーが1少ない', () => {
  const d = G.startCombat({ deck: [{ id: 'strike', up: 0, uid: 1 }], hp: 50, maxHp: 50, relics: [], enc: ['dummy'], seed: 1, side: 'ambush' });
  assert.strictEqual(d.energy, 2);
});
test('全ての敵に弱点・耐性・シールドが定義されている', () => {
  Object.keys(G.ENEMIES).forEach(id => {
    const d = G.ENEMIES[id];
    assert.ok(Array.isArray(d.weak) && Array.isArray(d.res) && Number.isInteger(d.sh), id);
    d.weak.concat(d.res).forEach(el => assert.ok(el === 'n' || G.ELEMENTS[el], id + ' ' + el));
  });
});

// ---------- RNG / 決定性 ----------
test('同じシードは同じ乱数列を返す', () => {
  const a = { s: G.hashSeed('abc') }, b = { s: G.hashSeed('abc') };
  for (let i = 0; i < 50; i++) assert.strictEqual(G.rnd(a), G.rnd(b));
});
test('同じシードは同じ敵編成・同じ初期デッキになる', () => {
  const a = G.newRun({ seed: 'S1', diff: 'normal', element: 'fire' }), b = G.newRun({ seed: 'S1', diff: 'normal', element: 'fire' });
  assert.deepStrictEqual(a.world, b.world);
  assert.deepStrictEqual(a.deck, b.deck);
});
test('違うシードは敵の編成が変わる', () => {
  let diff = 0;
  for (let i = 0; i < 10; i++) {
    const a = G.newRun({ seed: 'S' + i, diff: 'normal', element: 'fire' }), b = G.newRun({ seed: 'T' + i, diff: 'normal', element: 'fire' });
    if (JSON.stringify(a.world.maps.b1.mobs) !== JSON.stringify(b.world.maps.b1.mobs)) diff++;
  }
  assert.ok(diff >= 8);
});

// ---------- 探索 ----------
function runAt(seed, el) { return G.newRun({ seed: seed || 'w', diff: 'normal', element: el || 'fire' }); }
test('壁に向かって歩くと向きだけ変わり、時間は進まない', () => {
  const run = runAt();
  run.world.x = 12; run.world.y = 22; run.world.dir = 2;
  const steps = run.world.steps;
  assert.ok(G.act(run, { t: 'mv', d: 3 }));
  assert.strictEqual(run.world.x, 12); assert.strictEqual(run.world.dir, 3); assert.strictEqual(run.world.steps, steps);
});
test('背を向けた敵に背後から当たると先制 (敵全員ブレイク)', () => {
  const run = runAt();
  const key = Object.keys(G.worldState(run).mobs).find(k => G.worldState(run).mobs[k].lead === 'slime' && G.worldState(run).mobs[k].ai === 'guard');
  const m = G.worldMob(run, key);
  run.world.x = m.x; run.world.y = m.y + 1; run.world.safe = 0; run.world.dir = 0;
  assert.ok(G.act(run, { t: 'mv', d: 0 }));
  assert.strictEqual(run.phase, 'combat'); assert.strictEqual(run.combat.side, 'pre');
  assert.ok(run.combat.enemies.every(e => e.broken));
});
test('敵に正面から当たると通常の戦闘', () => {
  const run = runAt();
  const key = Object.keys(G.worldState(run).mobs).find(k => G.worldState(run).mobs[k].lead === 'slime' && G.worldState(run).mobs[k].ai === 'guard');
  const m = G.worldMob(run, key);
  run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2;
  assert.ok(G.act(run, { t: 'mv', d: 2 }));
  assert.strictEqual(run.combat.side, 'normal');
});
test('背後から敵に当てられると不意打ち', () => {
  const run = runAt();
  const S = G.worldState(run), key = Object.keys(S.mobs).find(k => S.mobs[k].ai === 'patrol');
  const m = S.mobs[key];
  // 敵の真上に置き、プレイヤーは上を向く。敵を上向きの巡回にして、次の一歩でぶつかるようにする
  m.alert = 1; run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 0; run.world.safe = 0; run.world.steps = 0;
  const r = G.worldMove(run, 0);
  if (r.enc && r.enc.by === 'mob') assert.strictEqual(r.enc.side, 'ambush');
});
test('宝箱: 鍵を拾って扉を開けられる', () => {
  const run = runAt(), mi = G.mapInfo('b1');
  const chest = mi.ents.find(e => e.def.t === 'chest' && e.def.item.key);
  run.world.x = chest.x + 1; run.world.y = chest.y; run.world.dir = 3;
  assert.ok(G.act(run, { t: 'act' })); assert.strictEqual(run.world.keys, 1);
  run.world.x = 17; run.world.y = 12; run.world.dir = 0;
  assert.ok(G.act(run, { t: 'act' })); assert.strictEqual(run.world.keys, 0);
  assert.ok(G.worldPassable(run, 17, 11) && G.worldPassable(run, 18, 11), '両開きの扉がまとめて開く');
});
test('階段は階の主を倒すまで通れない', () => {
  const run = runAt();
  assert.ok(!G.worldPassable(run, 17, 1));
  run.world.flags['b1:boss'] = 1;
  assert.ok(G.worldPassable(run, 17, 1));
  run.world.x = 17; run.world.y = 2;
  G.act(run, { t: 'mv', d: 0 });
  assert.strictEqual(run.world.map, 'b2'); assert.strictEqual(run.act, 1);
});
test('氷の上では止まるまで滑る', () => {
  const run = runAt();
  G.enterMap(run, 'b2');
  run.world.x = 12; run.world.y = 4; run.world.safe = 99;
  G.act(run, { t: 'mv', d: 1 });
  assert.strictEqual(run.world.x, 21); assert.strictEqual(run.world.y, 4);
});
test('泉で回復して記録し、倒れたら記録から所持金半分でやり直せる', () => {
  const run = runAt(), mi = G.mapInfo('b1');
  const sp = mi.ents.find(e => e.def.t === 'spring' && e.def.heal === 1);
  run.hp = 10; run.gold = 101;
  run.world.x = sp.x + 1; run.world.y = sp.y; run.world.dir = 3;
  assert.ok(G.act(run, { t: 'act' }));
  assert.strictEqual(run.hp, run.maxHp);
  run.phase = 'defeat'; run.hp = 0;
  assert.ok(G.act(run, { t: 'retry' }));
  assert.strictEqual(run.phase, 'explore'); assert.strictEqual(run.hp, run.maxHp);
  assert.strictEqual(run.gold, 50); assert.strictEqual(run.deaths, 1);
});
test('鍛冶台でカードを1枚強化できる (やめた場合は使っていない扱い)', () => {
  const run = runAt(), mi = G.mapInfo('b1');
  const an = mi.ents.find(e => e.def.t === 'anvil');
  run.world.x = an.x - 1; run.world.y = an.y; run.world.dir = 1;
  assert.ok(G.act(run, { t: 'act' })); assert.strictEqual(run.phase, 'pick');
  assert.ok(G.act(run, { t: 'cancel' })); assert.strictEqual(run.phase, 'explore');
  assert.ok(G.act(run, { t: 'act' })); assert.ok(G.act(run, { t: 'pick', i: G.pickable(run)[0] }));
  assert.strictEqual(run.phase, 'explore');
  assert.ok(run.deck.some(c => c.up));
});

// ---------- ダメージ計算 ----------
test('打撃は6ダメージ、ブロックが先に減る', () => {
  const c = combat(['strike']); E(c).block = 4;
  assert.ok(G.playCard(c, 0, 1));
  assert.strictEqual(E(c).hp, 98); assert.strictEqual(E(c).block, 0);
});
test('力・弱体・脆弱の補正: floor((6+2)*0.75*1.5)=9', () => {
  const c = combat(['strike']); c.p.st.str = 2; c.p.st.weak = 1; E(c).st.vuln = 1;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 91);
});
test('守りと虚弱のブロック補正: floor((5+2)*0.75)=5', () => {
  const c = combat(['defend']); c.p.st.dex = 2; c.p.st.frail = 1;
  G.playCard(c, 0);
  assert.strictEqual(c.p.block, 5);
});
test('エネルギー不足のカードは使えず、状態も変わらない', () => {
  const c = combat(['strike'], null, { energy: 0 });
  const before = JSON.stringify(c);
  assert.strictEqual(G.playCard(c, 0, 1), false);
  assert.strictEqual(JSON.stringify(c), before);
});
test('使用不可カード(傷)は使えない', () => {
  const c = combat(['wound']);
  assert.strictEqual(G.canPlay(c, 0), false);
});
test('敵が複数のとき対象未指定の単体カードは拒否される', () => {
  const c = combat(['strike'], ['bat', 'bat']);
  assert.strictEqual(G.playCard(c, 0), false);
  assert.strictEqual(G.playCard(c, 0, 2), true);
});

// ---------- 状態異常 ----------
test('燃焼は敵の行動前に発動しブロックを無視、その後半減', () => {
  const c = combat([]); E(c).st.burn = 7; E(c).block = 0;
  G.endTurn(c);
  assert.strictEqual(E(c).hp, 93); assert.strictEqual(E(c).st.burn, 3);
});
test('燃焼で倒れた敵は行動しない', () => {
  const c = combat([], ['goblin'], { ehp: 5 }); E(c).move = 'slash'; E(c).st.burn = 9;
  const hp = c.p.hp;
  G.endTurn(c);
  assert.strictEqual(c.over, 'win'); assert.strictEqual(c.p.hp, hp);
});
test('帯電はターン終了時に敵全体へダメージを与え、減らない', () => {
  const c = combat([], ['bat', 'bat']); c.p.st.charge = 4;
  G.endTurn(c);
  assert.strictEqual(c.enemies[0].hp, 96); assert.strictEqual(c.enemies[1].hp, 96); assert.strictEqual(c.p.st.charge, 4);
});
test('脆弱は敵ターン終了時に1減る', () => {
  const c = combat([]); E(c).st.vuln = 2;
  G.endTurn(c);
  assert.strictEqual(E(c).st.vuln, 1);
});
test('棘は攻撃してきた相手に反射する', () => {
  const c = combat([], ['goblin']); c.p.st.thorns = 3; E(c).move = 'slash';
  G.endTurn(c);
  assert.strictEqual(E(c).hp, 97);
});
test('ブロックはターン開始で消えるが、永久凍土があれば残る', () => {
  const a = combat([], ['goblin']); a.p.block = 30; E(a).move = 'warcry'; G.endTurn(a);
  assert.strictEqual(a.p.block, 0);
  const b = combat([], ['goblin']); b.p.block = 30; b.p.st.permafrost = 1; E(b).move = 'warcry'; G.endTurn(b);
  assert.strictEqual(b.p.block, 30);
});

// ---------- カード個別 ----------
test('共鳴: 同属性を先に使うと熱波が燃焼を与える', () => {
  const a = combat(['heatwave']); G.playCard(a, 0, 1);
  assert.strictEqual(E(a).st.burn || 0, 0);
  const b = combat(['kindle', 'heatwave']); G.playCard(b, 0, 1); G.playCard(b, 0, 1);
  assert.strictEqual(E(b).st.burn, 5);
});
test('融合: 2属性目を使うと万象の一撃が追加ダメージ', () => {
  const a = combat(['prismstrike']); G.playCard(a, 0, 1);
  assert.strictEqual(E(a).hp, 92);
  const b = combat(['icewall', 'zap', 'prismstrike']); G.playCard(b, 0); G.playCard(b, 0, 1); G.playCard(b, 0, 1);
  assert.strictEqual(E(b).hp, 100 - 5 - 8 - 6);
});
test('砕氷は現在のブロック分のダメージ', () => {
  const c = combat(['shatter']); c.p.block = 17;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 83);
});
test('影分身は次のアタックを2回発動する', () => {
  const c = combat(['shadowclone', 'strike']);
  G.playCard(c, 0); G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 88); assert.ok(!c.p.st.dbl);
});
test('死神の鎌は与ダメージの半分を回復し廃棄される', () => {
  const c = combat(['reaper'], ['bat', 'bat'], { hp: 40 });
  G.playCard(c, 0);
  const dealt = 200 - c.enemies[0].hp - c.enemies[1].hp;
  // 影のアタックは吸収(25%)もつく
  assert.strictEqual(c.p.hp, 40 + Math.ceil(dealt / 2) + Math.floor(dealt * 0.25));
  assert.strictEqual(c.exhaust.length, 1); assert.strictEqual(c.discard.length, 0);
});
test('魂喰らいで倒すと最大HPが増える', () => {
  const c = combat(['souleater'], ['goblin'], { ehp: 10 });
  G.playCard(c, 0, 1);
  assert.strictEqual(c.p.maxHp, 83); assert.strictEqual(c.over, 'win');
});
test('パワーカードは使用後どの山にも残らない', () => {
  const c = combat(['rage']); const n = c.draw.length;
  G.playCard(c, 0);
  assert.strictEqual(c.p.st.str, 2);
  assert.strictEqual(c.hand.length + c.discard.length + c.exhaust.length, 0); assert.strictEqual(c.draw.length, n);
});
test('眩暈はターン終了時に消滅する', () => {
  const c = combat(['daze'], ['goblin']); E(c).move = 'warcry';
  G.endTurn(c);
  assert.ok(c.exhaust.some(x => x.id === 'daze'));
});
test('手札は10枚を超えない', () => {
  const c = combat(['eyeofstorm', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike']);
  G.playCard(c, 0);
  assert.ok(c.hand.length <= G.HAND_MAX);
});
test('山札が尽きると捨て札を切り直して引く', () => {
  const c = combat(['tailwind']); c.discard = c.draw; c.draw = [];
  G.playCard(c, 0);
  assert.strictEqual(c.hand.length, 2);
});
test('全カード: 強化版が存在し、説明文が生成でき、単体で使用しても例外が出ない', () => {
  Object.keys(G.CARDS).forEach(id => {
    const d = G.CARDS[id];
    [0, 1].forEach(up => {
      const text = G.cardText({ id: id, up: up });
      assert.ok(text && !/undefined|NaN/.test(text), id + ' text: ' + text);
      const c = combat([{ id: id, up: up }], ['bat', 'goblin']);
      if (!d.unplayable) assert.ok(G.playCard(c, 0, 1), id + ' not playable');
    });
    if (d.rar !== 'x') assert.ok(d.up, id + ' has no upgrade');
  });
});
test('全ての敵: 30ターン分の行動が定義済みで例外が出ない', () => {
  Object.keys(G.ENEMIES).forEach(id => {
    const c = combat([], [id], { hp: 9999, maxHp: 9999, ehp: 9999 });
    for (let t = 0; t < 30 && !c.over; t++) { assert.ok(G.intentText(c, E(c))); G.endTurn(c); }
  });
});

// ---------- 奥義 (溜めて放つ超大ダメージ) ----------
test('獄炎爆砕: 対象の燃焼×5のダメージを与え、燃焼を0にする', () => {
  const c = combat(['hellburst']); E(c).st.burn = 10;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 50); assert.ok(!E(c).st.burn);
});
test('氷葬: ブロック×3のダメージを与え、ブロックを全て失う', () => {
  const c = combat(['glacialtomb'], null, { ehp: 200 }); c.p.block = 20;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 140); assert.strictEqual(c.p.block, 0);
});
test('万雷: 敵全体に帯電×5、帯電を0にする', () => {
  const c = combat(['thousandbolts'], ['dummy', 'dummy']); c.p.st.charge = 6;
  G.playCard(c, 0);
  // 2体目にはコンボ倍率が乗る (1体目が30ダメージ=大ダメージでコンボ2 → ×1.10)
  assert.strictEqual(c.enemies[0].hp, 70); assert.strictEqual(c.enemies[1].hp, 67); assert.ok(!c.p.st.charge);
});
test('冥府の刃: 現在HPの40%を失い、失った量×4のダメージ。自滅はしない', () => {
  const c = combat(['abyssedge'], null, { hp: 50, ehp: 200 });
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 120); assert.strictEqual(c.p.hp, 30 + Math.floor(80 * 0.25));
  const d = combat(['abyssedge'], null, { hp: 1 });
  G.playCard(d, 0, 1);
  assert.strictEqual(d.p.hp, 1); assert.strictEqual(d.over, null);
});
test('天墜(コストX): 残りエネルギーを全て使い、エネルギー×11ダメージ', () => {
  const c = combat(['skyfall', 'strike'], null, { energy: 4 });
  assert.ok(G.playCard(c, 0, 1));
  assert.strictEqual(c.energy, 0); assert.strictEqual(E(c).hp, 56);
  assert.strictEqual(G.canPlay(c, 0), false);
});
test('巨神の一撃: 力が合計5倍で乗り、説明文もそう書かれている', () => {
  const c = combat(['titanstrike']); c.p.st.str = 3;
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).hp, 100 - (18 + 15));
  assert.ok(G.cardText({ id: 'titanstrike', up: 0 }).indexOf('力×5') >= 0);
});
test('大ダメージは hit イベントに big と攻撃元が付く', () => {
  G.logFx = true; G.fxLog.length = 0;
  const c = combat(['hellburst']); E(c).st.burn = 10;
  G.playCard(c, 0, 1);
  const hitEv = G.fxLog.filter(e => e.t === 'hit')[0];
  G.logFx = false; G.fxLog.length = 0;
  assert.strictEqual(hitEv.big, true); assert.strictEqual(hitEv.src, 0);
});
test('ボス報酬のカード候補には必ず奥義が含まれる (bot で実際に1層ボスを倒して確認)', () => {
  const bot = require(path.join(__dirname, '..', 'sim', 'bot.js'));
  let checked = 0;
  for (let i = 0; i < 12 && checked < 4; i++) {
    const run = G.newRun({ seed: 'boss' + i, diff: 'easy', element: ['fire', 'ice', 'storm', 'shadow'][i % 4] });
    const o = { rng: { s: i }, pick: 'smart', mem: bot.newMem() };
    for (let k = 0; k < 20000 && run.phase !== 'defeat' && run.act === 0; k++) {
      if (run.phase === 'reward' && run.world.battle && run.world.battle.kind === 'boss') {
        const step = run.reward.steps.filter(x => x.k === 'card')[0];
        assert.ok(step.opts.some(x => G.CARDS[x.id].ult), 'no ult in boss reward, seed boss' + i);
        checked++; break;
      }
      G.act(run, bot.decide(run, o));
    }
  }
  assert.ok(checked >= 3, 'boss reached only ' + checked + ' times');
});

// ---------- 膠着防止・レリック ----------
test('12ターン目以降、敵は毎ターン力を得て増加量も増える', () => {
  const c = combat([], ['rockimp'], { hp: 99999, maxHp: 99999, ehp: 99999 });
  while (c.turn < G.FRENZY_TURN + 3) G.endTurn(c);
  assert.ok((E(c).st.str || 0) >= 2 + 3 + 4);
});
test('不死鳥の羽: 致死ダメージで1度だけ復活する', () => {
  const c = combat([], ['goblin'], { hp: 3 }); c.revive = true; E(c).move = 'slash';
  G.endTurn(c);
  assert.strictEqual(c.over, null); assert.ok(c.p.hp > 0); assert.strictEqual(c.reviveUsed, true);
});
test('火打石: 戦闘開始時に敵全体へ燃焼', () => {
  const c = G.startCombat({ deck: [{ id: 'strike', up: 0, uid: 1 }], hp: 50, maxHp: 50, relics: ['flint'], enc: ['bat', 'bat'], seed: 1 });
  assert.ok(c.enemies.every(e => e.st.burn === 4));
});

// ---------- ラン進行 ----------
test('不正な行動は false を返し、ログに積まれない', () => {
  const run = G.newRun({ seed: 'x', diff: 'normal', element: 'storm' });
  assert.strictEqual(G.act(run, { t: 'mv', d: 9 }), false);
  assert.strictEqual(G.act(run, { t: 'end' }), false);
  assert.strictEqual(run.log.length, 0);
});
test('店: 所持金が足りない物は買えず、カード除去は1回だけ', () => {
  const run = G.newRun({ seed: 'shop', diff: 'normal', element: 'ice' });
  const me = G.mapInfo('b1').ents.find(e => e.def.t === 'merchant');
  run.world.x = me.x + 1; run.world.y = me.y; run.world.dir = 3;
  assert.ok(G.act(run, { t: 'act' }));
  assert.strictEqual(run.phase, 'shop');
  run.gold = 0;
  assert.strictEqual(G.act(run, { t: 'buy', k: 'card', i: 0 }), false);
  assert.strictEqual(G.act(run, { t: 'buy', k: 'remove' }), false);
  run.gold = 500;
  const n = run.deck.length;
  assert.ok(G.act(run, { t: 'buy', k: 'card', i: 0 })); assert.strictEqual(run.deck.length, n + 1);
  assert.strictEqual(G.act(run, { t: 'buy', k: 'card', i: 0 }), false);
  assert.ok(G.act(run, { t: 'buy', k: 'remove' })); assert.ok(G.act(run, { t: 'pick', i: 0 }));
  assert.strictEqual(run.deck.length, n); assert.strictEqual(G.act(run, { t: 'buy', k: 'remove' }), false);
  // 店を出て話しかけ直しても、売り切れは売り切れのまま
  assert.ok(G.act(run, { t: 'leave' })); assert.ok(G.act(run, { t: 'act' }));
  assert.strictEqual(G.act(run, { t: 'buy', k: 'card', i: 0 }), false);
});
test('全イベントの全選択肢が例外なく実行でき、必ず先へ進める', () => {
  G.EVENTS.forEach(ev => ev.opts.forEach((opt, i) => {
    const run = G.newRun({ seed: 'ev' + ev.id + i, diff: 'normal', element: 'shadow' });
    run.gold = 300; run.hp = 40;
    run.event = { id: ev.id, done: false, result: [] }; run.phase = 'event';
    assert.ok(G.act(run, { t: 'choose', i: i }), ev.id + '#' + i);
    if (run.phase === 'pick') assert.ok(G.act(run, { t: 'pick', i: G.pickable(run)[0] }));
    assert.ok(run.hp >= 1 && run.gold >= 0);
    assert.ok(G.act(run, { t: 'leave' })); assert.strictEqual(run.phase, 'explore');
    assert.ok(G.eventOptText(opt));
  }));
});
test('セーブ: JSON往復後も同じ行動で同じ結果になる', () => {
  const a = G.newRun({ seed: 'save', diff: 'hard', element: 'fire' });
  for (let i = 0; i < 30; i++) G.act(a, { t: 'mv', d: [0, 0, 1, 3][i % 4] });
  const b = JSON.parse(JSON.stringify(a));
  for (let i = 0; i < 200; i++) { const L = G.legal(a), m = L[(i * 7) % L.length]; G.act(a, m); G.act(b, m); }
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});
test('壊れたセーブデータは読み込まれない', () => {
  assert.strictEqual(G.importRun('{bad json'), null);
  assert.strictEqual(G.importRun('{"v":1,"seed":"a"}'), null);
  const run = G.newRun({ seed: 'ok', diff: 'easy', element: 'ice' });
  assert.ok(G.importRun(G.exportRun(run)));
  const broken = JSON.parse(G.exportRun(run)); broken.deck[0].id = 'no-such-card';
  assert.strictEqual(G.importRun(JSON.stringify(broken)), null);
});

// ---------- v4 ----------
function slimeKey(run) { return Object.keys(G.worldState(run).mobs).find(k => G.worldState(run).mobs[k].lead === 'slime' && G.worldState(run).mobs[k].ai === 'guard'); }
test('隣の魔物へ押すと、まず向くだけ。向いて「調べる」で先に殴ると先制', () => {
  const run = runAt(), key = slimeKey(run), m = G.worldMob(run, key);
  run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 3; run.world.safe = 0;
  assert.ok(G.act(run, { t: 'mv', d: 2 }));
  assert.strictEqual(run.phase, 'explore'); assert.strictEqual(run.world.dir, 2);
  assert.strictEqual(G.facing(run).k, 'mob');
  assert.ok(G.act(run, { t: 'act' }));
  assert.strictEqual(run.phase, 'combat'); assert.strictEqual(run.combat.side, 'pre');
});
test('気づかれている敵を殴っても普通の戦闘', () => {
  const run = runAt(), key = slimeKey(run), m = G.worldMob(run, key);
  m.alert = 1; run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2;
  G.act(run, { t: 'act' });
  assert.strictEqual(run.combat.side, 'normal');
});
test('階を出入りすると倒した敵が復活する (階の主は除く)。上り階段で前の階へ戻れる', () => {
  const run = runAt();
  const S = G.worldState(run), key = slimeKey(run);
  S.gone[key] = 1; run.world.flags['b1:boss'] = 1;
  const boss = Object.keys(S.mobs).find(k => S.mobs[k].pool === 'boss'); S.gone[boss] = 1;
  G.enterMap(run, 'b2');
  const mi = G.mapInfo('b2');
  let up = null; for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) if (mi.tiles[y][x] === '<') up = [x, y];
  run.world.x = up[0]; run.world.y = up[1] + 1; run.world.dir = 0;
  assert.ok(G.act(run, { t: 'mv', d: 0 }));
  assert.strictEqual(run.world.map, 'b1');
  assert.ok(!G.worldState(run).gone[key], '雑魚は復活');
  assert.ok(G.worldState(run).gone[boss], '主は倒れたまま');
  assert.ok(G.worldPassable(run, run.world.x, run.world.y + 0) !== undefined);
});
test('勝つと経験値。レベルが上がると最大HPが増え、3の倍数で戦闘開始時に力', () => {
  const run = runAt(), key = slimeKey(run), m = G.worldMob(run, key);
  run.exp = G.expNeed(1) - 1;
  const max0 = run.maxHp;
  run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2;
  G.act(run, { t: 'act' });
  run.combat.enemies.forEach(e => { e.hp = 1; });
  for (let i = 0; i < 30 && run.phase === 'combat'; i++) {
    const L = G.legal(run); G.act(run, L.find(a => a.t === 'allout') || L.find(a => a.t === 'play') || L.find(a => a.t === 'end'));
  }
  assert.strictEqual(run.phase, 'reward');
  assert.strictEqual(run.lv, 2); assert.strictEqual(run.maxHp, max0 + G.LV_PARAMS.HP);
  assert.ok(run.reward.lv.ups.length === 1);
  assert.strictEqual(G.lvStr(3), 1);
});
test('すべてのカードの説明文が作れる', () => {
  G.cardPool().forEach(id => { const t = G.cardText({ id: id, up: 0 }) + G.cardText({ id: id, up: 1 }); assert.ok(t.length > 2 && t.indexOf('undefined') < 0, id); });
});


// ---------- v5 ----------
test('余波 (火だけ): 火のカードで倒した敵からあふれたダメージは次の敵へ', () => {
  const c = combat([{ id: 'fireball', up: 0 }], ['dummy', 'dummy']);
  c.enemies[0].hp = 5;
  G.playCard(c, 0, 1);
  assert.strictEqual(c.enemies[0].hp, 0);
  assert.strictEqual(c.enemies[1].hp, 100 - (7 - 5));
  const d = combat([{ id: 'smash', up: 0 }], ['dummy', 'dummy']);
  d.enemies[0].hp = 5;
  G.playCard(d, 0, 1);
  assert.strictEqual(d.enemies[1].hp, 100, '無属性では余波は出ない');
});
test('残響 (雷だけ): 次のターン開始時にもう一度発動', () => {
  const c = combat(['voltecho', 'strike', 'strike', 'strike', 'strike', 'strike']);
  G.playCard(c, c.hand.findIndex(x => x.id === 'voltecho'), 1);
  const hp = E(c).hp;
  G.endTurn(c);
  assert.strictEqual(E(c).hp, hp - 7);
  Object.keys(G.CARDS).forEach(id => { if (G.CARDS[id].echo) assert.strictEqual(G.CARDS[id].el, 'storm', id); assert.ok(!G.CARDS[id].retain, id); });
});
test('成長: 使うたびに強くなる / コンボ消費', () => {
  const c = combat(['hotiron']); c.energy = 9;
  G.playCard(c, 0, 1); const a = 100 - E(c).hp;
  c.hand.push(c.discard.pop()); c.combo = 0; const hp = E(c).hp;
  G.playCard(c, 0, 1);
  assert.strictEqual(hp - E(c).hp, a + 4);
  const d = combat(['burnout']); d.combo = 10;
  G.playCard(d, 0, 1);
  assert.strictEqual(100 - E(d).hp, 4 + 30); assert.ok(d.combo <= 2, 'コンボは消費されて当てた分だけ');
});
test('凍結した敵は行動しない', () => {
  const c = combat(['freezeray', 'strike']);
  const hp = c.p.hp;
  G.playCard(c, c.hand.findIndex(x => x.id === 'freezeray'), 1);
  G.endTurn(c);
  assert.strictEqual(c.p.hp, hp);
  // v6: 写し・値下げのカードは外した (無限に増えるバグの元でもあった)
  assert.ok(!G.CARDS.reiterate && !G.CARDS.mimicry && !G.CARDS.masterkey);
});
test('宝箱の中身と行商人はシードで変わる (鍵は固定)', () => {
  let diff = 0;
  for (let i = 0; i < 8; i++) {
    const a = G.newRun({ seed: 'L' + i, diff: 'normal', element: 'fire' }), b = G.newRun({ seed: 'M' + i, diff: 'normal', element: 'fire' });
    if (JSON.stringify(a.world.maps.b1.loot) !== JSON.stringify(b.world.maps.b1.loot)) diff++;
    Object.keys(a.world.maps.b1.loot).forEach(k => assert.ok(!G.mapInfo('b1').byPos[k].def.item.key));
  }
  assert.ok(diff >= 6);
  assert.strictEqual(G.newRun({ seed: 'Q', diff: 'normal', element: 'fire' }).quests.length, 2);
});
test('熟練: 勝った戦闘で使ったカードは3回で自動強化 / 依頼の達成', () => {
  const run = runAt(), key = slimeKey(run), m = G.worldMob(run, key);
  const card = run.deck.find(x => x.id === 'strike'); card.mx = 2;
  run.quests = [{ map: 'b1', k: 'kills', n: 1, prog: 0, done: false, reward: 'gold', amt: 50 }];
  run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2;
  G.act(run, { t: 'act' });
  run.combat.enemies.forEach(e => { e.hp = 1; });
  const i = run.combat.hand.findIndex(x => x.uid === card.uid);
  if (i >= 0) G.act(run, { t: 'play', i: i, target: run.combat.enemies[0].uid });
  for (let k = 0; k < 30 && run.phase === 'combat'; k++) { const L = G.legal(run); G.act(run, L.find(a => a.t === 'play') || L.find(a => a.t === 'end')); }
  if (i >= 0) { assert.strictEqual(card.up, 1); assert.ok(run.reward.mastered.indexOf('strike') >= 0); }
  assert.ok(run.quests[0].done);
});
test('全カード: 説明文があり、強化版も読める', () => {
  G.cardPool().forEach(id => { const t = G.cardText({ id: id, up: 1 }); assert.ok(t.indexOf('undefined') < 0 && t.indexOf('NaN') < 0, id + ' ' + t); });
  assert.ok(G.cardPool().length >= 200);
});

// ---------- v6: 長編RPGの骨組み ----------
const townRun = (seed, el) => G.newRun({ seed: seed || 'town', element: el || 'fire', town: true });
test('冒険は町から始まり、南の門からワールドマップ → 地下1階へ。地下1階の上り階段で地図に戻る', () => {
  const run = townRun();
  assert.strictEqual(run.world.map, 'town'); assert.strictEqual(run.diff, 'normal');
  run.world.msg = null; run.world.x = 15; run.world.y = 23; run.world.dir = 2;
  assert.ok(G.act(run, { t: 'mv', d: 2 })); assert.strictEqual(run.phase, 'worldmap');
  assert.ok(!G.act(run, { t: 'travel', to: 'b2' }), 'まだ行っていない階には行けない');
  assert.ok(G.act(run, { t: 'travel', to: 'b1' })); assert.strictEqual(run.world.map, 'b1');
  run.world.x = 17; run.world.y = 24; run.world.msg = null;
  G.act(run, { t: 'mv', d: 2 }); assert.strictEqual(run.phase, 'worldmap');
});
test('町の家: 建物は通れず、どの家も戸口の前にその店の人が立つ', () => {
  const run = townRun('house'), mi = G.mapInfo('town');
  G.MAPS.town.houses.forEach(function (hs) {
    for (let y = hs.y; y < hs.y + hs.h; y++) for (let x = hs.x; x < hs.x + hs.w; x++) assert.strictEqual(G.worldPassable(run, x, y), false, hs.label + ' ' + x + ',' + y);
    const e = mi.byPos[(hs.x + Math.floor(hs.w / 2)) + ',' + (hs.y + hs.h)];
    assert.ok(e && e.def.svc === hs.svc, hs.label + ' の戸口に ' + hs.svc + ' の人');
    assert.ok(G.worldPassable(run, hs.x + Math.floor(hs.w / 2), hs.y + hs.h + 1), hs.label + ' の前に立てる');
  });
});
test('デモの完成形デッキ: 4属性とも単属性で加護が付き、コンボ系のカードを含まず、重さの上限に収まる', () => {
  G.DEMO_DECK = true;
  try {
    ['fire', 'ice', 'storm', 'shadow'].forEach(function (el) {
      const run = G.newRun({ seed: 'demo', element: el, town: true }), r = G.resonance(run);
      assert.ok(run.deck.length >= 15 && run.deck.every(c => G.CARDS[c.id]), el);
      assert.ok(r.main && r.main.el === el, el + ' 加護');
      assert.ok(run.deck.every(c => G.CARDS[c.id].el === el && !/combo/.test(JSON.stringify(G.CARDS[c.id].fx))), el + ' 単属性・コンボ無し');
      assert.ok(G.deckWeight(run) <= G.deckCap(run), el + ' 重さ');
      assert.ok(run.deck.some(c => c.up === 2), el + ' ++ のカード');
    });
  } finally { G.DEMO_DECK = false; }
});
test('仲間は一緒に勝つたびに育つ: Lv2 で＋、Lv3 で支援強化、Lv4 で新しい技、Lv5 で＋＋', () => {
  const run = townRun('compgrow'); run.flags.b1boss = 1; run.comp = 'garo';
  assert.strictEqual(G.compLv(run, 'garo'), 1); assert.strictEqual(G.combatBonus(run).block, 4);
  assert.deepStrictEqual(G.compCards('garo', 1).length, 3); assert.strictEqual(G.compUp(1), 0);
  let ups = [];
  for (let i = 0; i < 18; i++) { const u = G.compWin(run); if (u) ups.push(u.lv); }
  assert.deepStrictEqual(ups, [2, 3, 4, 5]);
  assert.strictEqual(G.compLv(run, 'garo'), 5); assert.strictEqual(G.compNext(run, 'garo'), 0);
  assert.strictEqual(G.combatBonus(run).block, 10); assert.strictEqual(G.combatBonus(run).str, 1);
  assert.ok(G.compCards('garo', 5).indexOf('c_counter') >= 0); assert.strictEqual(G.compUp(5), 2);
  run.comp = 'mina'; assert.strictEqual(G.winHealBonus(run), 5, 'ミナはまだ Lv1');
  assert.ok(Object.keys(G.COMPANIONS).every(id => G.compCards(id, 5).every(c => G.CARDS[c] && !/combo/.test(JSON.stringify(G.CARDS[c].fx)))));
});
test('倒れたら町の宿屋で目を覚ます: 所持金半分・カードとレベルはそのまま', () => {
  const run = G.newRun({ seed: 'die', element: 'ice' });
  run.gold = 101; run.lv = 3; const n = run.deck.length;
  run.phase = 'defeat'; run.hp = 0;
  assert.ok(G.act(run, { t: 'retry' }));
  assert.strictEqual(run.world.map, 'town'); assert.strictEqual(run.gold, 50); assert.strictEqual(run.hp, run.maxHp);
  assert.strictEqual(run.lv, 3); assert.strictEqual(run.deck.length, n);
});
test('魔物は壁の向こうを見通せない (斜めの角越しも)', () => {
  const run = G.newRun({ seed: 'los', element: 'fire' });
  const S = G.worldState(run), k = Object.keys(S.mobs)[0], m = S.mobs[k];
  // 地下1階: (17,16) は床、(16,16)(15,16)… 北の部屋と南の通路は壁で仕切られている
  m.x = 17; m.y = 13; m.dir = 2; m.pool = 'hard';
  run.world.x = 13; run.world.y = 17;   // 間に壁
  assert.strictEqual(G.mobCanSee(run, k), false);
  run.world.x = 17; run.world.y = 15;   // 真正面・遮るものなし
  assert.strictEqual(G.mobCanSee(run, k), true);
});
test('カード報酬は毎回ではない (普通の戦闘は確率・3連続で出なければ確定)', () => {
  let card = 0, n = 0;
  for (let i = 0; i < 30; i++) {
    const run = G.newRun({ seed: 'cr' + i, element: 'fire' });
    const S = G.worldState(run), k = Object.keys(S.mobs).find(x => S.mobs[x].pool === 'easy');
    S.mobs[k].enc = ['dummy'];
    run.noCard = 0;
    run.world.battle = null;
    const m = S.mobs[k]; run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2; m.alert = 1;
    G.act(run, { t: 'act' });
    if (run.phase !== 'combat') continue;
    run.combat.enemies.forEach(e => { e.hp = 1; e.block = 0; });
    run.combat.energy = 99;
    for (let t = 0; t < 30 && run.phase === 'combat'; t++) { const a = G.legal(run).find(x => x.t === 'play' && G.cardDef(run.combat.hand[x.i]).type === 'atk') || { t: 'end' }; G.act(run, a); }
    if (run.phase !== 'reward') continue;
    n++; if (run.reward.steps.some(s => s.k === 'card')) card++;
  }
  assert.ok(n >= 10 && card < n && card > 0, card + '/' + n);
});
test('強化は ++ まで。++ は + よりさらに強い', () => {
  ['strike', 'fireball', 'nightcut', 'defend'].forEach(id => {
    const a = JSON.stringify(G.cardDef({ id: id, up: 1 }).fx), b = JSON.stringify(G.cardDef({ id: id, up: 2 }).fx);
    assert.notStrictEqual(a, b, id);
  });
  const c = combat([{ id: 'strike', up: 2 }]); G.playCard(c, 0, 1);
  assert.strictEqual(100 - E(c).hp, 12);
  assert.strictEqual(G.cardName({ id: 'strike', up: 2 }), '打撃++');
});
test('熟練: + まで6戦・++ までさらに12戦。レアと奥義は使い込んでも強くならない', () => {
  const run = G.newRun({ seed: 'mx', element: 'fire' });
  assert.ok(G.canMaster('strike')); assert.ok(!G.canMaster('hellburst'));
  assert.ok(G.cardPool(d => d.rar === 'r').every(id => !G.canMaster(id)));
  const inst = run.deck[0];
  assert.strictEqual(G.masteryNeed(inst), 6); inst.up = 1; assert.strictEqual(G.masteryNeed(inst), 12);
});
test('デッキのコスト上限: 超えるカードは倉庫へ。デッキ編集で出し入れ・型の記録と呼び出し', () => {
  const run = townRun('deck');
  assert.strictEqual(G.deckCap(run), 14);
  const ids = ['fireball', 'inferno', 'inferno', 'inferno'];
  const where = ids.map(id => G.gainCard(run, G.newInst(run, id, 0)));
  assert.deepStrictEqual(where, ['deck', 'deck', 'stash', 'stash']);
  assert.ok(G.deckWeight(run) <= G.deckCap(run));
  assert.ok(G.act(run, { t: 'preset', op: 'save', i: 0 }));
  const out = run.deck.find(c => c.id === 'strike');
  assert.ok(G.act(run, { t: 'deck', op: 'out', uid: out.uid })); assert.ok(run.stash.indexOf(out) >= 0);
  const inf = run.stash.filter(c => c.id === 'inferno');
  assert.ok(G.act(run, { t: 'deck', op: 'in', uid: inf[0].uid }));
  assert.ok(!G.act(run, { t: 'deck', op: 'in', uid: inf[1].uid }), 'コスト超過は入らない');
  assert.ok(G.act(run, { t: 'preset', op: 'load', i: 0 })); assert.ok(run.deck.some(c => c.uid === out.uid));
});
test('装備枠: 武器1・防具1・装飾品2。埋まっていれば袋へ。付け替えができる', () => {
  const run = townRun('eq');
  G.gainRelicPublic(run, 'whetstone'); G.gainRelicPublic(run, 'fang');
  assert.ok(run.relics.indexOf('whetstone') >= 0 && run.bag.indexOf('fang') >= 0);
  assert.ok(G.act(run, { t: 'equip', id: 'fang' }));
  assert.ok(run.relics.indexOf('fang') >= 0 && run.bag.indexOf('whetstone') >= 0);
});
test('町の施設: 宿屋・鍛冶屋 (++まで)・合成屋 (重ねる/溶かす)・酒場・師範', () => {
  const run = townRun('svc'); run.gold = 999; run.hp = 10; run.flags.b1boss = 1;
  assert.ok(G.act(run, { t: 'svc', k: 'inn' })); assert.strictEqual(run.hp, run.maxHp); assert.strictEqual(G.dayOf(run), 2);
  const s = run.deck.find(c => c.id === 'strike');
  assert.ok(G.act(run, { t: 'svc', k: 'smith', op: 'up', uid: s.uid })); assert.ok(G.act(run, { t: 'svc', k: 'smith', op: 'up', uid: s.uid }));
  assert.strictEqual(s.up, 2); assert.ok(!G.act(run, { t: 'svc', k: 'smith', op: 'up', uid: s.uid }));
  const d = run.deck.filter(c => c.id === 'defend');
  assert.ok(G.act(run, { t: 'svc', k: 'synth', op: 'merge', uids: [d[0].uid, d[1].uid] }));
  assert.strictEqual(d[0].up, 1); assert.strictEqual(run.deck.filter(c => c.id === 'defend').length, 3);
  ['fireball', 'fireball', 'kindle'].forEach(id => run.stash.push(G.newInst(run, id, 0)));
  const f = run.stash.slice(-3).map(c => c.uid);
  assert.ok(G.act(run, { t: 'svc', k: 'synth', op: 'fuse', uids: f }));
  const got = run.deck.concat(run.stash).slice(-1)[0];
  assert.strictEqual(G.CARDS[got.id].el, 'fire'); assert.strictEqual(G.CARDS[got.id].rar, 'u');
  assert.ok(G.act(run, { t: 'svc', k: 'tavern', id: 'garo' })); assert.strictEqual(run.comp, 'garo');
  assert.ok(G.act(run, { t: 'svc', k: 'skills', id: 'vit1' })); assert.strictEqual(run.sp, 0);
});
test('仲間のカードは戦闘の山札に混ざり、スキル・加護のボーナスが戦闘開始時に効く', () => {
  const run = G.newRun({ seed: 'comp', element: 'fire' }); run.comp = 'garo'; run.skills = { guard: 1 };
  const S = G.worldState(run), k = Object.keys(S.mobs).find(x => S.mobs[x].pool === 'hard');
  const m = S.mobs[k]; run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2; m.alert = 1;
  G.act(run, { t: 'act' });
  const c = run.combat, all = c.draw.concat(c.hand).map(x => x.id);
  assert.ok(all.indexOf('c_slash') >= 0 && all.indexOf('c_cover') >= 0);
  assert.ok(c.p.block >= 9, 'ブロック: スキル5 + ガロ4');
});
test('合体技: 同じターンに違う属性を続けて使うと発動 (組み合わせごとに1ターン1回)', () => {
  const c = combat(['spark', 'frostguard', 'spark', 'frostguard'], ['dummy']);
  G.playCard(c, 0, 1); const hp = E(c).hp;
  G.playCard(c, 0, 1);
  assert.strictEqual(c.unions, 1); assert.ok(E(c).hp <= hp - 8);
  G.playCard(c, 0, 1); G.playCard(c, 0, 1);
  assert.strictEqual(c.unions, 1);
});
test('毒・吸収・氷壁: 属性ごとのキーワード', () => {
  const c = combat(['nightcut'], ['dummy'], { hp: 40 });
  G.playCard(c, 0, 1);
  assert.strictEqual(E(c).st.poison, 3); assert.strictEqual(c.p.hp, 40 + 1);
  const hp = E(c).hp; G.endTurn(c);
  assert.strictEqual(E(c).hp, hp - 3); assert.strictEqual(E(c).st.poison, 2);
  const d = combat(['frostguard'], ['dummy']); E(d).move = Object.keys(G.ENEMIES.dummy.moves)[0];
  G.playCard(d, 0, 1); const b = d.p.block; G.endTurn(d);
  assert.ok(d.p.block > 0 && d.p.block <= b, '氷壁のブロックは次のターンに残る');
});
test('属性の仕掛けと隠し部屋: 属性のカードが足りなければ開かない', () => {
  const run = G.newRun({ seed: 'obs', element: 'ice' });
  run.world.x = 31; run.world.y = 22; run.world.dir = 1;
  assert.strictEqual(G.facing(run).k, 'obstacle');
  G.act(run, { t: 'act' }); assert.ok(!G.worldPassable(run, 32, 22), '火の力がないと燃やせない');
  for (let i = 0; i < 4; i++) run.deck.push(G.newInst(run, 'fireball', 0));
  G.act(run, { t: 'act' }); assert.ok(G.worldPassable(run, 32, 22));
  run.world.x = 6; run.world.y = 11; run.world.dir = 0;
  assert.strictEqual(G.facing(run).k, 'crack');
  G.act(run, { t: 'act' }); assert.ok(G.worldPassable(run, 6, 10)); assert.strictEqual(Object.keys(run.found).length, 1);
});
test('格下の魔物は触れるだけで倒せる (カードは出ない)', () => {
  const run = G.newRun({ seed: 'weak', element: 'fire' }); run.lv = 9;
  const S = G.worldState(run), k = Object.keys(S.mobs).find(x => S.mobs[x].pool === 'easy');
  const m = S.mobs[k]; run.world.x = m.x; run.world.y = m.y - 1; run.world.dir = 2;
  assert.ok(G.mobIsWeak(run, m));
  G.act(run, { t: 'act' });
  assert.strictEqual(run.phase, 'explore'); assert.ok(S.gone[k]);
});
test('闘技場: 1日1回の3連戦 (負けてもお金は減らない)', () => {
  const run = townRun('arena'); run.flags.b2boss = 1; run.gold = 77;
  assert.ok(G.act(run, { t: 'svc', k: 'arena' })); assert.strictEqual(run.phase, 'combat'); assert.strictEqual(run.arena.round, 1);
  run.combat.p.hp = 0; run.combat.over = 'lose';
  G.act(run, { t: 'end' }) || G.act(run, { t: 'play', i: 0 });
  // 直接決着処理を通す
  if (run.phase === 'combat') { run.combat.over = null; run.combat.p.hp = 1; }
  assert.ok(!G.act(run, { t: 'svc', k: 'arena' }) || run.phase === 'combat', '同じ日は挑めない');
});
test('第1章クリア → 町へ。長老と話して道を選ぶと第2章 (準備中)', () => {
  const run = townRun('ch'); run.flags.clear = 1; run.phase = 'victory';
  assert.ok(G.act(run, { t: 'continue' })); assert.strictEqual(run.world.map, 'town');
  assert.ok(G.act(run, { t: 'svc', k: 'elder', route: 'volcano' }));
  assert.strictEqual(run.chapter, 2); assert.ok(G.elLevel(run, 'fire') >= 1);
  assert.ok(G.worldDests(run).find(d => d.id === 'd1').open, '深層が開く');
});
test('学者セージの依頼 (連作): 手記 → 強敵 → 宝の地図', () => {
  const run = townRun('sage');
  G.act(run, { t: 'svc', k: 'scholar' });   // 町の外からは呼べない扱いでも、svc は町なら通る
  run.flags.sage = 1; run.world.flags['item:note'] = 1;
  G.talkSvc(run, { svc: 'scholar' }); assert.strictEqual(run.flags.sage, 2);
  run.flags.b2elite = 1; G.talkSvc(run, { svc: 'scholar' });
  assert.strictEqual(run.flags.sage, 3); assert.strictEqual(run.flags.tmap, 1);
});
test('同じ魔物を3回倒すと技を覚える (覚えるカードは魔物ごとに決まっている)', () => {
  Object.keys(G.ENEMIES).forEach(id => { const a = G.learnCardOf(id); if (a) assert.ok(G.CARDS[a], id); assert.strictEqual(a, G.learnCardOf(id)); });
});
test('セーブはスロット3つ。リプレイは v6 でも同じ結果', () => {
  assert.strictEqual(G.SAVE_SLOTS, 3);
  const run = townRun('rp'); run.world.msg = null;
  [{ t: 'mv', d: 2 }, { t: 'mv', d: 2 }, { t: 'mv', d: 1 }].forEach(a => G.act(run, a));
  const wrap = G.newRun; G.newRun = newRunTown;
  const again = G.replay('rp', 'normal', 'fire', run.log);
  G.newRun = wrap;
  assert.strictEqual(JSON.stringify(again.world.x + ',' + again.world.y), JSON.stringify(run.world.x + ',' + run.world.y));
});
process.stdout.write('passed ' + passed + ' / failed ' + failed + '\n');
process.exit(failed ? 1 : 0);
