/* cards-v6.js — v6 のカード整理 (cards.js の後に読む)。
   1) 用語を減らす: 属性ごとにキーワードを2つだけにする
        火 = 燃焼・余波 / 氷 = 凍結・氷壁 / 雷 = 連鎖・残響 / 影 = 毒・吸収 / 共通 = コンボ・ブレイク・乱舞・使い切り
      印・写し・値下げ・死の宣告・保留・倍化などの特殊な仕組みはカードごと外すか、分かりやすい効果に置き換える。
   2) 強化は「+」「++」の2段階。++ は + と同じだけもう一段伸びる (cardDef が自動で作る)。 */
(function (G) {
  'use strict';
  const C = G.CARDS;

  // ---- 外すカード (仕組みが特殊すぎて、言葉で説明しないと分からないもの) ----
  const DROP_OPS = { copyLast: 1, costDown: 1, costDownHand: 1, doubleT: 1 };
  function usesOp(fx, ops) {
    return (fx || []).some(function (op) {
      if (ops[op[0]]) return true;
      if (op[0] === 'apply' && op[1] === 'doom') return true;
      return op.some(function (x) { return Array.isArray(x) && Array.isArray(x[0]) && usesOp(x, ops); });
    });
  }
  Object.keys(C).forEach(function (id) {
    const d = C[id];
    if (usesOp(d.fx, DROP_OPS) || (d.up && usesOp(d.up.fx, DROP_OPS))) delete C[id];
  });

  // ---- 効果の置き換え ----
  function mapFx(fx, el) {
    if (!fx) return fx;
    return fx.map(function (op) {
      const k = op[0];
      // 印 → コンボ (「当てるたびコンボ+1」を、その場でコンボが伸びる効果にまとめる)
      if ((k === 'apply' || k === 'applyAll') && op[1] === 'mark') return ['combo', typeof op[2] === 'number' ? op[2] : 2];
      // 影の「被ダメ増」は毒にする (影の特徴)
      if (el === 'shadow' && (k === 'apply' || k === 'applyAll') && op[1] === 'vuln') {
        return [k, 'poison', typeof op[2] === 'number' ? op[2] * 3 : op[2]];
      }
      if (k === 'if') return ['if', op[1] === 'tVuln' && el === 'shadow' ? 'tPoison' : op[1], mapFx(op[2], el)];
      if (k === 'onKill') return ['onKill', mapFx(op[1], el)];
      if (k === 'coin') return ['coin', mapFx(op[1], el), mapFx(op[2], el)];
      return op;
    });
  }
  Object.keys(C).forEach(function (id) {
    const d = C[id];
    d.fx = mapFx(d.fx, d.el);
    if (d.up && d.up.fx) d.up.fx = mapFx(d.up.fx, d.el);
    delete d.retain;                                // 保留はなくす
    if (d.el !== 'storm') delete d.echo;            // 残響は雷だけ
    if (d.rar === 'x' || d.rar === 's' && d.el === 'n') return;
    const hasBlock = (d.fx || []).some(function (op) { return op[0] === 'block'; });
    if (d.el === 'ice' && hasBlock && d.type !== 'pow') d.wall = true;      // 氷壁: このカードのブロックは次のターンまで残る
    if (d.el === 'shadow' && d.type === 'atk') d.drain = 25;                 // 吸収: 与えたダメージの25%を回復
  });

  // ---- ++ の自動生成 ----
  /** base と plus の数値の差をもう一度足す (形が違うときは plus の主な数値を 1.25 倍) */
  function extrap(b, p) {
    if (typeof b === 'number' && typeof p === 'number') return p + Math.max(0, p - b);
    if (b && p && typeof b === 'object' && !Array.isArray(b) && !Array.isArray(p)) {
      const o = Object.assign({}, p);
      if (typeof b.b === 'number' && typeof p.b === 'number') o.b = extrap(b.b, p.b);
      if (typeof b.m === 'number' && typeof p.m === 'number') o.m = extrap(b.m, p.m);
      return o;
    }
    if (Array.isArray(b) && Array.isArray(p) && b.length === p.length) return p.map(function (x, i) { return extrap(b[i], x); });
    return p;
  }
  const MAIN = { dmg: 1, dmgAll: 1, dmgRand: 1, block: 1, heal: 1, leechAll: 1, apply: 2, applyAll: 2 };
  function boost(fx) {
    return fx.map(function (op) {
      const i = MAIN[op[0]];
      if (!i) return op[0] === 'if' || op[0] === 'onKill' ? op.map(function (x) { return Array.isArray(x) && Array.isArray(x[0]) ? boost(x) : x; }) : op;
      const o = op.slice(), v = o[i];
      if (typeof v === 'number') o[i] = Math.max(v + 1, Math.round(v * 1.25));
      else if (v && typeof v === 'object' && typeof v.b === 'number') o[i] = Object.assign({}, v, { b: Math.max(v.b + 1, Math.round(v.b * 1.25)), m: v.m });
      return o;
    });
  }
  function makePlus2(d) {
    const p1 = Object.assign({}, d, d.up), out = { cost: p1.cost };
    if (d.up.cost != null && d.up.cost < d.cost) out.cost = Math.max(0, d.up.cost - (d.up.fx ? 0 : 0));
    const sameShape = d.up.fx && d.up.fx.length === d.fx.length && d.up.fx.every(function (op, i) { return op[0] === d.fx[i][0]; });
    out.fx = sameShape ? extrap(d.fx, d.up.fx) : boost(p1.fx);
    if (JSON.stringify(out.fx) === JSON.stringify(p1.fx)) out.fx = boost(p1.fx);
    return Object.assign({}, d, d.up, out, { up: null, _u: null, _u2: null, upgraded: 2 });
  }
  G.UP_MAX = 2;
  G.cardDef = function (inst) {
    const d = C[inst.id];
    if (!inst.up || !d || !d.up) return d;
    if (inst.up >= 2) return d._u2 || (d._u2 = makePlus2(d));
    return d._u || (d._u = Object.assign({}, d, d.up, { up: null, _u: null, _u2: null, upgraded: 1 }));
  };
  /** 使い込みで強化されるカードか (強いカード = レア・奥義は対象外) */
  G.canMaster = function (id) { const d = C[id]; return !!d && !!d.up && !d.ult && (d.rar === 's' || d.rar === 'c' || d.rar === 'u'); };
  G.upMark = function (up) { return up >= 2 ? '++' : up ? '+' : ''; };

  // ---- 仲間のカード (仲間を連れていると戦闘の山札に混ざる。報酬には出ない) ----
  function def(id, name, type, cost, fx, up, o) {
    C[id] = Object.assign({ id: id, name: name, el: 'n', type: type, rar: 'p', cost: cost, fx: fx, up: up || null, comp: true }, o || {});
  }
  def('c_slash', 'ガロ：一閃', 'atk', 1, [['dmg', 9]], { fx: [['dmg', 12]] });
  def('c_cover', 'ガロ：かばう', 'skl', 1, [['block', 9]], { fx: [['block', 12]] });
  def('c_rally', 'ガロ：鼓舞', 'skl', 0, [['self', 'str', 1], ['draw', 1]], { fx: [['self', 'str', 2], ['draw', 1]] }, { exhaust: true });
  def('c_mend', 'ミナ：癒しの光', 'skl', 1, [['heal', 7]], { fx: [['heal', 10]] }, { exhaust: true });
  def('c_bless', 'ミナ：祝福', 'skl', 1, [['block', 6], ['heal', 2]], { fx: [['block', 8], ['heal', 3]] });
  def('c_light', 'ミナ：光弾', 'atk', 1, [['dmgAll', 5]], { fx: [['dmgAll', 7]] });
  def('c_arrow', 'ルク：二連矢', 'atk', 1, [['dmg', 5, 2]], { fx: [['dmg', 6, 2]] });
  def('c_snipe', 'ルク：狙撃', 'atk', 2, [['dmg', 16], ['if', 'tBroken', [['dmg', 8]]]], { fx: [['dmg', 20], ['if', 'tBroken', [['dmg', 10]]]] });
  def('c_counter', 'ガロ：構え返し', 'skl', 1, [['block', 8], ['self', 'thorns', 3]], { fx: [['block', 11], ['self', 'thorns', 4]] });
  def('c_sanct', 'ミナ：聖域', 'skl', 2, [['block', 10], ['heal', 5]], { fx: [['block', 14], ['heal', 7]] }, { exhaust: true });
  def('c_volley', 'ルク：一斉射', 'atk', 1, [['dmgAll', 5, 2]], { fx: [['dmgAll', 6, 2]] });
  def('c_scout', 'ルク：偵察', 'skl', 0, [['draw', 2]], { fx: [['draw', 2], ['energy', 1]] }, { exhaust: true });

  // 対象が要るかを付け直す (置き換えで変わったもの・仲間のカード)
  function needT(fx) {
    return (fx || []).some(function (op) {
      const k = op[0];
      if (k === 'dmg' || k === 'apply' || k === 'crack' || k === 'freeze' || k === 'onKill') return true;
      if (k === 'if' && (op[1][0] === 't' || needT(op[2]))) return true;
      if (k === 'coin' && (needT(op[1]) || needT(op[2]))) return true;
      return op.some(function (v) { return v && typeof v === 'object' && !Array.isArray(v) && v.per && v.per[0] === 't'; });
    });
  }
  Object.keys(C).forEach(function (id) { C[id].target = needT(C[id].fx); });
})(globalThis.G);
