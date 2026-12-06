/* enemies.js — 敵定義・行動パターン・エンカウント表
   move: { n:名前, k:予告種別, d:ダメージ, x:回数, b:ブロック, fx:[...] }
     k: atk / atkdeb / atkblk / blk / buf / deb / spec
     fx: ['p',状態,n] プレイヤーへ  ['s',状態,n] 自身へ  ['all',状態,n] 敵全体へ
         ['allBlock',n]  ['card',id,pile,n]  ['heal',n]  ['cleanse']
   ai(e, c): 次の move キーを返す。e.t=行動回数, e.last/e.last2=直近の行動, e.mem=自由メモ */
(function (G) {
  'use strict';
  const E = {};
  function en(id, name, emoji, hp, moves, ai, o) {
    E[id] = Object.assign({ id: id, name: name, emoji: emoji, hp: hp, moves: moves, ai: ai }, o || {});
  }
  function cyc() { const ks = arguments; return function (e) { return ks[e.t % ks.length]; }; }
  // 重み付きランダム。同じ行動の3連続は避ける
  function rand(table) {
    const keys = Object.keys(table), w = keys.map(function (k) { return table[k]; });
    return function (e, c) {
      for (let i = 0; i < 6; i++) {
        const k = G.wpick(c.rng, keys, w);
        if (!(e.last === k && e.last2 === k)) return k;
      }
      return keys[0];
    };
  }
  function others(e, c) { return c.enemies.filter(function (o) { return o !== e && o.hp > 0; }); }

  // ================= 第1層 =================
  en('slime', 'スライム', '🟢', [20, 24], {
    tackle: { n: '体当たり', k: 'atk', d: 6 },
    goo: { n: '粘液', k: 'atkdeb', d: 3, fx: [['card', 'slime', 'discard', 1]] }
  }, rand({ tackle: 6, goo: 4 }));

  en('bat', '洞窟コウモリ', '🦇', [14, 17], {
    bite: { n: '噛みつき', k: 'atk', d: 3, x: 2 },
    screech: { n: '超音波', k: 'deb', fx: [['p', 'weak', 1]] }
  }, cyc('bite', 'bite', 'screech'));

  en('goblin', 'ゴブリン', '👺', [26, 30], {
    warcry: { n: '雄叫び', k: 'buf', fx: [['s', 'str', 2]] },
    slash: { n: '斬りつけ', k: 'atk', d: 7 },
    guard: { n: '盾構え', k: 'atkblk', d: 4, b: 5 }
  }, function (e, c) { return e.t === 0 ? 'warcry' : rand({ slash: 6, guard: 4 })(e, c); });

  en('sporecap', '胞子キノコ', '🍄', [22, 26], {
    spores: { n: '胞子', k: 'deb', fx: [['p', 'vuln', 2]] },
    headbutt: { n: '頭突き', k: 'atk', d: 8 }
  }, cyc('spores', 'headbutt', 'headbutt'));

  en('rockimp', '岩小鬼', '🪨', [28, 32], {
    harden: { n: '硬化', k: 'blk', b: 8, fx: [['s', 'str', 1]] },
    hurl: { n: '岩投げ', k: 'atk', d: 10 }
  }, cyc('harden', 'hurl'));

  en('wisp', '火の精', '🔥', [16, 20], {
    emberbolt: { n: '火の粉', k: 'atkdeb', d: 4, fx: [['p', 'burn', 2]] },
    flare: { n: '燃え上がる', k: 'buf', fx: [['s', 'str', 2]] }
  }, cyc('emberbolt', 'flare', 'emberbolt'));

  // ================= 第2層 =================
  en('skeleton', '骸骨剣士', '💀', [46, 52], {
    slash: { n: '斬撃', k: 'atk', d: 10 },
    flurry: { n: '乱れ斬り', k: 'atk', d: 6, x: 2 },
    guard: { n: '骨の盾', k: 'atkblk', d: 5, b: 10 }
  }, rand({ slash: 4, flurry: 3, guard: 3 }));

  en('shaman', '呪術師', '🧙', [38, 44], {
    chant: { n: '鼓舞の詠唱', k: 'buf', fx: [['all', 'str', 1]] },
    bolt: { n: '呪弾', k: 'atk', d: 8 },
    curse: { n: '衰弱の呪い', k: 'deb', fx: [['p', 'frail', 2], ['p', 'weak', 1]] }
  }, cyc('chant', 'bolt', 'curse', 'bolt'));

  en('frostwolf', '氷狼', '🐺', [38, 44], {
    bite: { n: '連続噛み', k: 'atk', d: 4, x: 3 },
    howl: { n: '遠吠え', k: 'buf', b: 6, fx: [['s', 'str', 2]] }
  }, cyc('bite', 'howl', 'bite'));

  en('mimic', 'ミミック', '🧰', [58, 66], {
    lid: { n: '擬態', k: 'blk', b: 12 },
    chomp: { n: '噛み砕く', k: 'atk', d: 16 },
    swallow: { n: '丸呑み', k: 'atkdeb', d: 9, fx: [['card', 'wound', 'discard', 1]] }
  }, function (e) { return e.t === 0 ? 'lid' : (e.t % 2 === 1 ? 'chomp' : 'swallow'); });

  en('spider', '影蜘蛛', '🕷️', [36, 42], {
    web: { n: '粘糸', k: 'atkdeb', d: 5, fx: [['p', 'frail', 2]] },
    fang: { n: '毒牙', k: 'atkdeb', d: 8, fx: [['p', 'burn', 3]] }
  }, rand({ web: 4, fang: 6 }));

  // ================= 第3層 =================
  en('armor', '魔導鎧', '🛡️', [78, 86], {
    smash: { n: '鉄拳', k: 'atk', d: 14 },
    fortify: { n: '魔力充填', k: 'buf', b: 14, fx: [['s', 'str', 2]] }
  }, cyc('smash', 'smash', 'fortify'), { init: { thorns: 3 } });

  en('roc', '嵐鳥', '🦅', [68, 76], {
    peck: { n: '連続突き', k: 'atk', d: 4, x: 4 },
    soar: { n: '急上昇 (次に急降下)', k: 'spec', b: 8 },
    dive: { n: '急降下', k: 'atk', d: 23 }
  }, cyc('peck', 'soar', 'dive'));

  en('eye', '深淵の眼', '👁️', [62, 70], {
    gaze: { n: '狂気の凝視', k: 'deb', fx: [['card', 'daze', 'draw', 2], ['p', 'vuln', 1]] },
    ray: { n: '衰弱光線', k: 'atkdeb', d: 12, fx: [['p', 'weak', 1]] },
    beam: { n: '破壊光線', k: 'atk', d: 16 }
  }, cyc('gaze', 'ray', 'beam'));

  en('drake', '竜人', '🐲', [84, 92], {
    roar: { n: '咆哮', k: 'buf', b: 8, fx: [['s', 'str', 3]] },
    breath: { n: '火炎の息', k: 'atkdeb', d: 10, fx: [['p', 'burn', 4]] },
    claw: { n: '竜爪', k: 'atk', d: 15 }
  }, function (e, c) { return e.t % 4 === 0 ? 'roar' : rand({ breath: 5, claw: 5 })(e, c); });

  en('acolyte', '闇の信徒', '🧛', [50, 56], {
    rite: { n: '闇の儀式', k: 'buf', fx: [['s', 'ritual', 1]] },
    stab: { n: '短剣', k: 'atk', d: 8 }
  }, function (e) { return e.t === 0 ? 'rite' : 'stab'; });

  // ================= エリート =================
  en('ogre', '大鬼', '👹', [78, 84], {
    bellow: { n: '怒号', k: 'buf', fx: [['s', 'str', 2]] },
    club: { n: '棍棒', k: 'atk', d: 13 },
    stomp: { n: '地響き', k: 'atkdeb', d: 7, fx: [['p', 'weak', 2]] }
  }, function (e) { return e.t === 0 ? 'bellow' : ['club', 'club', 'stomp'][(e.t - 1) % 3]; },
  { elite: true, init: { enrage: 1 } });

  en('gravekeeper', '墓守', '⚰️', [70, 76], {
    dirge: { n: '葬送歌', k: 'buf', fx: [['s', 'ritual', 2]] },
    scythe: { n: '大鎌', k: 'atk', d: 9 },
    chill: { n: '墓場の冷気', k: 'atkdeb', d: 5, fx: [['p', 'frail', 2]] }
  }, function (e, c) { return e.t === 0 ? 'dirge' : rand({ scythe: 65, chill: 35 })(e, c); },
  { elite: true });

  en('icewitch', '氷の魔女', '🧝', [105, 115], {
    freeze: { n: '凍結の呪文', k: 'deb', b: 12, fx: [['p', 'weak', 2], ['p', 'frail', 2]] },
    bolts: { n: '氷弾', k: 'atk', d: 9, x: 2 },
    storm: { n: '氷嵐', k: 'atk', d: 16 }
  }, cyc('freeze', 'bolts', 'storm'), { elite: true });

  en('irongiant', '鉄の巨人', '🤖', [120, 130], {
    jab: { n: '鉄拳', k: 'atk', d: 12 },
    windup: { n: '振りかぶり (次に粉砕)', k: 'spec', b: 15 },
    crush: { n: '粉砕', k: 'atk', d: 24 }
  }, cyc('jab', 'windup', 'crush'), { elite: true });

  en('chaosknight', '混沌の騎士', '🗡️', [150, 158], {
    cleave: { n: '二段斬り', k: 'atk', d: 8, x: 2 },
    shield: { n: '闇の盾', k: 'buf', b: 20, fx: [['s', 'str', 3]] },
    execution: { n: '断罪', k: 'atk', d: 26 }
  }, cyc('cleave', 'shield', 'execution'), { elite: true, init: { thorns: 1 } });

  en('archfiend', '大悪魔', '😈', [155, 165], {
    hellfire: { n: '地獄の炎', k: 'atkdeb', d: 14, fx: [['p', 'burn', 4]] },
    curse: { n: '魔眼', k: 'deb', fx: [['card', 'daze', 'draw', 2], ['p', 'vuln', 2]] },
    rend: { n: '引き裂き', k: 'atk', d: 7, x: 3 }
  }, cyc('hellfire', 'curse', 'rend'), { elite: true });

  // ================= ボス =================
  en('warden', '炎の番人', '🌋', [125, 125], {
    stoke: { n: '火を焚べる', k: 'deb', b: 10, fx: [['p', 'burn', 3], ['s', 'str', 1]] },
    lash: { n: '炎の鞭', k: 'atk', d: 11 },
    twin: { n: '双炎', k: 'atkdeb', d: 5, x: 2, fx: [['card', 'wound', 'discard', 1]] },
    erupt: { n: '大噴火', k: 'atk', d: 18 },
    enrage: { n: '激昂', k: 'buf', b: 10, fx: [['cleanse'], ['s', 'str', 2]] }
  }, function (e) {
    if (!e.mem.enr && e.hp * 2 <= e.maxHp) { e.mem.enr = 1; return 'enrage'; }
    e.mem.i = (e.mem.i || 0) + 1;
    return ['stoke', 'lash', 'twin', 'erupt'][(e.mem.i - 1) % 4];
  }, { boss: true });

  function twinAi(seq) {
    return function (e, c) {
      if (!e.mem.solo && others(e, c).length === 0 && c.enemies.length > 1) { e.mem.solo = 1; return 'fury'; }
      e.mem.i = (e.mem.i || 0) + 1;
      return seq[(e.mem.i - 1) % seq.length];
    };
  }
  en('frostsister', '氷姫', '❄️', [105, 105], {
    ward: { n: '氷の加護', k: 'blk', fx: [['allBlock', 10], ['p', 'weak', 1]] },
    spear: { n: '氷槍', k: 'atk', d: 13 },
    nova: { n: 'フロストノヴァ', k: 'atkdeb', d: 7, fx: [['p', 'frail', 2]] },
    fury: { n: '慟哭', k: 'buf', b: 10, fx: [['s', 'str', 4]] }
  }, twinAi(['ward', 'spear', 'nova']), { boss: true });

  en('stormbrother', '雷公', '⚡', [95, 95], {
    barrage: { n: '雷撃連打', k: 'atk', d: 4, x: 3 },
    charge: { n: '蓄電', k: 'buf', fx: [['s', 'str', 2]] },
    thunder: { n: '轟雷', k: 'atkdeb', d: 16, fx: [['p', 'vuln', 1]] },
    fury: { n: '憤激', k: 'buf', b: 10, fx: [['s', 'str', 4]] }
  }, twinAi(['barrage', 'charge', 'thunder']), { boss: true });

  en('abysslord', '深淵の王', '🐙', [260, 260], {
    gaze: { n: '虚無の凝視', k: 'deb', fx: [['card', 'daze', 'draw', 2], ['p', 'vuln', 2]] },
    annihilate: { n: '殲滅', k: 'atk', d: 19 },
    tendrils: { n: '触手乱打', k: 'atk', d: 7, x: 3 },
    mantle: { n: '闇の外套', k: 'buf', b: 25, fx: [['s', 'str', 2]] },
    omen: { n: '終焉の兆し (次に大災厄)', k: 'spec', b: 20 },
    cataclysm: { n: '大災厄', k: 'atk', d: 34 }
  }, function (e) {
    if (e.last === 'omen') return 'cataclysm';
    if (!e.mem.p2 && e.hp * 2 <= e.maxHp) { e.mem.p2 = 1; return 'omen'; }
    e.mem.i = (e.mem.i || 0) + 1;
    return ['gaze', 'annihilate', 'tendrils', 'mantle'][(e.mem.i - 1) % 4];
  }, { boss: true });

  // 弱点 (weak) / 耐性 (res) / シールド (sh: 弱点で削り切るとブレイク)。'n' は無属性 (物理)
  // 見た目から当たりがつけられるように: 炎の敵は氷に弱い、骨や鎧は打撃(無属性)に弱い……
  const AFF = {
    slime: ['fire shadow', '', 2], bat: ['storm n', '', 1], goblin: ['fire shadow', '', 2], sporecap: ['fire', 'storm', 2],
    rockimp: ['ice storm', 'n', 3], wisp: ['ice', 'fire', 1],
    skeleton: ['n fire', 'shadow', 3], shaman: ['n shadow', '', 2], frostwolf: ['fire shadow', 'ice', 3], mimic: ['storm shadow', 'n', 3],
    spider: ['fire', 'shadow', 2],
    armor: ['storm', 'n ice', 4], roc: ['shadow n', 'storm', 3], eye: ['n fire', 'ice', 3], drake: ['ice shadow', 'fire', 4],
    acolyte: ['fire storm', 'shadow', 3],
    ogre: ['shadow ice', '', 4], gravekeeper: ['fire n', 'ice', 4], icewitch: ['fire shadow', 'ice', 4],
    irongiant: ['storm', 'n fire', 5], chaosknight: ['fire ice', 'n', 5], archfiend: ['storm n', 'fire', 5],
    warden: ['ice n', 'fire', 6], frostsister: ['fire storm', 'ice', 5], stormbrother: ['ice shadow', 'storm', 5],
    abysslord: ['n shadow', '', 8]
  };
  Object.keys(AFF).forEach(function (id) {
    const a = AFF[id], d = E[id];
    if (!d) throw new Error('AFF for unknown enemy ' + id);
    d.weak = a[0] ? a[0].split(' ') : []; d.res = a[1] ? a[1].split(' ') : []; d.sh = a[2];
  });
  Object.keys(E).forEach(function (id) { if (!AFF[id]) throw new Error('no AFF for ' + id); });

  G.ENEMIES = E;

  // エンカウント表: act → { easy:[...], hard:[...], elite:[...], boss:[...] }
  G.ENCOUNTERS = [
    {
      easy: [['slime', 'bat'], ['goblin'], ['sporecap', 'bat'], ['wisp', 'wisp'], ['rockimp']],
      hard: [['slime', 'slime', 'bat'], ['goblin', 'wisp'], ['rockimp', 'sporecap'], ['bat', 'bat', 'bat'], ['goblin', 'slime'], ['sporecap', 'wisp', 'bat']],
      elite: [['ogre'], ['gravekeeper']],
      boss: ['warden']
    },
    {
      easy: [['skeleton'], ['mimic'], ['spider', 'spider'], ['frostwolf', 'bat']],
      hard: [['skeleton', 'spider'], ['frostwolf', 'frostwolf'], ['shaman', 'skeleton'], ['mimic', 'spider'], ['shaman', 'frostwolf'], ['skeleton', 'skeleton']],
      elite: [['icewitch'], ['irongiant']],
      boss: ['frostsister', 'stormbrother']
    },
    {
      easy: [['armor'], ['roc', 'acolyte'], ['eye', 'spider'], ['drake']],
      hard: [['armor', 'eye'], ['drake', 'acolyte'], ['roc', 'eye'], ['armor', 'roc'], ['drake', 'eye'], ['acolyte', 'acolyte', 'eye']],
      elite: [['chaosknight'], ['archfiend']],
      boss: ['abysslord']
    }
  ];
})(globalThis.G);
