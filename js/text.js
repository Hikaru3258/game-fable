/* text.js — 表示用テキスト。カード説明は効果DSLから自動生成する (説明と挙動のズレを防ぐ)。 */
(function (G) {
  'use strict';

  // 状態異常・強化の表示情報。kind: buff / debuff
  G.STATUS = {
    str: { name: '力', kind: 'buff', desc: 'アタックのダメージ+N。' },
    dex: { name: '守り', kind: 'buff', desc: 'カードで得るブロック+N。' },
    vuln: { name: '被ダメ増', kind: 'debuff', desc: 'アタックで受けるダメージ+50%。Nターン持続。' },
    poison: { name: '毒', kind: 'debuff', desc: '自分のターンの始めにNダメージを受け(ブロック無視)、毒が1減る。' },
    weak: { name: '攻撃ダウン', kind: 'debuff', desc: 'アタックで与えるダメージ-25%。Nターン持続。' },
    frail: { name: '守りダウン', kind: 'debuff', desc: 'カードで得るブロック-25%。Nターン持続。' },
    burn: { name: '燃焼', kind: 'debuff', desc: '自分のターンにNダメージを受け(ブロック無視)、その後半減する。' },
    charge: { name: '連鎖', kind: 'buff', desc: 'ターン終了時、雷が敵全体に連鎖してNダメージ。連鎖は減らない。' },
    thorns: { name: '棘', kind: 'buff', desc: 'アタックを受けるたび、相手にNダメージ。' },
    ritual: { name: '儀式', kind: 'buff', desc: '毎ターン、力をN得る。' },
    enrage: { name: '激怒', kind: 'buff', desc: '相手がスキルを使うたび、力をN得る。' },
    pyre: { name: '炎陣', kind: 'buff', desc: 'ターン開始時、敵全体に燃焼Nを与える。' },
    ember: { name: '余燼', kind: 'buff', desc: '燃焼を与えるたび、追加で燃焼Nを与える。' },
    frostAura: { name: '霜の加護', kind: 'buff', desc: 'ターン終了時、ブロックNを得る。' },
    permafrost: { name: '永久凍土', kind: 'buff', desc: 'ターン開始時にブロックを失わない。' },
    nextBlock: { name: '氷河', kind: 'buff', desc: '次のターン開始時、ブロックNを得る。' },
    nextEnergy: { name: '潜伏', kind: 'buff', desc: '次のターン、エネルギー+N。' },
    dynamo: { name: '発電', kind: 'buff', desc: 'ターン開始時、連鎖Nを得る。' },
    tempest: { name: '嵐', kind: 'buff', desc: 'アタックを使うたび、ランダムな敵にNダメージ。' },
    energize: { name: '超伝導', kind: 'buff', desc: '毎ターン、エネルギー+N。' },
    darkPact: { name: '闇の契約', kind: 'buff', desc: 'ターン開始時、HPをN失いカードを2枚引く。' },
    dbl: { name: '影分身', kind: 'buff', desc: '次に使うアタックN枚が2回発動する。' },
    harmony: { name: '調和', kind: 'buff', desc: '1ターン内に2種類目以降の属性のカードを使うたび、ブロックNを得る。' },
    sage: { name: '賢者の石', kind: 'buff', desc: '毎ターン、カードをN枚多く引く。' },
    flow: { name: '流水の型', kind: 'buff', desc: 'ターンが変わってもコンボがN×25%残る(最大100%)。' },
    chainDraw: { name: '連鎖の心得', kind: 'buff', desc: 'コンボが5の倍数に届くたび、カードをN枚引く。' },
    comboGuard: { name: '結晶鎧', kind: 'buff', desc: 'コンボが1伸びるたび、ブロックNを得る。' },
    breaker: { name: '破砕の型', kind: 'buff', desc: '敵をブレイクさせるたび、追加でエネルギー+N・カードをN枚引く。' },
    alloutUp: { name: '乱舞の構え', kind: 'buff', desc: '乱舞のダメージ+N×50%。' },
            fervor: { name: '闘気', kind: 'buff', desc: 'ターン開始時、コンボ+N。' },
    flameAura: { name: '炎魔の加護', kind: 'buff', desc: 'アタックを使うたび、敵全体に燃焼N。' },
    blockCombo: { name: '氷河期', kind: 'buff', desc: 'ターン終了時、そのときのコンボ×Nのブロックを得る。' },
    conduct: { name: '避雷針', kind: 'buff', desc: '敵をブレイクさせるたび、連鎖+3×N。' },
    overclock: { name: 'オーバークロック', kind: 'buff', desc: '毎ターン、エネルギー+N、引く枚数-N。' },
    lifesteal: { name: '夜の王', kind: 'buff', desc: 'カード攻撃で与えたダメージのN×10%を回復。' },
    miasma: { name: '瘴気の王', kind: 'buff', desc: 'ターン開始時、敵全体に毒N×2。' }
  };
  G.TYPE_NAME = { atk: 'アタック', skl: 'スキル', pow: 'パワー', status: '状態異常', curse: '呪い' };
  G.RARITY_NAME = { s: '初期', c: 'コモン', u: 'アンコモン', r: 'レア', x: '特殊', p: '仲間' };
  // v2 の分岐マップの名残 (旧テスト用に名前だけ残す。絵はすべて icons.js / px-ui.js で描く)
  G.NODE_INFO = {
    battle: { name: '戦闘' }, elite: { name: '強敵' }, event: { name: 'イベント' },
    shop: { name: '店' }, rest: { name: '休憩' }, boss: { name: 'ボス' }
  };
  G.ACT_NAME = ['地下1階 灯の回廊', '地下2階 凍てつく水路', '最下層 深淵の底'];
  // 用語は属性ごとに2つ + 共通4つだけ (v6)
  G.KEYWORDS = {
    'コンボ': '攻撃を当てるたびに伸びる(弱点なら+2)。1につきカード攻撃+5%(最大×3)。ターンが変わると途切れる。',
    'ブレイク': '弱点を突くか盾を削りきると、敵は次の行動を失い、受けるダメージ×1.5。こちらはもう1回(エネルギー+1・1枚引く)。',
    '乱舞': 'ブレイク中の敵がいるとき、ターンに1回使える全体攻撃。全員ブレイク中ならフィニッシュ(×2)。',
    '使い切り': '使うと、この戦闘ではもう出てこない。',
    '燃焼': '【火】自分のターンにNダメージ(ブロック無視)、その後半減する。',
    '余波': '【火】火のカードで敵を倒したとき、あふれたダメージが残りの敵に飛ぶ(ブロック無視・コンボ+1)。',
    '凍結': '【氷】敵の次の行動を止める(ボスには効かない)。',
    '氷壁': '【氷】このカードで得たブロックは、次のターンまで消えずに残る。',
    '連鎖': '【雷】ターン終了時、雷が敵全体に連鎖してNダメージ。減らない。',
    '残響': '【雷】使った次のターンの始めに、もう一度だけ発動する。',
    '毒': '【影】敵のターンの始めにNダメージ(ブロック無視)、1ずつ減る。',
    '吸収': '【影】このカードで与えたダメージの一部だけHPを回復する。'
  };


  const PER = { tBurn: '対象の燃焼', block: '現在のブロック', charge: '連鎖', played: 'このターン使用済みのカード数', elems: 'このターン使用した属性数', x: '使ったエネルギー', str: '力', lost: '失ったHP', combo: 'コンボ', breaks: 'ブレイク数', grown: 'この戦闘で使った回数', spent: '消費したコンボ', spent5: '消費したコンボ÷5', hand: '手札の枚数' };
  const COND = { reso: 'このターン同じ属性を使っていれば', fuse: 'このターン2属性以上使っていれば', tPoison: '対象が毒なら', tBurn: '対象が燃焼中なら', tVuln: '対象が被ダメ増なら', tWeak: '対象が攻撃ダウンなら',
    tLow: '対象のHPが半分以下なら', hpLow: '自分のHPが半分以下なら', first: 'このターン最初のカードなら',
    tBroken: '対象がブレイク中なら', anyBroken: 'ブレイク中の敵がいれば', c5: 'コンボ5以上なら', c10: 'コンボ10以上なら', c20: 'コンボ20以上なら', pBlock: 'ブロックがあれば' };

  function vtxt(v) {
    if (typeof v === 'number') return String(v);
    if (v.per === 'missHp10') return v.b + '(+失ったHP10ごとに' + v.m + ')';
    // 力は calcAtk でも 1 回加算されるので、表示は合計の倍率にする
    const m = v.per === 'str' ? v.m + 1 : v.m;
    const per = PER[v.per] + (m !== 1 ? '×' + m : '');
    return v.b ? v.b + '+' + per : per;
  }
  function sname(s) { return G.STATUS[s].name; }
  function selfTxt(s, v) {
    if (s === 'permafrost') return 'ターン開始時にブロックを失わなくなる';
    if (s === 'dbl') return '次に使うアタック' + (typeof v === 'number' && v > 1 ? v + '枚' : '') + 'が2回発動する';
    if (s === 'nextEnergy') return '次のターン、エネルギー+' + vtxt(v);
    if (s === 'nextBlock') return '次のターン開始時、ブロック' + vtxt(v) + 'を得る';
    if (s === 'charge' && typeof v !== 'number') return '連鎖を2倍にする';
    const d = G.STATUS[s];
    if (['flow', 'chainDraw', 'comboGuard', 'breaker', 'alloutUp', 'fervor', 'flameAura', 'blockCombo', 'conduct', 'overclock', 'lifesteal', 'miasma'].indexOf(s) >= 0) return d.name + '：' + d.desc.replace(/N/g, vtxt(v)).replace(/。$/, '');
    if (['pyre', 'ember', 'frostAura', 'dynamo', 'tempest', 'energize', 'darkPact', 'harmony', 'sage', 'ritual'].indexOf(s) >= 0) {
      return d.desc.replace(/N/g, vtxt(v)).replace(/。$/, '');
    }
    return d.name + vtxt(v) + 'を得る';
  }
  function fxText(fx) {
    return fx.map(function (op) {
      switch (op[0]) {
        case 'dmg': return vtxt(op[1]) + 'ダメージ' + (op[2] > 1 ? 'を' + op[2] + '回' : '') + '。';
        case 'dmgAll': return '敵全体に' + vtxt(op[1]) + 'ダメージ' + (op[2] > 1 ? 'を' + op[2] + '回' : '') + '。';
        case 'dmgRand': return 'ランダムな敵に' + vtxt(op[1]) + 'ダメージを' + op[2] + '回。';
        case 'leechAll': return '敵全体に' + vtxt(op[1]) + 'ダメージ。与えたダメージの半分HPを回復。';
        case 'block': return 'ブロック' + vtxt(op[1]) + '。';
        case 'apply': return (typeof op[2] !== 'number' && op[1] === 'burn' && !op[2].b) ? '対象の燃焼を2倍にする。' : sname(op[1]) + vtxt(op[2]) + 'を与える。';
        case 'applyAll': return '敵全体に' + sname(op[1]) + vtxt(op[2]) + 'を与える。';
        case 'self': return selfTxt(op[1], op[2]) + '。';
        case 'draw': return 'カードを' + op[1] + '枚引く。';
        case 'energy': return 'エネルギー+' + vtxt(op[1]) + '。';
        case 'heal': return 'HPを' + vtxt(op[1]) + '回復。';
        case 'loseHp': return 'HPを' + op[1] + '失う。';
        case 'loseHpPct': return '現在HPの' + op[1] + '%を失う。';
        case 'clearT': return '対象の' + sname(op[1]) + 'を0にする。';
        case 'clearSelf': return sname(op[1]) + 'を0にする。';
        case 'loseBlock': return 'ブロックを全て失う。';
        case 'maxHp': return '最大HP+' + op[1] + '。';
        case 'add': return '「' + G.CARDS[op[1]].name + '」' + (op[3] || 1) + '枚を' + ({ hand: '手札', draw: '山札', discard: '捨て札' })[op[2]] + 'に加える。';
        case 'if': { const k = COND[op[1]]; return k + '、' + fxText(op[2]); }
        case 'onKill': return 'これで敵を倒すと、' + fxText(op[1]);
        case 'combo': return 'コンボ+' + op[1] + '。';
        case 'spendCombo': return 'コンボを全て使う。';
        case 'freeze': return '凍結させる。';
        case 'freezeAll': return '敵全体を凍結させる。';
        case 'costDown': return '手札のランダムなカード' + (op[2] || 1) + '枚を値下げ(-' + op[1] + ')。';
        case 'costDownHand': return 'このターン、手札のカード全てのコスト-' + op[1] + '。';
        case 'copyLast': return '写しを' + op[1] + '枚得る。';
        case 'coin': return '50%で「' + fxText(op[1]).replace(/。$/, '') + '」、外れると「' + fxText(op[2]).replace(/。$/, '') + '」。';
        case 'doubleT': return '対象の燃焼・脆弱・弱体・印を2倍にする。';
        case 'gold': return 'この戦闘に勝つと' + op[1] + 'ゴールド。';
        case 'crack': return '盾を' + op[1] + '削る。';
        case 'crackAll': return '敵全体の盾を' + op[1] + '削る。';
        default: return '';
      }
    }).join('');
  }

  /** カードの説明文 (強化反映) */
  G.cardText = function (inst) {
    const d = G.cardDef(inst);
    if (d.id === 'wound') return '使用できない。';
    if (d.id === 'daze') return '使用できない。ターン終了時に消滅する。';
    if (d.id === 'slime') return '効果なし。使い切り。';
    if (d.id === 'curse') return '使用できない。デッキに残り続ける。';
    return fxText(d.fx) + (d.wall ? '氷壁。' : '') + (d.drain ? '吸収(' + d.drain + '%)。' : '') + (d.echo ? '残響。' : '') + (d.exhaust ? '使い切り。' : '');
  };
  G.cardName = function (inst) { return G.CARDS[inst.id].name + (G.upMark ? G.upMark(inst.up) : inst.up ? '+' : ''); };

  /** 敵の行動の補足説明 (予告ツールチップ用) */
  G.intentText = function (c, e) {
    const it = G.intent(c, e), parts = [];
    if (it.dmg || it.times) parts.push(it.dmg + 'ダメージ' + (it.times > 1 ? '×' + it.times : ''));
    if (it.block) parts.push('ブロック' + it.block);
    it.fx.forEach(function (op) {
      if (op[0] === 'p') parts.push('あなたに' + sname(op[1]) + op[2]);
      else if (op[0] === 's') parts.push(sname(op[1]) + op[2] + 'を得る');
      else if (op[0] === 'all') parts.push('敵全体が' + sname(op[1]) + op[2] + 'を得る');
      else if (op[0] === 'allBlock') parts.push('敵全体がブロック' + op[1]);
      else if (op[0] === 'card') parts.push('「' + G.CARDS[op[1]].name + '」' + op[3] + '枚を' + (op[2] === 'draw' ? '山札' : '捨て札') + 'に混ぜる');
      else if (op[0] === 'cleanse') parts.push('攻撃ダウン・被ダメ増・燃焼・毒を解除');
    });
    return it.name + '：' + parts.join('、');
  };

  /** イベント選択肢の効果要約 */
  G.eventOptText = function (opt) {
    function one(op) {
      switch (op[0]) {
        case 'gold': return (op[1] >= 0 ? '+' : '') + op[1] + 'G';
        case 'hp': return 'HP' + (op[1] >= 0 ? '+' : '') + op[1];
        case 'hpPct': return 'HPを' + op[1] + '%回復';
        case 'maxHp': return '最大HP+' + op[1];
        case 'card': return op[1] === 'rare' ? 'レアカードを得る' : op[1] === 'element' ? '自属性のカードを得る' : 'カードを得る';
        case 'relic': return 'レリックを得る';
        case 'curse': return '呪いを受ける';
        case 'upgrade': return 'ランダムに' + op[1] + '枚強化';
        case 'pick': return ({ remove: 'カード1枚を除去', upgrade: 'カード1枚を強化', dupe: 'カード1枚を複製' })[op[1]];
        case 'removeBasic': return '基本カード' + op[1] + '枚を除去';
        case 'transform': return 'カード' + op[1] + '枚が変化';
        case 'chance': return op[1] + '%: ' + (op[2].map(one).join('・') || '何もなし') + ' / ' + (100 - op[1]) + '%: ' + (op[3].map(one).join('・') || '何もなし');
        default: return '';
      }
    }
    return opt.fx.length ? opt.fx.map(one).join('、') : '何も起こらない';
  };
})(globalThis.G);
