/* data-rpg.js — 長編RPGの骨組み (v6) のデータ。中身を足すときはこのファイルだけ触ればよいようにまとめてある。
   町のマップ / 仲間 / スキル / 属性の加護と陣 / 装備枠 / 実績 / 物語の台詞 / 依頼の連作 / 章 */
(function (G) {
  'use strict';
  const M = G.MAPS = G.MAPS || {};

  // ---------------- 町「ルミナ」 ----------------
  // 文字: i宿屋 s道具屋 k鍛冶屋 g合成屋 t酒場 b冒険者ギルド a闘技場 l書庫 m師範 e長老 n町の人 h学者 c看板 x町の出口
  // 店の人は自分の家の戸口に立つ。家は houses で置き、その下のマスは H (通れない) になる。
  // 家の屋根の色・壁の看板の絵・頭上の名札で、遠くからでも何の店か分かるようにする。
  M.town = {
    name: '光の町　ルミナ', act: 0, theme: 'town', dark: false, next: null, town: true,
    rows: [
      '################################',
      '##T#####T#####T#####T#####T#####',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#....i......s......k......g....#',
      '#..............................#',
      '#.,,,,,,,,,,,,,,,,,,,,,,,,,,,,.#',
      '#..............e,..............#',
      '#............o~~~~o............#',
      '#............o~~~~o.n..........#',
      '#..............,,..............#',
      '#.,,,a,,,,,,,,,,,,,,,,,,,h,,,,.#',
      '#..............,,..............#',
      '#..............,,..............#',
      '#..............,,..............#',
      '#..............,,..............#',
      '#..............,,..............#',
      '#....t......b..,@..l......m....#',
      '#............c.,,..............#',
      '#############.,,,,.#############',
      '##############.,,.##############',
      '##############.x..##############',
      '################################'
    ],
    // x,y = 左上のマス、w,h = 大きさ。roof = 屋根の色 (明るい・普通・暗い)、icon = 壁の看板の絵、label = 頭上の名札
    // style: 'house' 木と漆喰の家 / 'stone' 石造り (闘技場)
    houses: [
      { svc: 'inn', x: 3, y: 3, w: 5, h: 4, label: '宿屋', icon: 'bed', roof: ['#f07a5a', '#c04a34', '#7a2418'] },
      { svc: 'shop', x: 10, y: 3, w: 5, h: 4, label: '道具屋', icon: 'potion', roof: ['#7ad08a', '#3a9a5a', '#1e5a36'] },
      { svc: 'smith', x: 17, y: 3, w: 5, h: 4, label: '鍛冶屋', icon: 'hammer', roof: ['#9aa0c0', '#5a5f8c', '#30345a'], chimney: true },
      { svc: 'synth', x: 24, y: 3, w: 5, h: 4, label: '合成屋', icon: 'cauldron', roof: ['#c8a0ff', '#8a50d8', '#44208a'] },
      { svc: 'arena', x: 2, y: 10, w: 7, h: 4, label: '闘技場', icon: 'swords', roof: ['#d8d0c0', '#a09880', '#5a5448'], style: 'stone' },
      { svc: 'scholar', x: 23, y: 10, w: 5, h: 4, label: '学者の家', icon: 'scroll', roof: ['#e8c070', '#b08030', '#6a4818'] },
      { svc: 'tavern', x: 3, y: 16, w: 5, h: 4, label: '酒場', icon: 'mug', roof: ['#d89058', '#9a5a2c', '#5e3218'] },
      { svc: 'guild', x: 10, y: 16, w: 5, h: 4, label: 'ギルド', icon: 'flag', roof: ['#6ab0f0', '#2a5cb0', '#1d2e5a'] },
      { svc: 'library', x: 17, y: 16, w: 5, h: 4, label: '書庫', icon: 'book', roof: ['#7ab08a', '#2e5a3a', '#1a3a22'] },
      { svc: 'skills', x: 24, y: 16, w: 5, h: 4, label: '道場', icon: 'fist', roof: ['#f0ece0', '#b8b0a0', '#6a6458'] }
    ],
    ents: {
      '@': { t: 'start' },
      i: { t: 'npc', svc: 'inn', look: 'inn', name: '宿屋のおかみ', text: ['宿屋へようこそ。泊まればHPが全快して、朝になるよ。'] },
      s: { t: 'npc', svc: 'shop', look: 'shop', name: '道具屋', text: ['道具屋だよ。カードと道具を売ってる。品物は毎朝入れ替えさ。'] },
      k: { t: 'npc', svc: 'smith', look: 'smith', name: '鍛冶屋', text: ['鍛冶屋だ。カードの強化（＋、＋＋）も、削るのも、作り変えるのも任せな。'] },
      g: { t: 'npc', svc: 'synth', look: 'synth', name: '合成屋', text: ['合成屋さ。同じカード2枚で1枚の強いカードに。同じ属性3枚なら別のカードに化ける。'] },
      t: { t: 'npc', svc: 'tavern', look: 'tavern', name: '酒場の主人', text: ['酒場へようこそ。仲間を雇えば、そいつのカードが戦闘に混ざるぜ。'] },
      b: { t: 'npc', svc: 'guild', look: 'guild', name: '冒険者ギルド', text: ['冒険者ギルドです。依頼の報告と称号の確認はこちらで。'] },
      a: { t: 'npc', svc: 'arena', look: 'arena', name: '闘技場の番人', text: ['闘技場だ。強敵と3連戦、1日1回。勝てば賞金が出るぞ。'] },
      l: { t: 'npc', svc: 'library', look: 'library', name: '書庫の司書', text: ['書庫です。集めたカード・出会った魔物・実績を読み返せます。'] },
      m: { t: 'npc', svc: 'skills', look: 'master', name: '師範', text: ['道場の師範だ。レベルが上がるとSPが増える。SPで技を覚えていけ。'] },
      e: { t: 'npc', svc: 'elder', look: 'elder', name: '長老', text: ['よく来た、元素使いよ。'] },
      h: { t: 'npc', svc: 'scholar', look: 'scholar', name: '学者セージ', text: ['ふむ……。'] },
      n: { t: 'npc', look: 'villager', name: '町の人', text: ['夜になると深淵の魔物は強くなるけど、そのぶん稼げるらしいよ。', '宿屋で寝れば朝になる。'] },
      c: { t: 'sign', text: ['光の町ルミナ。', '店は屋根の上の名札と、戸口の看板の絵で見分けられる。話すときは戸口に立つ人の前へ。', '南の門から外へ。行き先は地図で選ぶ。'] },
      x: { t: 'exit', text: ['町の外へ'] }
    }
  };
  G.TOWN_MAP = 'town';
  G.FIRST_MAP = 'town';
  // 家の建つマスを H (通れない・絵は家が上から描く) にする
  M.town.rows = (function (rows, houses) {
    const g = rows.map(function (r) { return r.split(''); });
    houses.forEach(function (hs) {
      for (let y = hs.y; y < hs.y + hs.h; y++) for (let x = hs.x; x < hs.x + hs.w; x++) g[y][x] = 'H';
    });
    return g.map(function (r) { return r.join(''); });
  })(M.town.rows, M.town.houses);

  // ---------------- ダンジョンへの追加 (仕掛け・隠し部屋・罠) ----------------
  // 地形: % いばら(火で燃やす) ^ 深い水(氷で凍らせる) ! 雷の封印扉(雷で開く) ? 闇の帳(影で払う)
  //       * ひびの入った壁(調べると隠し通路) _ 隠れた罠(踏むと少しダメージ)
  function carve(id, list) {
    const rows = M[id].rows.map(function (r) { return r.split(''); });
    list.forEach(function (p) { rows[p[1]][p[0]] = p[2]; });
    M[id].rows = rows.map(function (r) { return r.join(''); });
  }
  carve('b1', [[17, 25, '<'], [32, 22, '%'], [33, 22, 'f'], [6, 10, '*'], [4, 8, '.'], [5, 8, 'j'], [6, 8, '.'], [7, 8, 'b'], [8, 8, '.'], [5, 9, '.'], [6, 9, '.'], [7, 9, '.'], [8, 18, '_']]);
  Object.assign(M.b1.ents, {
    f: { t: 'chest', item: { card: 'element' } },
    j: { t: 'chest', item: { relic: 1 } },
    b: { t: 'item', id: 'note', name: '古い手記', text: ['ほこりをかぶった手記を見つけた。', '「古い手記」を手に入れた。学者セージに届けよう。'] }
  });
  M.b1.prev = '@world';
  carve('b2', [[20, 13, '^'], [21, 13, '.'], [22, 13, 'f'], [4, 9, '*'], [3, 9, '.'], [2, 9, 'u'], [14, 17, '_']]);
  Object.assign(M.b2.ents, { f: { t: 'chest', item: { card: 'rare' } }, u: { t: 'chest', item: { maxHp: 8 } } });
  carve('b3', [[12, 20, '!'], [12, 21, '.'], [12, 22, '.'], [12, 23, 'f'], [22, 20, '?'], [22, 21, '.'], [22, 22, 'h'], [8, 19, '_'], [20, 19, '_']]);
  Object.assign(M.b3.ents, { f: { t: 'chest', item: { relic: 1 } }, h: { t: 'chest', item: { card: 'rare' } } });

  // 深層: クリア後に開く同じ迷宮の強化版 (敵が強く、宝も良い)
  ['b1', 'b2', 'b3'].forEach(function (id, i) {
    const src = M[id];
    M['d' + (i + 1)] = Object.assign({}, src, {
      name: '深層' + (i + 1) + '階　' + src.name.split('　')[1], deep: true,
      next: i < 2 ? 'd' + (i + 2) : null, prev: i === 0 ? '@world' : undefined,
      ents: Object.assign({}, src.ents)
    });
  });

  G.OBSTACLES = {
    '%': { el: 'fire', name: 'いばら', open: '炎でいばらを焼き払った！', need: '燃やせそうないばらだ。火の力があれば……' },
    '^': { el: 'ice', name: '深い水', open: '水面を凍らせて道を作った！', need: '深い水だ。凍らせることができれば渡れそうだ……' },
    '!': { el: 'storm', name: '雷の封印扉', open: '雷の力で封印が解けた！', need: '雷の紋章が刻まれた扉だ。雷の力が要る……' },
    '?': { el: 'shadow', name: '闇の帳', open: '影の力で帳を払った！', need: '濃い闇が道をふさいでいる。影の力があれば……' }
  };
  G.FIELD_SKILL_CARDS = 4;   // デッキにその属性のカードが何枚あれば、属性の力で道を開けるか

  // ---------------- 装備枠 ----------------
  G.SLOTS = { weapon: { name: '武器', n: 1 }, armor: { name: '防具', n: 1 }, acc: { name: '装飾品', n: 2 } };
  const RS = { whetstone: 'weapon', fang: 'weapon', skull: 'weapon', rod: 'weapon', fan: 'weapon', core: 'weapon', engine: 'weapon',
    crest: 'armor', spikemail: 'armor', frostring: 'armor', hourglass: 'armor', dragonheart: 'armor', ironheart: 'armor' };
  Object.keys(G.RELICS).forEach(function (id) {
    const r = G.RELICS[id];
    r.slot = RS[id] || 'acc';
    r.desc = r.desc.replace(/帯電/g, '連鎖').replace(/弱体/g, '攻撃ダウン').replace(/脆弱/g, '被ダメ増').replace(/守り(\d)/g, '守り$1');
  });

  // ---------------- 仲間 ----------------
  // 仲間は一緒に勝つたびに育つ。Lv2 カードが＋ / Lv3 支援が強くなる / Lv4 新しい技を覚える / Lv5 カードが＋＋ になり支援が最大に
  // bonus は Lv1・Lv3・Lv5 の3段階 (戦闘開始時の支援)。winHeal も同じく3段階
  G.COMP_EXP = [0, 3, 7, 12, 18];   // Lv1..5 に必要な「一緒に勝った回数」(累計)
  G.COMP_MAX = 5;
  G.COMPANIONS = {
    garo: { name: '剣士ガロ', cards: ['c_slash', 'c_cover', 'c_rally'], card4: 'c_counter', req: null,
      bonus: [{ block: 4 }, { block: 8 }, { block: 10, str: 1 }],
      desc: ['戦闘開始時ブロック4。', '戦闘開始時ブロック8。', '戦闘開始時ブロック10・力1。'],
      grow: 'ガロ「腕が上がった。もっと前に出られる」',
      lines: ['ガロ「背中は任せろ」', 'ガロ「夜は魔物が手ごわい。気を抜くな」', 'ガロ「ここ、空気が変わったな」'] },
    mina: { name: '癒し手ミナ', cards: ['c_mend', 'c_bless', 'c_light'], card4: 'c_sanct', req: null,
      winHeal: [5, 9, 12], bonus: [null, null, { block: 4 }],
      desc: ['戦闘に勝つとHP+5。', '戦闘に勝つとHP+9。', '戦闘に勝つとHP+12。戦闘開始時ブロック4。'],
      grow: 'ミナ「癒しの力が強くなったみたい」',
      lines: ['ミナ「無理しないでね。回復なら任せて」', 'ミナ「この先、嫌な気配がする……」', 'ミナ「少し休んでいく？」'] },
    rook: { name: '狩人ルク', cards: ['c_arrow', 'c_snipe', 'c_scout'], card4: 'c_volley', req: 'b1boss',
      bonus: [{ draw1: 1 }, { draw1: 1, energy1: 1 }, { draw1: 2, energy1: 1 }],
      desc: ['最初のターン1枚多く引く。', '最初のターン1枚多く引き、エネルギー+1。', '最初のターン2枚多く引き、エネルギー+1。'],
      grow: 'ルク「弓の引きが軽くなった。次はもっと当てる」',
      lines: ['ルク「足跡がある。近いぞ」', 'ルク「ブレイクした奴は俺が撃ち抜く」', 'ルク「隠し通路の匂いがするな」'] }
  };
  /** 仲間のレベル (1..5) と次までの残り勝利数 */
  G.compLv = function (run, id) {
    const w = (run.compx || {})[id] || 0;
    let lv = 1;
    while (lv < G.COMP_MAX && w >= G.COMP_EXP[lv]) lv++;
    return lv;
  };
  G.compNext = function (run, id) { const lv = G.compLv(run, id); return lv >= G.COMP_MAX ? 0 : G.COMP_EXP[lv] - ((run.compx || {})[id] || 0); };
  /** 段階 (0..2): Lv1-2 → 0, Lv3-4 → 1, Lv5 → 2 */
  G.compTier = function (lv) { return lv >= 5 ? 2 : lv >= 3 ? 1 : 0; };
  G.compCards = function (id, lv) { const c = G.COMPANIONS[id]; return lv >= 4 ? c.cards.concat([c.card4]) : c.cards.slice(); };
  G.compUp = function (lv) { return lv >= 5 ? 2 : lv >= 2 ? 1 : 0; };
  G.COMP_NEXT_TEXT = ['', '', 'カードが＋になる', '支援が強くなる', '新しい技を覚える', 'カードが＋＋になり、支援が最大になる'];
  G.COMP_GROW_TEXT = ['', '', '仲間のカードが＋になった', '支援が強くなった', '新しい技を覚えた', 'カードが＋＋になり、支援が最大になった'];

  // ---------------- スキル (師範で覚える。レベルが上がるたび SP+1) ----------------
  G.SKILLS = [
    { id: 'vit1', name: '頑丈', cost: 1, req: null, desc: '最大HP+8', eff: { maxHp: 8 } },
    { id: 'guard', name: '先手の守り', cost: 1, req: null, desc: '戦闘開始時、ブロック5', eff: { block: 5 } },
    { id: 'power', name: '怪力', cost: 2, req: 'vit1', desc: '戦闘開始時、力1', eff: { str: 1 } },
    { id: 'focus', name: '集中', cost: 2, req: 'guard', desc: '最初のターン、カードを1枚多く引く', eff: { draw1: 1 } },
    { id: 'vit2', name: '鋼の体', cost: 2, req: 'vit1', desc: '最大HP+12', eff: { maxHp: 12 } },
    { id: 'mend', name: '戦後の手当て', cost: 2, req: 'vit2', desc: '戦闘に勝つとHP+4', eff: { winHeal: 4 } },
    { id: 'frenzy', name: '乱舞の極意', cost: 3, req: 'power', desc: '乱舞のダメージ+25%', eff: { allout: 0.25 } },
    { id: 'surge', name: '魔力の泉', cost: 3, req: 'focus', desc: '最初のターン、エネルギー+1', eff: { energy1: 1 } },
    { id: 'el_fire', name: '火の心得', cost: 2, req: null, el: 'fire', desc: '戦闘開始時、敵全体に燃焼3', eff: { burnAll: 3 } },
    { id: 'el_ice', name: '氷の心得', cost: 2, req: null, el: 'ice', desc: '戦闘開始時、ブロック6', eff: { block: 6 } },
    { id: 'el_storm', name: '雷の心得', cost: 2, req: null, el: 'storm', desc: '戦闘開始時、連鎖2', eff: { charge: 2 } },
    { id: 'el_shadow', name: '影の心得', cost: 2, req: null, el: 'shadow', desc: '戦闘開始時、敵全体に毒4', eff: { poisonAll: 4 } }
  ];

  // ---------------- 属性の加護 (デッキのテーマ) と陣 (主属性+副属性) ----------------
  G.RESO_MAIN_N = 8; G.RESO_SUB_N = 4;
  G.RESO_MAIN = {
    fire: { name: '火の加護', desc: '戦闘開始時、敵全体に燃焼3', eff: { burnAll: 3 } },
    ice: { name: '氷の加護', desc: '戦闘開始時、ブロック6', eff: { block: 6 } },
    storm: { name: '雷の加護', desc: '戦闘開始時、連鎖2', eff: { charge: 2 } },
    shadow: { name: '影の加護', desc: '戦闘開始時、敵全体に毒4', eff: { poisonAll: 4 } }
  };
  G.RESO_PAIR = {
    'fire+ice': { name: '蒸気の陣', desc: '乱舞のダメージ+25%', eff: { allout: 0.25 } },
    'fire+storm': { name: '爆雷の陣', desc: '戦闘開始時、力1', eff: { str: 1 } },
    'fire+shadow': { name: '黒炎の陣', desc: '戦闘開始時、敵全体に燃焼2と毒2', eff: { burnAll: 2, poisonAll: 2 } },
    'ice+storm': { name: '雷氷の陣', desc: '最初のターン、カードを1枚多く引く', eff: { draw1: 1 } },
    'ice+shadow': { name: '霜夜の陣', desc: '戦闘開始時、ブロック8', eff: { block: 8 } },
    'shadow+storm': { name: '闇雷の陣', desc: '最初のターン、エネルギー+1', eff: { energy1: 1 } }
  };
  // 属性レベル: その属性のカードを使った回数で上がる。Lv ごとにキーワードの数値+1
  G.EL_LV_STEPS = [15, 45, 90, 150, 230];

  // ---------------- 時間 ----------------
  G.TIME = { DAY: 240, NIGHT_FROM: 160, NIGHT_HP: 1.15, NIGHT_REWARD: 1.3 };

  // ---------------- 実績・称号 ----------------
  G.ACHIEVEMENTS = [
    { id: 'firstwin', name: '初陣', desc: '戦闘に初めて勝つ', test: function (r) { return r.stats.battles + r.stats.elites + r.stats.bosses >= 1; } },
    { id: 'pre10', name: '影より速く', desc: '先制で10回戦う', test: function (r) { return r.stats.pre >= 10; } },
    { id: 'allout10', name: '乱舞の達人', desc: '乱舞を10回使う', test: function (r) { return r.stats.allouts >= 10; } },
    { id: 'finish', name: 'フィニッシャー', desc: 'フィニッシュを決める', test: function (r) { return (r.stats.finishes || 0) >= 1; } },
    { id: 'combo40', name: '連撃の嵐', desc: '1回の戦闘で40コンボ', test: function (r) { return r.stats.maxCombo >= 40; } },
    { id: 'hit150', name: '一撃必殺', desc: '一撃で150ダメージ', test: function (r) { return r.stats.bestHit >= 150; } },
    { id: 'union10', name: '合体の妙', desc: '合体技を10回出す', test: function (r) { return (r.stats.unions || 0) >= 10; } },
    { id: 'lv10', name: '一人前', desc: 'レベル10になる', test: function (r) { return r.lv >= 10; } },
    { id: 'friend', name: '仲間とともに', desc: '仲間を雇う', test: function (r) { return !!r.comp; } },
    { id: 'hidden2', name: '探検家', desc: '隠し部屋を2つ見つける', test: function (r) { return Object.keys(r.found || {}).length >= 2; } },
    { id: 'arena', name: '闘技場の覇者', desc: '闘技場の3連戦を制する', test: function (r) { return !!(r.flags && r.flags.arenaWin); } },
    { id: 'sage', name: '学者の友', desc: '学者セージの依頼をすべて果たす', test: function (r) { return (r.flags && r.flags.sage) >= 3; } },
    { id: 'ch1', name: '深淵を越えし者', desc: '第1章をクリアする', test: function (r) { return !!(r.flags && r.flags.clear); } },
    { id: 'deep', name: '深層の王', desc: '深層の主を倒す', test: function (r) { return !!(r.flags && r.flags.deepClear); } },
    { id: 'master', name: '使い手', desc: '属性レベル3に到達する', test: function (r) { return ['fire', 'ice', 'storm', 'shadow'].some(function (el) { return G.elLevel(r, el) >= 3; }); } }
  ];

  // ---------------- 物語 ----------------
  G.STORY = {
    intro: ['光の町ルミナ。', '町の北にある「元素の深淵」から、魔物があふれ出すようになった。', 'あなたは元素の力を操る旅人。長老に呼ばれてこの町に来た。', '（デモ版）手持ちは、長い旅の果てに組み上がる「完成形デッキ」。属性の力を極めた一揃いだ。', '店は屋根の上の名札で分かる。まずは広場の噴水の前にいる長老に話を聞こう。'],
    elder0: ['よく来た、元素使いよ。', '深淵の最下層に「深淵の王」が目を覚ました。王を倒し、この町に光を取り戻してほしい。', '町の南の門から外へ出て、地図で「元素の深淵」を選ぶのだ。', '倒れても、この町の宿屋で目を覚ます。恐れず挑むがいい。'],
    elder1: ['深淵の様子はどうだ？', '師範に技を習い、酒場で仲間を探すとよい。', '夜は魔物が強くなるが、得られるものも多いぞ。'],
    elderClear: ['見事だ……深淵の王は倒れた。', 'だが、元素の乱れは各地に広がっている。', '次はどちらへ向かう？　選んだ地の元素が、お前に力を貸すだろう。'],
    elderAfter: ['第2章の旅立ちの準備は進んでいるか？', '（デモ版はここまで。深層や闘技場で腕を磨こう）'],
    chapter1: '第1章　深淵の目覚め',
    chapter2: '第2章　広がる乱れ（準備中）'
  };
  G.ROUTES = {
    volcano: { name: '灼熱の火山', el: 'fire', desc: '火の元素が荒れ狂う山。（第2章で行ける予定）' },
    glacier: { name: '凍てつく氷原', el: 'ice', desc: '氷の元素が眠る大地。（第2章で行ける予定）' }
  };
  G.CHAT = {
    enter: { b1: '灯りがあるうちは、まだ平気そうだ。', b2: '冷える……足元に気をつけよう。', b3: 'ここが最下層……空気が重い。', d1: '深層……さっきまでとは別物だ。' },
    night: '日が暮れた。魔物の気配が濃くなっている。',
    lowHp: '傷が深い……一度町に戻るのも手だ。',
    levelUp: '体が軽い。強くなっているのがわかる。'
  };

  // 学者セージの依頼 (連作)
  G.SAGE = [
    { text: ['わしは学者のセージ。深淵の古い記録を探しておる。', '地下1階のどこかに「ひびの入った壁」があるはずじゃ。その奥にある古い手記を持ってきてくれんか。'] },
    { text: ['おお、これじゃ！　ありがとう。', '手記によると、地下2階の強敵が「鍵」を守っておるらしい。', '地下2階の強敵を倒してきてくれ。'] },
    { text: ['倒したか！　これで謎が解けた。', 'お礼にこの「宝の地図」をやろう。隠し部屋の場所が地図に記される。', 'それと、わしの秘蔵の品も持っていけ。'] }
  ];
  // ---------------- 完成形デッキ (デモ用) ----------------
  // 長編の到達点は「その属性ならではの力を極めた」デッキ。コンボやヒット数ではなく、属性の2つの能力が主役。
  //   火: 燃焼 (毎ターン勝手に燃える) と 余波 (倒した余りが隣へ)   氷: 氷壁 (盾が残る) と 凍結 (行動を止める)
  //   雷: 連鎖 (ターン終わりに全体へ雷) と 残響 (次のターンもう一度) 影: 毒 (じわじわ削る) と 吸収 (殴って回復)
  // デモはその到達点を最初から触ってもらう (最初の3分で一番おいしい所を見せる)。単属性で加護も必ず付く。[id, 強化段階, 枚数]
  G.DEMO_DECK = true;
  G.DEMO_DECKS = {
    fire: {
      name: '劫火の王', ace: 'hellburst', keys: ['燃焼', '余波'],
      lead: '毎ターン勝手に燃え広がる炎を積み上げ、獄炎爆砕で一気に爆ぜさせる。倒した余りは隣の敵へ飛ぶ。',
      cards: [['pyre', 2, 1], ['ember', 2, 1], ['ifrit', 2, 1], ['hellburst', 2, 1], ['inferno', 2, 1], ['spread', 2, 1], ['detonate', 2, 1],
        ['rebirth', 1, 1], ['sweepfire', 2, 1], ['fireball', 2, 2], ['flamewall', 2, 2], ['emberguard', 2, 2]]
    },
    ice: {
      name: '永久氷壁', ace: 'glacialtomb', keys: ['氷壁', '凍結'],
      lead: '消えない氷の盾を何重にも積み、敵は凍らせて動かさない。積んだ盾はそのまま雪崩と氷葬で叩きつける。',
      cards: [['permafrost', 1, 1], ['frostward', 2, 1], ['glacier', 2, 1], ['iceshell', 2, 2], ['coldsnap', 2, 2], ['icelattice', 2, 1],
        ['avalanche', 2, 1], ['glacialtomb', 2, 1], ['coldmoon', 2, 1], ['frostbite', 2, 1], ['freezeray', 2, 1], ['timestop', 1, 1], ['composure', 2, 1]]
    },
    storm: {
      name: '万雷の主', ace: 'thousandbolts', keys: ['連鎖', '残響'],
      lead: '連鎖を溜めて倍々に増やし、毎ターン終わりに全体へ雷を落とす。残響の雷は次のターンにもう一度鳴る。',
      cards: [['dynamo', 2, 1], ['superconduct', 1, 1], ['capacitor', 2, 1], ['godthunder', 2, 1], ['thousandbolts', 2, 1], ['staticjab', 2, 2],
        ['store', 2, 2], ['thunderguard', 2, 1], ['voltecho', 2, 2], ['infinityarc', 2, 1], ['thunderbolt', 2, 1], ['thor', 2, 1]]
    },
    shadow: {
      name: '冥府の宴', ace: 'netherecho', keys: ['毒', '吸収'],
      lead: '瘴気と毒で敵をじわじわ溶かし、殴るたびに吸い取って倒れない。冥界の残響が次のターンにもう一度斬る。',
      cards: [['hollowking', 2, 1], ['nightlord', 2, 1], ['corrode', 2, 1], ['hex', 2, 1], ['eclipse', 2, 1], ['gloom', 2, 2], ['shadowjab', 2, 2],
        ['deathwaltz', 2, 1], ['netherecho', 2, 1], ['soulharvest', 2, 1], ['shadowblade', 2, 1], ['drain', 2, 1], ['veil', 2, 1]]
    }
  };
  G.demoDeckList = function (el) {
    const out = [];
    (G.DEMO_DECKS[el] || G.DEMO_DECKS.fire).cards.forEach(function (c) { for (let i = 0; i < c[2]; i++) out.push({ id: c[0], up: c[1] }); });
    return out;
  };

  G.UNLOCKS = {
    synth: { flag: 'b1boss', text: '合成屋は地下1階の主を倒すと開く。' },
    arena: { flag: 'b2boss', text: '闘技場は地下2階の主を倒すと開く。' }
  };
})(globalThis.G);
