/* relics.js — レリック定義とイベント定義 (データのみ)
   レリック効果の実体は combat.js / run.js が id で参照する。 */
(function (G) {
  'use strict';
  const R = {};
  function rel(id, name, emoji, pool, desc) { R[id] = { id: id, name: name, emoji: emoji, pool: pool, desc: desc }; }

  // 初期レリック (属性ごと)
  rel('flint', '火打石', '🪔', 'start', '戦闘開始時、敵全体に燃焼4を与える。');
  rel('icecharm', '氷のお守り', '🧊', 'start', '戦闘開始時、ブロック6を得る。');
  rel('battery', '蓄電池', '🔋', 'start', '戦闘開始時、帯電2を得る。');
  rel('shadowring', '影の指輪', '💍', 'start', '戦闘終了時、HPを5回復する。');

  // 通常レリック
  rel('ironheart', '鉄の心臓', '🫀', 'common', '入手時、最大HP+10。');
  rel('egg', '元素の卵', '🥚', 'common', '戦闘に6回勝つと孵り、ボスのレリックを1つ得る。');
  rel('whetstone', '砥石', '🔪', 'common', '戦闘開始時、力1を得る。');
  rel('crest', '盾の紋章', '🔰', 'common', '戦闘開始時、守り1を得る。');
  rel('crystal', '魔力の水晶', '🔮', 'common', '各戦闘の最初のターン、エネルギー+1。');
  rel('boots', '旅人の靴', '🥾', 'common', '各戦闘の最初のターン、カードを2枚多く引く。');
  rel('herbs', '薬草袋', '🌿', 'common', '休憩での回復量が1.5倍になる。');
  rel('luckycat', '招き猫', '🐱', 'common', '戦闘で得るゴールド+25%。');
  rel('spikemail', '棘の鎧', '🦔', 'common', '戦闘開始時、棘2を得る。');
  rel('fang', '吸血の牙', '🦷', 'common', '敵を倒すたびHPを2回復する。');
  rel('fan', '戦扇', '🪭', 'common', '1ターンにアタックを3枚使うたび、ブロック4を得る。');
  rel('inkpot', 'インク瓶', '🖋️', 'common', 'カードを10枚使うたび、1枚引く。');
  rel('redmask', '赤い仮面', '👺', 'common', '戦闘開始時、敵全体に弱体1を与える。');
  rel('mirror', '割れた鏡', '🪞', 'common', '戦闘開始時、敵全体に脆弱1を与える。');
  rel('core', '元素の核', '⚛️', 'common', '1ターン内に2種類目以降の属性のカードを使うたび、敵全体に3ダメージ。');
  rel('ashcrown', '灰の冠', '👑', 'common', '燃焼を与えるたび、追加で燃焼1を与える。');
  rel('frostring', '霜の指輪', '💠', 'common', 'ターン終了時にブロックが0なら、ブロック5を得る。');
  rel('rod', '避雷針', '📡', 'common', 'ターン終了時、ランダムな敵に3ダメージ。');
  rel('skull', '赤い髑髏', '☠️', 'common', 'HPが50%以下の間、アタックのダメージ+2。');
  rel('merchant', '商人の印', '🏷️', 'common', '店の価格が20%安くなる。');
  rel('coin', '古い金貨', '🪙', 'common', '入手時、100ゴールドを得る。');
  rel('hammer', '鍛冶の槌', '🔨', 'common', '入手時、ランダムなカード2枚を強化する。');
  rel('feather', '不死鳥の羽', '🪶', 'common', '1度だけ、戦闘で倒れたときHP15%で復活する。');

  // ボスレリック
  rel('engine', '永久機関', '⚙️', 'boss', '毎ターン エネルギー+1。戦闘開始時、山札に「傷」を1枚加える。');
  rel('tome', '賢者の書', '📖', 'boss', '毎ターン カードを1枚多く引く。');
  rel('dragonheart', '竜の心臓', '❤️‍🔥', 'boss', '入手時、最大HP+20。戦闘終了時、HPを4回復する。');
  rel('crown', '虚ろな王冠', '🤴', 'boss', '毎ターン エネルギー+1。カード報酬の選択肢が1枚減る。');
  rel('hourglass', '星の砂時計', '⏳', 'boss', '毎ターン開始時、ブロック4を得る。');

  G.RELICS = R;
  G.START_RELIC = { fire: 'flint', ice: 'icecharm', storm: 'battery', shadow: 'shadowring' };

  /* イベント。opts[].fx は run.js の applyEventFx が解釈する:
     ['gold',n] ['hp',n] ['hpPct',p] ['maxHp',n] ['card',spec] ['relic'] ['curse']
     ['upgrade',n] ['pick',mode] ['removeBasic',n] ['transform',n] ['chance',p,fxA,fxB]
     req: {gold:n} 等の実行条件 */
  G.EVENTS = [
    { id: 'shrine', name: '古い祠', emoji: '⛩️', text: '苔むした祠が静かに佇んでいる。微かな温もりを感じる。',
      opts: [
        { label: '祈る', fx: [['hpPct', 25]] },
        { label: '供物を捧げる', req: { gold: 50 }, fx: [['gold', -50], ['pick', 'remove']] },
        { label: '立ち去る', fx: [] }] },
    { id: 'smith', name: '鍛冶屋の亡霊', emoji: '⚒️', text: '半透明の鍛冶屋が、こちらの武具をじっと見つめている。',
      opts: [
        { label: '1枚を丁寧に鍛えてもらう', fx: [['pick', 'upgrade']] },
        { label: '荒療治を頼む', fx: [['hp', -8], ['upgrade', 2]] },
        { label: '立ち去る', fx: [] }] },
    { id: 'peddler', name: '怪しい行商人', emoji: '🧳', text: '「掘り出し物があるよ。中身は開けてのお楽しみさ」',
      opts: [
        { label: '怪しい包みを買う', req: { gold: 70 }, fx: [['gold', -70], ['relic']] },
        { label: '古びた巻物を買う', req: { gold: 35 }, fx: [['gold', -35], ['card', 'rare']] },
        { label: '断る', fx: [] }] },
    { id: 'chest', name: '呪われた宝箱', emoji: '🎁', text: '禍々しい気配を放つ宝箱。開けるべきか……。',
      opts: [
        { label: '開ける', fx: [['chance', 55, [['relic']], [['curse'], ['gold', 40]]]] },
        { label: '無視する', fx: [] }] },
    { id: 'font', name: '元素の泉', emoji: '⛲', text: '四色に輝く泉が湧いている。力が満ちていくのを感じる。',
      opts: [
        { label: '泉に浸かる', fx: [['card', 'element']] },
        { label: '泉の水を飲む', fx: [['maxHp', 6]] },
        { label: '金貨を拾う', fx: [['gold', 45]] }] },
    { id: 'gambler', name: '賭博師', emoji: '🎲', text: '「丁か半か。運試しはどうだい？」',
      opts: [
        { label: '賭ける', req: { gold: 30 }, fx: [['gold', -30], ['chance', 50, [['gold', 80]], []]] },
        { label: '大きく賭ける', req: { gold: 80 }, fx: [['gold', -80], ['chance', 45, [['gold', 220]], []]] },
        { label: '断る', fx: [] }] },
    { id: 'altar', name: '血の祭壇', emoji: '🩸', text: '黒い祭壇が血を求めている。代価を払えば力を授けるという。',
      opts: [
        { label: '血を少し捧げる', fx: [['hp', -8], ['card', 'rare']] },
        { label: '血を多く捧げる', fx: [['hp', -16], ['relic']] },
        { label: '立ち去る', fx: [] }] },
    { id: 'spirit', name: '迷子の精霊', emoji: '🧚', text: '小さな精霊が道に迷って泣いている。光る袋を抱えている。',
      opts: [
        { label: '道案内をする', fx: [['maxHp', 5], ['hp', 5]] },
        { label: '袋を奪う', fx: [['gold', 90], ['curse']] }] },
    { id: 'library', name: '忘れられた書庫', emoji: '📚', text: '埃をかぶった書架に、まだ読める魔導書が残っている。',
      opts: [
        { label: '手当たり次第に読む', fx: [['card', 'any'], ['card', 'any']] },
        { label: '1枚を書き写す', fx: [['pick', 'dupe']] },
        { label: '立ち去る', fx: [] }] },
    { id: 'mist', name: '変異の霧', emoji: '🌫️', text: '虹色の霧が立ち込めている。触れたものの形が変わっていく。',
      opts: [
        { label: '霧の中を進む', fx: [['transform', 2]] },
        { label: '基本カードを霧に捨てる', fx: [['removeBasic', 1], ['hp', -4]] },
        { label: '引き返す', fx: [] }] },
    { id: 'spring', name: '癒しの湧き水', emoji: '💧', text: '澄んだ水が湧いている。ひと息つけそうだ。',
      opts: [
        { label: 'ゆっくり休む', fx: [['hpPct', 35]] },
        { label: '水筒に詰めて鍛錬する', fx: [['maxHp', 4], ['upgrade', 1]] }] },
    { id: 'trap', name: '崩れかけの橋', emoji: '🌉', text: '今にも落ちそうな吊り橋。向こう岸に宝箱が見える。',
      opts: [
        { label: '走り抜ける', fx: [['chance', 60, [['gold', 75]], [['hp', -12]]]] },
        { label: '慎重に渡る', fx: [['hp', -4], ['gold', 40]] },
        { label: '諦める', fx: [] }] },
    { id: 'monk', name: '修行僧', emoji: '🧘', text: '「余分なものを捨てよ。さすれば道は開ける」',
      opts: [
        { label: '教えに従う', fx: [['removeBasic', 2], ['hp', -6]] },
        { label: '共に瞑想する', fx: [['upgrade', 1]] },
        { label: '立ち去る', fx: [] }] }
  ];
})(globalThis.G);
