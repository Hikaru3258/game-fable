/* rpg-rules.js — 戦闘に足す v6 のルール (combat.js から呼ばれる)。
   ・合体技: 同じターンに違う属性のカードを続けて使うと、組み合わせごとの追加効果 (組み合わせごとに1ターン1回)
   ・ボスの特殊ルール: ボスごとに1つ。戦闘開始時に告知する
   ・戦闘開始時のボーナス: スキル・属性の加護・副属性の共鳴・仲間の力をまとめて c.bonus で受け取る */
(function (G) {
  'use strict';

  // ---------------- 合体技 ----------------
  const UNIONS = {
    'fire+ice': { name: '蒸気爆発', text: '敵全体に8ダメージ', run: function (c, f) { f.alive(c).forEach(function (e) { f.hit(c, e, 8, 'bolt', c.p); }); } },
    'fire+storm': { name: '雷炎', text: 'ランダムな敵に6ダメージを3回', run: function (c, f) { for (let i = 0; i < 3; i++) { const a = f.alive(c); if (!a.length) break; f.hit(c, G.pick(c.rng, a), 6, 'bolt', c.p); } } },
    'fire+shadow': { name: '黒炎', text: '敵全体に燃焼4', run: function (c, f) { f.alive(c).forEach(function (e) { f.applyToEnemy(c, e, 'burn', 4); }); } },
    'ice+storm': { name: '雷氷結', text: 'ブロック8', run: function (c, f) { f.gainBlock(c, c.p, 8); } },
    'ice+shadow': { name: '凍てつく闇', text: '敵全体に毒4', run: function (c, f) { f.alive(c).forEach(function (e) { f.applyToEnemy(c, e, 'poison', 4); }); } },
    'shadow+storm': { name: '闇の閃き', text: 'カードを2枚引く', run: function (c, f) { f.drawCards(c, 2); } }
  };
  G.UNIONS = UNIONS;
  function unionKey(a, b) { return [a, b].sort().join('+'); }
  G.unionKey = unionKey;
  G.unionArt = function (c, prevEl, el, f) {
    if (!prevEl || !el || prevEl === el || prevEl === 'n' || el === 'n') return;
    const k = unionKey(prevEl, el), u = UNIONS[k];
    if (!u || c.unionTurn[k] === c.turn) return;
    c.unionTurn[k] = c.turn; c.unions++;
    f.ev({ t: 'union', name: u.name, text: u.text, a: prevEl, b: el });
    u.run(c, f);
  };

  // ---------------- ボスの特殊ルール ----------------
  const BOSS_RULES = {
    warden: { id: 'handCap', name: '狭き門', text: '手札は6枚までしか持てない。' },
    frostsister: { id: 'elSeal', name: '属性封じ', text: '最初の2ターン、あなたの属性のカードはコスト+1。' },
    stormbrother: { id: 'elSeal', name: '属性封じ', text: '最初の2ターン、あなたの属性のカードはコスト+1。' },
    abysslord: { id: 'reflect', name: '深淵の鏡', text: '同じ属性のカードを3枚続けて使うと、闇が跳ね返る(10ダメージ)。' }
  };
  G.BOSS_RULES = BOSS_RULES;
  G.bossRule = function (enc) {
    for (let i = 0; i < enc.length; i++) if (BOSS_RULES[enc[i]]) return BOSS_RULES[enc[i]];
    return null;
  };
  G.ruleTurnStart = function (c) {
    if (c.rule !== 'elSeal' || c.turn > 2 || !c.mainEl) return;
    c.hand.forEach(function (x) { if (G.CARDS[x.id].el === c.mainEl) x.tcd = (x.tcd || 0) - 1; });
  };
  G.ruleOnPlay = function (c, def, f) {
    if (c.rule !== 'reflect' || def.el === 'n') return;
    if (c.sameEl === def.el) c.sameRun++; else { c.sameEl = def.el; c.sameRun = 1; }
    if (c.sameRun >= 3) {
      c.sameRun = 0;
      f.ev({ t: 'rule', name: BOSS_RULES.abysslord.name });
      f.hit(c, c.p, Math.round(10 * Math.max(1, c.dmgMul * 0.6)), 'lose');
    }
  };

  // ---------------- 戦闘開始時のボーナス ----------------
  /** b: {block, str, burnAll, poisonAll, charge, thorns, ...}。f は combat.js の内部関数 */
  G.applyBonus = function (c, b, f) {
    const p = c.p;
    if (b.block) f.gainBlock(c, p, b.block);
    if (b.str) f.addSt(c, p, 'str', b.str);
    if (b.charge) f.addSt(c, p, 'charge', b.charge);
    if (b.thorns) f.addSt(c, p, 'thorns', b.thorns);
    if (b.burnAll) f.alive(c).forEach(function (e) { f.applyToEnemy(c, e, 'burn', b.burnAll); });
    if (b.poisonAll) f.alive(c).forEach(function (e) { f.applyToEnemy(c, e, 'poison', b.poisonAll); });
  };
})(globalThis.G);
