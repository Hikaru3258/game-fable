/* cards.js — カード定義 (データのみ)。効果は combat.js の runFx が解釈する小さなDSL。
   fx 命令:
     ['dmg', v, times?]      対象にアタック       ['dmgAll', v]   敵全体にアタック
     ['dmgRand', v, times]   ランダムな敵にアタック ['leechAll', v] 全体アタック+与ダメージ分回復
     ['block', v]            ブロック             ['apply', s, v] 対象に状態
     ['applyAll', s, v]      敵全体に状態          ['self', s, v]  自分に状態
     ['draw', n] ['energy', n] ['heal', n] ['loseHp', n] ['maxHp', n]
     ['add', cardId, pile, n]  カード生成          ['if', cond, fx[]] ['onKill', fx[]]
   v は数値 または {b:基礎値, per:参照キー, m:倍率}
   cond: reso(共鳴) fuse(融合) tBurn tVuln tWeak tLow hpLow first */
(function (G) {
  'use strict';
  const C = {};
  function def(id, name, el, type, rar, cost, fx, up, o) {
    C[id] = Object.assign({ id: id, name: name, el: el, type: type, rar: rar, cost: cost, fx: fx, up: up || null }, o || {});
  }
  const X = { exhaust: true };

  // ---- 初期カード (rar 's') ----
  def('strike', '打撃', 'n', 'atk', 's', 1, [['dmg', 6]], { fx: [['dmg', 9]] });
  def('defend', '防御', 'n', 'skl', 's', 1, [['block', 5]], { fx: [['block', 8]] });
  def('spark', '火花', 'fire', 'atk', 's', 1, [['dmg', 5], ['apply', 'burn', 3]], { fx: [['dmg', 6], ['apply', 'burn', 5]] });
  def('frostguard', '霜の構え', 'ice', 'skl', 's', 1, [['block', 6], ['apply', 'weak', 1]], { fx: [['block', 9], ['apply', 'weak', 1]] });
  def('jolt', '通電', 'storm', 'atk', 's', 1, [['dmg', 6], ['self', 'charge', 1]], { fx: [['dmg', 8], ['self', 'charge', 2]] });
  def('nightcut', '闇討ち', 'shadow', 'atk', 's', 1, [['dmg', 6], ['apply', 'vuln', 1]], { fx: [['dmg', 8], ['apply', 'vuln', 2]] });

  // ---- 火: 燃焼・力・全体攻撃 ----
  def('fireball', '火球', 'fire', 'atk', 'c', 1, [['dmg', 7], ['apply', 'burn', 2]], { fx: [['dmg', 9], ['apply', 'burn', 3]] });
  def('flamewall', '炎の壁', 'fire', 'skl', 'c', 1, [['block', 6], ['applyAll', 'burn', 2]], { fx: [['block', 8], ['applyAll', 'burn', 3]] });
  def('sweepfire', '焼き払い', 'fire', 'atk', 'c', 1, [['dmgAll', 5], ['applyAll', 'burn', 2]], { fx: [['dmgAll', 7], ['applyAll', 'burn', 3]] });
  def('kindle', '火種', 'fire', 'skl', 'c', 0, [['apply', 'burn', 3]], { fx: [['apply', 'burn', 5]] });
  def('blastfist', '爆ぜる拳', 'fire', 'atk', 'c', 2, [['dmg', { b: 15, per: 'tBurn', m: 1 }]], { fx: [['dmg', { b: 19, per: 'tBurn', m: 1 }]] });
  def('heatwave', '熱波', 'fire', 'atk', 'c', 1, [['dmg', 4, 2], ['if', 'reso', [['apply', 'burn', 2]]]], { fx: [['dmg', 5, 2], ['if', 'reso', [['apply', 'burn', 3]]]] });
  def('emberguard', '残り火の守り', 'fire', 'skl', 'c', 1, [['block', { b: 5, per: 'tBurn', m: 1 }]], { fx: [['block', { b: 8, per: 'tBurn', m: 1 }]] });
  def('ignite', '着火', 'fire', 'atk', 'c', 1, [['dmg', 5], ['apply', 'burn', 1], ['draw', 1]], { fx: [['dmg', 7], ['apply', 'burn', 2], ['draw', 1]] });
  def('inferno', '業火', 'fire', 'atk', 'u', 2, [['dmgAll', 10], ['applyAll', 'burn', 3]], { fx: [['dmgAll', 13], ['applyAll', 'burn', 4]] });
  def('spread', '延焼', 'fire', 'skl', 'u', 0, [['apply', 'burn', { b: 0, per: 'tBurn', m: 1 }]], { fx: [['apply', 'burn', { b: 0, per: 'tBurn', m: 1 }], ['draw', 1]] });
  def('detonate', '爆炎', 'fire', 'atk', 'u', 1, [['dmg', { b: 4, per: 'tBurn', m: 2 }]], { fx: [['dmg', { b: 7, per: 'tBurn', m: 2 }]] });
  def('rage', '憤怒', 'fire', 'pow', 'u', 1, [['self', 'str', 2]], { fx: [['self', 'str', 3]] });
  def('reckless', '捨て身', 'fire', 'atk', 'u', 1, [['dmg', 13], ['add', 'wound', 'discard', 1]], { fx: [['dmg', 17], ['add', 'wound', 'discard', 1]] });
  def('vortex', '炎の渦', 'fire', 'atk', 'u', 1, [['dmgRand', 3, 4]], { fx: [['dmgRand', 3, 5]] });
  def('pyre', '炎陣', 'fire', 'pow', 'r', 2, [['self', 'pyre', 3]], { fx: [['self', 'pyre', 4]] });
  def('sunfall', '太陽落とし', 'fire', 'atk', 'r', 3, [['dmgAll', 24]], { fx: [['dmgAll', 31]] });
  def('phoenix', '不死鳥', 'fire', 'skl', 'r', 2, [['heal', 7], ['self', 'str', 1]], { fx: [['heal', 10], ['self', 'str', 1]] }, X);
  def('ember', '余燼', 'fire', 'pow', 'r', 1, [['self', 'ember', 2]], { cost: 0 });

  // ---- 氷: ブロック・弱体・ブロック参照 ----
  def('icicle', '氷柱', 'ice', 'atk', 'c', 1, [['dmg', 7], ['apply', 'weak', 1]], { fx: [['dmg', 9], ['apply', 'weak', 2]] });
  def('icewall', '氷壁', 'ice', 'skl', 'c', 1, [['block', 8]], { fx: [['block', 11]] });
  def('frostblade', '霜の刃', 'ice', 'atk', 'c', 1, [['dmg', 5], ['block', 5]], { fx: [['dmg', 7], ['block', 7]] });
  def('blizzard', '吹雪', 'ice', 'atk', 'c', 1, [['dmgAll', 4], ['applyAll', 'weak', 1]], { fx: [['dmgAll', 7], ['applyAll', 'weak', 1]] });
  def('glacialshield', '氷結の盾', 'ice', 'skl', 'c', 2, [['block', 13], ['draw', 1]], { fx: [['block', 17], ['draw', 1]] });
  def('shatter', '砕氷', 'ice', 'atk', 'c', 1, [['dmg', { b: 0, per: 'block', m: 1 }]], { cost: 0 });
  def('chilltouch', '冷気', 'ice', 'skl', 'c', 0, [['apply', 'weak', 1]], { fx: [['apply', 'weak', 1], ['block', 3]] });
  def('snowball', '雪玉', 'ice', 'atk', 'c', 1, [['dmg', 4, 2], ['if', 'reso', [['block', 4]]]], { fx: [['dmg', 5, 2], ['if', 'reso', [['block', 6]]]] });
  def('glacier', '氷河', 'ice', 'skl', 'u', 2, [['block', 11], ['self', 'nextBlock', 6]], { fx: [['block', 14], ['self', 'nextBlock', 8]] });
  def('frozenwave', '凍てつく波', 'ice', 'atk', 'u', 2, [['dmgAll', 8], ['applyAll', 'weak', 1]], { fx: [['dmgAll', 10], ['applyAll', 'weak', 2]] });
  def('icemirror', '氷鏡', 'ice', 'pow', 'u', 1, [['self', 'thorns', 3]], { fx: [['self', 'thorns', 4]] });
  def('composure', '冷静', 'ice', 'skl', 'u', 1, [['block', 6], ['draw', 2]], { fx: [['block', 9], ['draw', 2]] });
  def('icelance', '氷槍', 'ice', 'atk', 'u', 2, [['dmg', 13], ['if', 'tWeak', [['dmg', 7]]]], { fx: [['dmg', 16], ['if', 'tWeak', [['dmg', 9]]]] });
  def('frostward', '霜の加護', 'ice', 'pow', 'u', 1, [['self', 'frostAura', 3]], { fx: [['self', 'frostAura', 4]] });
  def('permafrost', '永久凍土', 'ice', 'pow', 'r', 3, [['self', 'permafrost', 1]], { cost: 2 });
  def('absolutezero', '絶対零度', 'ice', 'skl', 'r', 2, [['applyAll', 'weak', 2], ['block', 6]], { fx: [['applyAll', 'weak', 2], ['block', 10]] }, X);
  def('avalanche', '雪崩', 'ice', 'atk', 'r', 1, [['dmgAll', { b: 0, per: 'block', m: 1 }]], { fx: [['dmgAll', { b: 6, per: 'block', m: 1 }]] });
  def('frozenheart', '氷の心臓', 'ice', 'pow', 'r', 2, [['self', 'dex', 2]], { fx: [['self', 'dex', 3]] });

  // ---- 雷: 帯電・ドロー・エネルギー・連撃 ----
  def('zap', '電撃', 'storm', 'atk', 'c', 0, [['dmg', 5]], { fx: [['dmg', 7]] });
  def('lightning', '稲妻', 'storm', 'atk', 'c', 1, [['dmg', 10], ['if', 'reso', [['draw', 1]]]], { fx: [['dmg', 13], ['if', 'reso', [['draw', 1]]]] });
  def('store', '蓄電', 'storm', 'skl', 'c', 1, [['self', 'charge', 2], ['block', 5]], { fx: [['self', 'charge', 3], ['block', 7]] });
  def('chain', '連鎖雷', 'storm', 'atk', 'c', 1, [['dmgRand', 4, 3]], { fx: [['dmgRand', 5, 3]] });
  def('tailwind', '追い風', 'storm', 'skl', 'c', 1, [['draw', 2], ['block', 4]], { fx: [['draw', 2], ['block', 7]] });
  def('static', '静電気', 'storm', 'skl', 'c', 0, [['self', 'charge', 1], ['draw', 1]], { fx: [['self', 'charge', 2], ['draw', 1]] }, X);
  def('thunderguard', '雷の盾', 'storm', 'skl', 'c', 1, [['block', { b: 6, per: 'charge', m: 1 }]], { fx: [['block', { b: 9, per: 'charge', m: 1 }]] });
  def('gale', '疾風突き', 'storm', 'atk', 'c', 1, [['dmg', { b: 6, per: 'played', m: 2 }]], { fx: [['dmg', { b: 6, per: 'played', m: 3 }]] });
  def('thunderbolt', '落雷', 'storm', 'atk', 'u', 2, [['dmg', { b: 12, per: 'charge', m: 2 }]], { fx: [['dmg', { b: 16, per: 'charge', m: 2 }]] });
  def('overcharge', '過充電', 'storm', 'skl', 'u', 0, [['energy', 2], ['add', 'daze', 'discard', 1]], { fx: [['energy', 2]] }, X);
  def('dynamo', '発電', 'storm', 'pow', 'u', 1, [['self', 'dynamo', 1], ['self', 'charge', 2]], { fx: [['self', 'dynamo', 1], ['self', 'charge', 4]] });
  def('discharge', '放電', 'storm', 'atk', 'u', 1, [['dmgAll', { b: 4, per: 'charge', m: 2 }]], { fx: [['dmgAll', { b: 4, per: 'charge', m: 3 }]] });
  def('eyeofstorm', '嵐の目', 'storm', 'skl', 'u', 1, [['draw', 3], ['block', 3]], { fx: [['draw', 4], ['block', 3]] });
  def('thunderclap', '雷鳴', 'storm', 'atk', 'u', 1, [['dmgAll', 5], ['applyAll', 'vuln', 1]], { fx: [['dmgAll', 8], ['applyAll', 'vuln', 1]] });
  def('tempest', '嵐', 'storm', 'pow', 'r', 1, [['self', 'tempest', 4]], { fx: [['self', 'tempest', 6]] });
  def('flash', '電光石火', 'storm', 'atk', 'r', 0, [['dmg', { b: 0, per: 'played', m: 2 }], ['draw', 1]], { fx: [['dmg', { b: 3, per: 'played', m: 2 }], ['draw', 1]] });
  def('superconduct', '超伝導', 'storm', 'pow', 'r', 1, [['self', 'energize', 1], ['energy', 1]], { fx: [['self', 'energize', 1], ['energy', 1], ['draw', 1]] });
  def('godthunder', '神鳴', 'storm', 'skl', 'r', 1, [['self', 'charge', { b: 0, per: 'charge', m: 1 }], ['draw', 1]], { cost: 0 }, X);

  // ---- 影: 脆弱・吸収・HPコスト・処刑 ----
  def('shadowblade', '影刃', 'shadow', 'atk', 'c', 1, [['dmg', 7], ['apply', 'vuln', 1]], { fx: [['dmg', 9], ['apply', 'vuln', 2]] });
  def('drain', '吸血', 'shadow', 'atk', 'c', 1, [['dmg', 6], ['heal', 2]], { fx: [['dmg', 8], ['heal', 3]] });
  def('veil', '闇の帳', 'shadow', 'skl', 'c', 1, [['block', 7], ['if', 'hpLow', [['block', 4]]]], { fx: [['block', 9], ['if', 'hpLow', [['block', 5]]]] });
  def('bloodprice', '血の代償', 'shadow', 'skl', 'c', 0, [['loseHp', 1], ['draw', 2]], { fx: [['loseHp', 1], ['draw', 3]] });
  def('ambush', '不意打ち', 'shadow', 'atk', 'c', 1, [['dmg', 6], ['if', 'first', [['dmg', 6]]]], { fx: [['dmg', 8], ['if', 'first', [['dmg', 8]]]] });
  def('hex', '呪詛', 'shadow', 'skl', 'c', 1, [['apply', 'vuln', 2], ['apply', 'weak', 1]], { fx: [['apply', 'vuln', 3], ['apply', 'weak', 2]] });
  def('stitch', '影縫い', 'shadow', 'atk', 'c', 1, [['dmg', 4, 2]], { fx: [['dmg', 4, 3]] });
  def('lurk', '潜伏', 'shadow', 'skl', 'c', 1, [['block', 5], ['self', 'nextEnergy', 1]], { fx: [['block', 8], ['self', 'nextEnergy', 1]] });
  def('souleater', '魂喰らい', 'shadow', 'atk', 'u', 2, [['dmg', 14], ['onKill', [['maxHp', 3]]]], { fx: [['dmg', 18], ['onKill', [['maxHp', 4]]]] }, X);
  def('execute', '処刑', 'shadow', 'atk', 'u', 2, [['dmg', 12], ['if', 'tLow', [['dmg', 12]]]], { fx: [['dmg', 15], ['if', 'tLow', [['dmg', 15]]]] });
  def('darkpact', '闇の契約', 'shadow', 'pow', 'u', 1, [['self', 'darkPact', 1]], { cost: 0 });
  def('shadowclone', '影分身', 'shadow', 'skl', 'u', 1, [['self', 'dbl', 1]], { cost: 0 });
  def('corrode', '腐食', 'shadow', 'skl', 'u', 1, [['applyAll', 'vuln', 2]], { fx: [['applyAll', 'vuln', 3]] });
  def('bloodedge', '血の刃', 'shadow', 'atk', 'u', 0, [['loseHp', 3], ['dmg', 11]], { fx: [['loseHp', 3], ['dmg', 15]] });
  def('reaper', '死神の鎌', 'shadow', 'atk', 'r', 2, [['leechAll', 6]], { fx: [['leechAll', 9]] }, X);
  def('shadowform', '影の王', 'shadow', 'pow', 'r', 1, [['self', 'str', 1], ['self', 'ritual', 1]], { fx: [['self', 'str', 2], ['self', 'ritual', 1]] });
  def('grudge', '怨念', 'shadow', 'atk', 'r', 1, [['dmg', { b: 5, per: 'missHp10', m: 2 }]], { fx: [['dmg', { b: 8, per: 'missHp10', m: 2 }]] });
  def('sacrifice', '生贄', 'shadow', 'skl', 'r', 0, [['loseHp', 5], ['energy', 2], ['draw', 1]], { fx: [['loseHp', 3], ['energy', 2], ['draw', 1]] }, X);

  // ---- 無属性 ----
  def('smash', '強打', 'n', 'atk', 'c', 2, [['dmg', 15]], { fx: [['dmg', 20]] });
  def('brace', '身構え', 'n', 'skl', 'c', 0, [['block', 4]], { fx: [['block', 6]] });
  def('attune', '調律', 'n', 'skl', 'c', 1, [['block', 5], ['if', 'fuse', [['energy', 1], ['draw', 1]]]], { fx: [['block', 8], ['if', 'fuse', [['energy', 1], ['draw', 1]]]] });
  def('twin', '二連撃', 'n', 'atk', 'c', 1, [['dmg', 5, 2]], { fx: [['dmg', 6, 2]] });
  def('cleave', '薙ぎ払い', 'n', 'atk', 'c', 1, [['dmgAll', 8]], { fx: [['dmgAll', 11]] });
  def('prismstrike', '万象の一撃', 'n', 'atk', 'u', 1, [['dmg', 8], ['if', 'fuse', [['dmg', 6]]]], { fx: [['dmg', 10], ['if', 'fuse', [['dmg', 8]]]] });
  def('prismguard', '万象の盾', 'n', 'skl', 'u', 1, [['block', 7], ['if', 'fuse', [['block', 5]]]], { fx: [['block', 9], ['if', 'fuse', [['block', 7]]]] });
  def('meditate', '瞑想', 'n', 'skl', 'u', 1, [['self', 'str', 1], ['self', 'dex', 1]], { cost: 0 }, X);
  def('firstaid', '応急手当', 'n', 'skl', 'u', 1, [['heal', 6]], { fx: [['heal', 9]] }, X);
  def('burst', '元素爆発', 'n', 'atk', 'r', 2, [['dmgAll', { b: 10, per: 'elems', m: 5 }]], { fx: [['dmgAll', { b: 13, per: 'elems', m: 6 }]] });
  def('harmony', '調和', 'n', 'pow', 'r', 1, [['self', 'harmony', 3]], { fx: [['self', 'harmony', 5]] });
  def('sage', '賢者の石', 'n', 'pow', 'r', 1, [['self', 'sage', 1]], { cost: 0 });

  // ---- v4: コンボ・ブレイク系 (手数でコンボを伸ばし、盾を割り、溜めたコンボを一撃に変える) ----
  // 火: 手数と全体攻撃
  def('flurry', '連火', 'fire', 'atk', 'c', 0, [['dmg', 2, 3]], { fx: [['dmg', 3, 3]] });
  def('crackflame', '火砕', 'fire', 'atk', 'c', 1, [['dmg', 6], ['crack', 1]], { fx: [['dmg', 9], ['crack', 1]] });
  def('blazerush', '烈火連打', 'fire', 'atk', 'c', 1, [['dmg', { b: 3, per: 'combo', m: 1 }]], { fx: [['dmg', { b: 6, per: 'combo', m: 1 }]] });
  def('ignition', '点火', 'fire', 'skl', 'u', 0, [['combo', 2], ['draw', 1]], { fx: [['combo', 3], ['draw', 1]] });
  def('combustion', '爆燃連鎖', 'fire', 'atk', 'u', 1, [['dmgAll', 4], ['if', 'c5', [['applyAll', 'burn', 4]]]], { fx: [['dmgAll', 6], ['if', 'c5', [['applyAll', 'burn', 5]]]] });
  def('flamedance', '炎舞', 'fire', 'atk', 'u', 1, [['dmg', 3, 3], ['if', 'tBroken', [['apply', 'burn', 4]]]], { fx: [['dmg', 4, 3], ['if', 'tBroken', [['apply', 'burn', 5]]]] });
  def('meteorchain', '流星群', 'fire', 'atk', 'r', 2, [['dmgRand', 4, 7]], { fx: [['dmgRand', 5, 8]] });
  def('phoenixdance', '鳳凰天翔', 'fire', 'atk', 'r', 2, [['dmg', { b: 6, per: 'combo', m: 3 }], ['apply', 'burn', 6]], { fx: [['dmg', { b: 10, per: 'combo', m: 4 }], ['apply', 'burn', 8]] }, { ult: true });
  // 氷: 手数を守りに変える
  def('icechips', '氷片', 'ice', 'atk', 'c', 0, [['dmg', 2, 2], ['block', 2]], { fx: [['dmg', 3, 2], ['block', 3]] });
  def('frostcrack', '霜割り', 'ice', 'atk', 'c', 1, [['dmg', 5], ['crack', 1], ['block', 3]], { fx: [['dmg', 7], ['crack', 1], ['block', 5]] });
  def('mirrorstep', '鏡歩', 'ice', 'skl', 'c', 1, [['block', 6], ['combo', 2]], { fx: [['block', 9], ['combo', 2]] });
  def('glacierdance', '氷舞', 'ice', 'atk', 'u', 1, [['dmg', 3, 3], ['if', 'c5', [['block', 7]]]], { fx: [['dmg', 4, 3], ['if', 'c5', [['block', 10]]]] });
  def('coldchain', '凍鎖', 'ice', 'atk', 'u', 1, [['dmgAll', 5], ['if', 'anyBroken', [['applyAll', 'weak', 2]]]], { fx: [['dmgAll', 7], ['if', 'anyBroken', [['applyAll', 'weak', 2]]]] });
  def('crystalarmor', '結晶鎧', 'ice', 'pow', 'u', 1, [['self', 'comboGuard', 1]], { fx: [['self', 'comboGuard', 1], ['block', 6]] });
  def('shardstorm', '氷晶の嵐', 'ice', 'atk', 'r', 2, [['dmgRand', 3, 6], ['block', { b: 0, per: 'combo', m: 1 }]], { fx: [['dmgRand', 4, 6], ['block', { b: 4, per: 'combo', m: 1 }]] });
  def('zerocombo', '零式・氷界', 'ice', 'atk', 'r', 2, [['dmg', { b: 4, per: 'combo', m: 3 }], ['block', { b: 0, per: 'combo', m: 1 }]], { fx: [['dmg', { b: 8, per: 'combo', m: 4 }], ['block', { b: 0, per: 'combo', m: 2 }]] }, { ult: true });
  // 雷: 速さとエネルギー
  def('sparkchain', '連電', 'storm', 'atk', 'c', 0, [['dmg', 3], ['combo', 1]], { fx: [['dmg', 4], ['combo', 2]] });
  def('boltcrack', '雷槌', 'storm', 'atk', 'c', 1, [['dmg', 7], ['crack', 1]], { fx: [['dmg', 10], ['crack', 1]] });
  def('stormrush', '疾風怒濤', 'storm', 'atk', 'u', 1, [['dmg', 2, 5]], { fx: [['dmg', 3, 5]] });
  def('thunderchain', '連雷', 'storm', 'atk', 'u', 1, [['dmg', { b: 4, per: 'combo', m: 1 }], ['if', 'c10', [['energy', 1]]]], { fx: [['dmg', { b: 7, per: 'combo', m: 1 }], ['if', 'c10', [['energy', 1]]]] });
  def('chainmind', '連鎖の心得', 'storm', 'pow', 'u', 1, [['self', 'chainDraw', 1]], { cost: 0 });
  def('overdrive', '過負荷', 'storm', 'skl', 'r', 0, [['energy', 2], ['combo', 3]], { fx: [['energy', 3], ['combo', 3]] }, X);
  def('raijin', '雷神連撃', 'storm', 'atk', 'r', 2, [['dmg', 3, 7]], { fx: [['dmg', 4, 8]] });
  def('stormend', '轟雷終焉', 'storm', 'atk', 'r', 3, [['dmgAll', { b: 6, per: 'combo', m: 3 }]], { fx: [['dmgAll', { b: 10, per: 'combo', m: 4 }]] }, { ult: true });
  // 影: ブレイクした敵を狩る
  def('shadowstep', '影走り', 'shadow', 'atk', 'c', 0, [['dmg', 3], ['if', 'tBroken', [['dmg', 5]]]], { fx: [['dmg', 4], ['if', 'tBroken', [['dmg', 7]]]] });
  def('soulcrack', '魂砕き', 'shadow', 'atk', 'c', 1, [['dmg', 6], ['crack', 1], ['apply', 'vuln', 1]], { fx: [['dmg', 8], ['crack', 1], ['apply', 'vuln', 2]] });
  def('bloodchain', '血鎖', 'shadow', 'atk', 'u', 1, [['loseHp', 2], ['dmg', 3, 4]], { fx: [['loseHp', 2], ['dmg', 4, 4]] });
  def('nightrush', '夜襲', 'shadow', 'atk', 'u', 1, [['dmg', { b: 6, per: 'combo', m: 1 }], ['if', 'tBroken', [['draw', 1]]]], { fx: [['dmg', { b: 9, per: 'combo', m: 1 }], ['if', 'tBroken', [['draw', 1]]]] });
  def('breakerform', '破砕の型', 'shadow', 'pow', 'u', 1, [['self', 'breaker', 1]], { cost: 0 });
  def('darkfeast', '闇宴', 'shadow', 'atk', 'u', 1, [['dmg', 8], ['if', 'tBroken', [['heal', 4], ['draw', 1]]]], { fx: [['dmg', 11], ['if', 'tBroken', [['heal', 5], ['draw', 1]]]] });
  def('executioner', '断罪', 'shadow', 'atk', 'r', 2, [['dmg', 14], ['if', 'tBroken', [['dmg', 14]]], ['if', 'c10', [['dmg', 14]]]], { fx: [['dmg', 18], ['if', 'tBroken', [['dmg', 18]]], ['if', 'c10', [['dmg', 18]]]] });
  def('thousandshade', '千影斬', 'shadow', 'atk', 'r', 2, [['loseHp', 4], ['dmg', { b: 0, per: 'combo', m: 5 }]], { fx: [['loseHp', 4], ['dmg', { b: 6, per: 'combo', m: 6 }]] }, { ult: true, exhaust: true });
  // 無属性: どのデッキにも入るつなぎ
  def('jab', '牽制', 'n', 'atk', 'c', 0, [['dmg', 3]], { fx: [['dmg', 5]] });
  def('onetwo', 'ワンツー', 'n', 'atk', 'c', 1, [['dmg', 4, 2], ['combo', 1]], { fx: [['dmg', 5, 2], ['combo', 1]] });
  def('feint', '揺さぶり', 'n', 'skl', 'c', 1, [['crack', 1], ['draw', 1]], { fx: [['crack', 1], ['draw', 2]] });
  def('rushdown', '畳みかけ', 'n', 'atk', 'c', 1, [['dmg', { b: 3, per: 'combo', m: 1 }]], { fx: [['dmg', { b: 6, per: 'combo', m: 1 }]] });
  def('focus', '集中', 'n', 'skl', 'c', 1, [['combo', 3], ['block', 4]], { fx: [['combo', 4], ['block', 6]] });
  def('linkup', '連携', 'n', 'skl', 'c', 1, [['draw', 2], ['combo', 1]], { fx: [['draw', 3], ['combo', 1]] });
  def('shieldbreaker', '盾砕き', 'n', 'atk', 'u', 1, [['dmg', 5], ['crack', 2]], { fx: [['dmg', 8], ['crack', 2]] });
  def('finale', '終幕', 'n', 'atk', 'u', 1, [['dmgAll', { b: 4, per: 'combo', m: 1 }]], { fx: [['dmgAll', { b: 7, per: 'combo', m: 1 }]] });
  def('secondwind', '再起', 'n', 'skl', 'u', 1, [['draw', 2], ['if', 'anyBroken', [['energy', 2]]]], { fx: [['draw', 3], ['if', 'anyBroken', [['energy', 2]]]] });
  def('alloutstance', '乱舞の構え', 'n', 'pow', 'u', 1, [['self', 'alloutUp', 1]], { cost: 0 });
  def('flowstance', '流水の型', 'n', 'pow', 'r', 1, [['self', 'flow', 2]], { cost: 0 });
  def('hundredfists', '百裂拳', 'n', 'atk', 'r', 2, [['dmg', 2, 10]], { fx: [['dmg', 3, 10]] });
  def('zenith', '極み', 'n', 'skl', 'r', 1, [['draw', 1], ['if', 'c10', [['energy', 2], ['draw', 1]]]], { cost: 0 });
  def('quake', '大地割り', 'n', 'atk', 'r', 2, [['dmgAll', 8], ['crackAll', 1]], { fx: [['dmgAll', 12], ['crackAll', 1]] });

  // ---- v5: 属性×レアリティごとの新カード ----
  // 新しい仕組み: 残響(次のターン開始時にもう一度発動) / 成長(この戦闘で使うたびに強くなる) / 保留(ターン終了時に手札に残る)
  //   コンボ消費(溜めたコンボを別の力に変える) / 印(当てるたびコンボ+1) / 凍結(敵の次の行動を止める) / 死の宣告 / 値下げ / 写し / 賭け
  const E = { echo: true }, K = { retain: true };
  // 火: 燃焼・成長・コンボ消費の爆発力
  def('cinder', '火の粉', 'fire', 'atk', 'c', 0, [['dmg', 2], ['apply', 'burn', 2]], { fx: [['dmg', 3], ['apply', 'burn', 3]] });
  def('flareslash', '焔斬り', 'fire', 'atk', 'c', 1, [['dmg', 7]], { fx: [['dmg', 10]] }, E);
  def('stoke', '焚きつけ', 'fire', 'skl', 'c', 1, [['applyAll', 'burn', 3], ['combo', 1]], { fx: [['applyAll', 'burn', 4], ['combo', 2]] });
  def('hotiron', '焼きごて', 'fire', 'atk', 'c', 1, [['dmg', { b: 5, per: 'grown', m: 4 }]], { fx: [['dmg', { b: 8, per: 'grown', m: 5 }]] });
  def('burnout', '燃え尽き', 'fire', 'atk', 'c', 1, [['spendCombo'], ['dmg', { b: 4, per: 'spent', m: 3 }]], { fx: [['spendCombo'], ['dmg', { b: 6, per: 'spent', m: 4 }]] });
  def('kindlemark', '火印', 'fire', 'skl', 'c', 0, [['apply', 'mark', 2], ['apply', 'burn', 2]], { fx: [['apply', 'mark', 3], ['apply', 'burn', 3]] });
  def('firestorm', '火炎旋風', 'fire', 'atk', 'u', 2, [['dmgRand', 3, 6], ['applyAll', 'burn', 2]], { fx: [['dmgRand', 4, 6], ['applyAll', 'burn', 3]] });
  def('overheat', '過熱', 'fire', 'skl', 'u', 1, [['loseHp', 3], ['costDownHand', 1]], { fx: [['costDownHand', 1]] });
  def('cremate', '火葬', 'fire', 'atk', 'u', 2, [['dmg', 14], ['onKill', [['applyAll', 'burn', 8]]]], { fx: [['dmg', 18], ['onKill', [['applyAll', 'burn', 11]]]] });
  def('phoenixfeather', '鳳の羽', 'fire', 'skl', 'u', 1, [['heal', 4], ['self', 'str', 1]], { fx: [['heal', 6], ['self', 'str', 1]] }, Object.assign({ exhaust: true }, K));
  def('scorchchain', '灼熱連鎖', 'fire', 'atk', 'u', 1, [['dmg', 4], ['if', 'tBurn', [['combo', 3]]]], { fx: [['dmg', 6], ['if', 'tBurn', [['combo', 4]]]] });
  def('magmafist', '溶岩打ち', 'fire', 'atk', 'u', 2, [['dmg', 11], ['crack', 2]], { fx: [['dmg', 15], ['crack', 2]] });
  def('supernova', '超新星', 'fire', 'atk', 'r', 3, [['dmgAll', { b: 10, per: 'combo', m: 2 }], ['applyAll', 'burn', 5]], { cost: 2 });
  def('sunheart', '太陽の心臓', 'fire', 'pow', 'r', 2, [['self', 'fervor', 2]], { fx: [['self', 'fervor', 3]] });
  def('eternalflame', '永劫の焔', 'fire', 'atk', 'r', 1, [['dmg', { b: 6, per: 'grown', m: 3 }]], { fx: [['dmg', { b: 9, per: 'grown', m: 4 }]] }, E);
  def('rebirth', '転生の炎', 'fire', 'skl', 'r', 2, [['heal', 14], ['self', 'str', 2]], { fx: [['heal', 20], ['self', 'str', 2]] }, X);
  def('ifrit', '炎魔の加護', 'fire', 'pow', 'r', 2, [['self', 'flameAura', 1]], { cost: 1 });
  // 氷: 守り・凍結・保留
  def('frostbite', '霜咬み', 'ice', 'atk', 'c', 0, [['dmg', 3], ['apply', 'weak', 1]], { fx: [['dmg', 4], ['apply', 'weak', 1], ['block', 2]] });
  def('iceshell', '氷殻', 'ice', 'skl', 'c', 1, [['block', 8]], { fx: [['block', 11]] }, K);
  def('glide', '滑走', 'ice', 'atk', 'c', 1, [['dmg', 4, 2], ['if', 'pBlock', [['dmg', 4]]]], { fx: [['dmg', 5, 2], ['if', 'pBlock', [['dmg', 5]]]] });
  def('chillmark', '凍印', 'ice', 'skl', 'c', 1, [['apply', 'mark', 3], ['apply', 'weak', 1]], { fx: [['apply', 'mark', 4], ['apply', 'weak', 2]] });
  def('coldsnap', '寒波', 'ice', 'atk', 'c', 1, [['dmgAll', 4], ['block', 4]], { fx: [['dmgAll', 6], ['block', 6]] });
  def('cryoecho', '氷の残響', 'ice', 'skl', 'c', 1, [['block', 6]], { fx: [['block', 9]] }, E);
  def('freezeray', '凍結光線', 'ice', 'atk', 'u', 2, [['dmg', 9], ['freeze']], { fx: [['dmg', 13], ['freeze']] }, X);
  def('stillness', '静寂', 'ice', 'skl', 'u', 1, [['block', { b: 0, per: 'hand', m: 2 }]], { fx: [['block', { b: 0, per: 'hand', m: 3 }]] });
  def('icelattice', '氷格子', 'ice', 'atk', 'u', 1, [['dmg', { b: 4, per: 'grown', m: 3 }], ['block', { b: 3, per: 'grown', m: 2 }]], { fx: [['dmg', { b: 6, per: 'grown', m: 3 }], ['block', { b: 5, per: 'grown', m: 2 }]] });
  def('shiver', '震え', 'ice', 'skl', 'u', 1, [['applyAll', 'weak', 1], ['crackAll', 1]], { fx: [['applyAll', 'weak', 2], ['crackAll', 1]] });
  def('rimeburst', '霧氷爆', 'ice', 'skl', 'u', 1, [['spendCombo'], ['block', { b: 4, per: 'spent', m: 3 }]], { fx: [['spendCombo'], ['block', { b: 6, per: 'spent', m: 4 }]] });
  def('snowdrift', '吹き溜まり', 'ice', 'skl', 'u', 0, [['block', { b: 3, per: 'grown', m: 2 }]], { fx: [['block', { b: 5, per: 'grown', m: 2 }]] }, K);
  def('timestop', '時の氷結', 'ice', 'skl', 'r', 3, [['freezeAll']], { cost: 2 }, X);
  def('iceage', '氷河期', 'ice', 'pow', 'r', 2, [['self', 'blockCombo', 1]], { cost: 1 });
  def('diamonddust', 'ダイヤモンドダスト', 'ice', 'atk', 'r', 2, [['dmgRand', 2, 10], ['block', { b: 0, per: 'combo', m: 1 }]], { fx: [['dmgRand', 3, 10], ['block', { b: 0, per: 'combo', m: 1 }]] });
  def('absolutewall', '絶対氷壁', 'ice', 'skl', 'r', 2, [['block', 30]], { fx: [['block', 40]] }, Object.assign({ exhaust: true }, K));
  def('coldmoon', '冷月', 'ice', 'atk', 'r', 1, [['dmg', 10], ['if', 'tWeak', [['freeze']]]], { fx: [['dmg', 14], ['if', 'tWeak', [['freeze']]]] });
  // 雷: 速さ・写し・値下げ
  def('staticjab', '静電突き', 'storm', 'atk', 'c', 0, [['dmg', 2], ['self', 'charge', 1]], { fx: [['dmg', 3], ['self', 'charge', 2]] });
  def('ionize', 'イオン化', 'storm', 'skl', 'c', 1, [['apply', 'mark', 2], ['self', 'charge', 2]], { fx: [['apply', 'mark', 3], ['self', 'charge', 3]] });
  def('quickdraw', '早撃ち', 'storm', 'atk', 'c', 0, [['dmg', 3], ['draw', 1]], { fx: [['dmg', 5], ['draw', 1]] }, X);
  def('voltecho', '雷鳴の残響', 'storm', 'atk', 'c', 1, [['dmg', 7]], { fx: [['dmg', 10]] }, E);
  def('surge', '電流', 'storm', 'atk', 'c', 1, [['dmg', 3, 3], ['if', 'c5', [['energy', 1]]]], { fx: [['dmg', 4, 3], ['if', 'c5', [['energy', 1]]]] });
  def('thunderstep', '雷歩', 'storm', 'skl', 'c', 1, [['block', 5], ['costDown', 1]], { fx: [['block', 8], ['costDown', 1]] });
  def('plasma', 'プラズマ', 'storm', 'atk', 'u', 2, [['dmg', { b: 5, per: 'hand', m: 2 }]], { fx: [['dmg', { b: 8, per: 'hand', m: 3 }]] });
  def('flicker', '明滅', 'storm', 'skl', 'u', 1, [['draw', 1], ['copyLast', 1]], { fx: [['draw', 2], ['copyLast', 1]] });
  def('stormspend', '放雷', 'storm', 'atk', 'u', 1, [['spendCombo'], ['dmgAll', { b: 2, per: 'spent', m: 2 }]], { fx: [['spendCombo'], ['dmgAll', { b: 4, per: 'spent', m: 3 }]] });
  def('capacitor', '蓄電器', 'storm', 'skl', 'u', 1, [['self', 'charge', { b: 1, per: 'grown', m: 1 }]], { fx: [['self', 'charge', { b: 2, per: 'grown', m: 1 }]] }, K);
  def('lightningrod', '避雷針', 'storm', 'pow', 'u', 1, [['self', 'conduct', 1]], { cost: 0 });
  def('arc', 'アーク', 'storm', 'atk', 'u', 1, [['dmg', 5], ['dmgRand', 5, 1], ['if', 'anyBroken', [['combo', 2]]]], { fx: [['dmg', 7], ['dmgRand', 7, 1], ['if', 'anyBroken', [['combo', 2]]]] });
  def('thor', '雷帝', 'storm', 'atk', 'r', 3, [['dmgAll', 12], ['self', 'charge', 5]], { cost: 2 });
  def('overclock', 'オーバークロック', 'storm', 'pow', 'r', 1, [['self', 'overclock', 1]], { cost: 0 });
  def('infinityarc', '無限雷鎖', 'storm', 'atk', 'r', 2, [['dmgRand', 4, 6]], { fx: [['dmgRand', 5, 6]] }, E);
  def('reiterate', '反復', 'storm', 'skl', 'r', 1, [['copyLast', 2]], { cost: 0 }, X);
  def('raiju', '雷獣', 'storm', 'atk', 'r', 2, [['dmg', 6, 3], ['apply', 'mark', 3]], { fx: [['dmg', 8, 3], ['apply', 'mark', 3]] });
  // 影: 印・死の宣告・HPを力に
  def('shadowjab', '影突き', 'shadow', 'atk', 'c', 0, [['dmg', 3], ['if', 'tVuln', [['dmg', 3]]]], { fx: [['dmg', 4], ['if', 'tVuln', [['dmg', 4]]]] });
  def('curseseal', '呪印', 'shadow', 'skl', 'c', 1, [['apply', 'mark', 3], ['apply', 'vuln', 1]], { fx: [['apply', 'mark', 4], ['apply', 'vuln', 2]] });
  def('bloodecho', '血の残響', 'shadow', 'atk', 'c', 1, [['loseHp', 2], ['dmg', 9]], { fx: [['loseHp', 2], ['dmg', 12]] }, E);
  def('gloom', '陰り', 'shadow', 'atk', 'c', 1, [['dmgAll', 4], ['applyAll', 'vuln', 1]], { fx: [['dmgAll', 6], ['applyAll', 'vuln', 1]] });
  def('hollow', '虚ろ', 'shadow', 'atk', 'c', 1, [['loseHp', 1], ['dmg', { b: 4, per: 'grown', m: 4 }]], { fx: [['loseHp', 1], ['dmg', { b: 7, per: 'grown', m: 5 }]] });
  def('darkbargain', '闇取引', 'shadow', 'skl', 'c', 0, [['loseHp', 3], ['costDown', 1], ['draw', 1]], { fx: [['loseHp', 2], ['costDown', 1], ['draw', 1]] });
  def('soulburn', '魂の燃焼', 'shadow', 'atk', 'u', 1, [['spendCombo'], ['dmg', { b: 4, per: 'spent', m: 3 }], ['heal', { b: 0, per: 'spent', m: 1 }]], { fx: [['spendCombo'], ['dmg', { b: 6, per: 'spent', m: 4 }], ['heal', { b: 0, per: 'spent', m: 1 }]] });
  def('doppel', '影写し', 'shadow', 'skl', 'u', 1, [['copyLast', 1]], { cost: 0 });
  def('miasmafog', '呪いの霧', 'shadow', 'skl', 'u', 1, [['applyAll', 'mark', 2], ['applyAll', 'vuln', 1]], { fx: [['applyAll', 'mark', 3], ['applyAll', 'vuln', 2]] });
  def('deathsentence', '死の宣告', 'shadow', 'skl', 'u', 2, [['apply', 'doom', 3]], { cost: 1 }, X);
  def('nightlord', '夜の王', 'shadow', 'pow', 'u', 1, [['self', 'lifesteal', 1]], { fx: [['self', 'lifesteal', 2]] });
  def('shadowmeld', '影溶け', 'shadow', 'skl', 'u', 1, [['block', { b: 5, per: 'missHp10', m: 3 }]], { fx: [['block', { b: 8, per: 'missHp10', m: 3 }]] });
  def('netherecho', '冥界の残響', 'shadow', 'atk', 'r', 2, [['loseHp', 4], ['dmg', 18]], { fx: [['loseHp', 4], ['dmg', 24]] }, E);
  def('deathwaltz', '死の円舞', 'shadow', 'atk', 'r', 2, [['dmgRand', 6, 5]], { fx: [['dmgRand', 8, 5]] });
  def('hollowking', '瘴気の王', 'shadow', 'pow', 'r', 2, [['self', 'miasma', 1]], { cost: 1 });
  def('soulharvest', '魂の収穫', 'shadow', 'atk', 'r', 1, [['dmg', 9], ['onKill', [['maxHp', 2], ['energy', 1]]]], { fx: [['dmg', 13], ['onKill', [['maxHp', 3], ['energy', 1]]]] });
  def('eclipse', '日蝕', 'shadow', 'skl', 'r', 3, [['applyAll', 'vuln', 3], ['applyAll', 'weak', 3], ['crackAll', 2]], { cost: 2 }, X);
  // 無属性: どのデッキにも入る道具たち
  def('quickstep', '踏み込み', 'n', 'skl', 'c', 0, [['block', 3], ['combo', 1]], { fx: [['block', 5], ['combo', 1]] });
  def('steady', '構え直し', 'n', 'skl', 'c', 1, [['block', 6]], { fx: [['block', 9]] }, K);
  def('heavyblow', '重撃', 'n', 'atk', 'c', 2, [['dmg', { b: 12, per: 'grown', m: 6 }]], { fx: [['dmg', { b: 16, per: 'grown', m: 7 }]] });
  def('echoblade', '残響剣', 'n', 'atk', 'c', 1, [['dmg', 6]], { fx: [['dmg', 9]] }, E);
  def('markstrike', '狙い撃ち', 'n', 'atk', 'c', 1, [['dmg', 6], ['apply', 'mark', 2]], { fx: [['dmg', 8], ['apply', 'mark', 3]] });
  def('gambit', '賭け', 'n', 'atk', 'c', 1, [['coin', [['dmg', 18]], [['dmg', 4]]]], { fx: [['coin', [['dmg', 24]], [['dmg', 6]]]] });
  def('mimicry', '模倣', 'n', 'skl', 'u', 1, [['copyLast', 1], ['combo', 1]], { fx: [['copyLast', 1], ['combo', 2], ['draw', 1]] });
  def('momentum', '勢い', 'n', 'skl', 'u', 0, [['spendCombo'], ['energy', { b: 0, per: 'spent5', m: 1 }], ['draw', { b: 0, per: 'spent5', m: 1 }]], { fx: [['spendCombo'], ['energy', { b: 0, per: 'spent5', m: 1 }], ['draw', { b: 1, per: 'spent5', m: 1 }]] });
  def('appraise', '目利き', 'n', 'skl', 'u', 0, [['gold', 20], ['draw', 1]], { fx: [['gold', 30], ['draw', 1]] }, X);
  def('catalyst', '触媒', 'n', 'skl', 'u', 1, [['doubleT']], { cost: 0 });
  def('reflex', '反射神経', 'n', 'skl', 'u', 0, [['block', 4], ['if', 'first', [['draw', 2]]]], { fx: [['block', 6], ['if', 'first', [['draw', 2]]]] });
  def('cardsharp', '手品', 'n', 'skl', 'u', 1, [['costDown', 1, 2]], { fx: [['costDown', 1, 2], ['draw', 1]] });
  def('masterkey', '奥の手', 'n', 'skl', 'r', 0, [['costDownHand', 1]], { fx: [['costDownHand', 1], ['draw', 1]] }, X);
  def('avatar', '化身', 'n', 'pow', 'r', 2, [['self', 'fervor', 2]], { cost: 1 });
  def('omnislash', '全方位斬り', 'n', 'atk', 'r', 2, [['dmgAll', 3, 4]], { fx: [['dmgAll', 4, 4]] });
  def('legendstrike', '伝説の一撃', 'n', 'atk', 'r', 3, [['dmg', { b: 20, per: 'grown', m: 20 }]], { fx: [['dmg', { b: 28, per: 'grown', m: 24 }]] }, { ult: true, retain: true });
  def('mirrorworld', '鏡の世界', 'n', 'skl', 'r', 2, [['self', 'dbl', 2]], { cost: 1 }, X);

  // ---- 奥義 (ult): 溜めた資源を一度に吐き出して超大ダメージ。溜めるリスクと、使うと資源を失う代償がある ----
  const U = { ult: true };
  def('hellburst', '獄炎爆砕', 'fire', 'atk', 'r', 2, [['dmg', { b: 0, per: 'tBurn', m: 5 }], ['clearT', 'burn']], { fx: [['dmg', { b: 0, per: 'tBurn', m: 7 }], ['clearT', 'burn']] }, U);
  def('glacialtomb', '氷葬', 'ice', 'atk', 'r', 2, [['dmg', { b: 0, per: 'block', m: 3 }], ['loseBlock']], { cost: 1 }, U);
  def('thousandbolts', '万雷', 'storm', 'atk', 'r', 2, [['dmgAll', { b: 0, per: 'charge', m: 5 }], ['clearSelf', 'charge']], { fx: [['dmgAll', { b: 0, per: 'charge', m: 6 }], ['clearSelf', 'charge']] }, U);
  def('abyssedge', '冥府の刃', 'shadow', 'atk', 'r', 1, [['loseHpPct', 40], ['dmg', { b: 0, per: 'lost', m: 4 }]], { fx: [['loseHpPct', 40], ['dmg', { b: 0, per: 'lost', m: 5 }]] }, Object.assign({ exhaust: true }, U));
  def('skyfall', '天墜', 'n', 'atk', 'r', -1, [['dmg', { b: 0, per: 'x', m: 11 }]], { fx: [['dmg', { b: 8, per: 'x', m: 11 }]] }, Object.assign({ xcost: true, exhaust: true }, U));
  def('titanstrike', '巨神の一撃', 'n', 'atk', 'u', 2, [['dmg', { b: 18, per: 'str', m: 4 }]], { fx: [['dmg', { b: 24, per: 'str', m: 4 }]] }, U);

  // ---- 状態異常カード / 呪い (報酬には出ない) ----
  def('wound', '傷', 'n', 'status', 'x', 0, [], null, { unplayable: true });
  def('daze', '眩暈', 'n', 'status', 'x', 0, [], null, { unplayable: true, ethereal: true });
  def('slime', '粘液', 'n', 'status', 'x', 1, [], null, X);
  def('curse', '呪い', 'n', 'curse', 'x', 0, [], null, { unplayable: true });

  G.CARDS = C;
  G.STARTER = { fire: 'spark', ice: 'frostguard', storm: 'jolt', shadow: 'nightcut' };

  /** カードインスタンス {id, up} → 強化を反映した定義 */
  G.cardDef = function (inst) {
    const d = C[inst.id];
    if (!inst.up || !d.up) return d;
    if (!d._u) d._u = Object.assign({}, d, d.up, { up: null, _u: null, upgraded: true });
    return d._u;
  };

  function fxNeedsTarget(fx) {
    for (let i = 0; i < fx.length; i++) {
      const op = fx[i], k = op[0];
      if (k === 'dmg' || k === 'apply' || k === 'crack' || k === 'freeze' || k === 'doubleT') return true;
      if (k === 'coin' && (fxNeedsTarget(op[1]) || fxNeedsTarget(op[2]))) return true;
      for (let j = 1; j < op.length; j++) {
        const v = op[j];
        if (v && typeof v === 'object' && !Array.isArray(v) && v.per && v.per[0] === 't') return true;
      }
      if (k === 'if' && (op[1][0] === 't' || fxNeedsTarget(op[2]))) return true;
      if (k === 'onKill') return true;
    }
    return false;
  }
  Object.keys(C).forEach(function (id) { C[id].target = fxNeedsTarget(C[id].fx); });

  /** 報酬に出るカードID一覧 */
  G.cardPool = function (filter) {
    return Object.keys(C).filter(function (id) {
      const d = C[id];
      return (d.rar === 'c' || d.rar === 'u' || d.rar === 'r') && (!filter || filter(d));
    });
  };
})(globalThis.G);
