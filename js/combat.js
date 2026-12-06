/* combat.js — 戦闘エンジン。状態 c は JSON 化可能なプレーンオブジェクト (セーブ・bot の複製用)。
   性能と複製の単純さを優先し、c は「その場で更新」する (bot は G.clone(c) した複製を操作)。
   UI 向けの演出イベントは G.logFx=true のとき G.fxLog に積まれる。 */
(function (G) {
  'use strict';
  const FX = G.fxLog = [];
  G.logFx = false;
  function ev(o) { if (G.logFx) FX.push(o); }

  const HAND_MAX = 10;
  const BLOCK_MAX = 99;
  const BIG_HIT = 30;          // これ以上のダメージは「大ダメージ」演出の対象 (UI 用の目安)
  G.BIG_HIT = BIG_HIT;
  const FRENZY_TURN = 12;      // このターン以降、敵が毎ターン力を得る。増加量も毎ターン+1 (膠着防止)
  const SIGNED = { str: 1, dex: 1 };
  // ---- 弱点・ブレイク・コンボ (v3) ----
  const WEAK_MUL = 1.5;        // 弱点属性のカード攻撃
  const RES_MUL = 0.5;         // 耐性属性のカード攻撃
  const BREAK_MUL = 1.5;       // ブレイク中の敵が受けるカード攻撃
  const COMBO_STEP = 0.05;     // コンボ1につきカード攻撃 +5%
  const COMBO_CAP = 40;        // 倍率の上限は ×3.0 (コンボ数自体は上限なし)
  const ALLOUT_BASE = 12, ALLOUT_PER = 3;   // 乱舞: (12 + 3×コンボ)。ブレイク中の敵には ×1.5、ブロック無視
  const FINISH_MUL = 2;        // 全員ブレイク中の乱舞 (フィニッシュ) は全員に ×2
  const LEY_MUL = 1.25;        // 地脈の上で戦うと、その属性のカード攻撃 ×1.25
  const OVER_RATE = 1;         // 余波: 倒した敵からあふれたダメージの何割を次の敵へ
  const BREAK_TURNS = 2;       // ブレイクは「次の敵ターンの行動を失う」+「その次の自分のターンの終わりまで」続く
  G.COMBAT_PARAMS = { WEAK_MUL: WEAK_MUL, RES_MUL: RES_MUL, BREAK_MUL: BREAK_MUL, COMBO_STEP: COMBO_STEP, COMBO_CAP: COMBO_CAP, ALLOUT_BASE: ALLOUT_BASE, ALLOUT_PER: ALLOUT_PER, FINISH_MUL: FINISH_MUL, BREAK_TURNS: BREAK_TURNS };
  G.comboMul = function (combo) { return 1 + COMBO_STEP * Math.min(combo, COMBO_CAP); };
  function affinity(e, el) {
    const d = G.ENEMIES[e.id];
    if (d.weak && d.weak.indexOf(el) >= 0) return 'weak';
    if (d.res && d.res.indexOf(el) >= 0) return 'res';
    return null;
  }
  G.affinity = affinity;  // 負の値を許す状態
  G.HAND_MAX = HAND_MAX;
  G.FRENZY_TURN = FRENZY_TURN;

  function st(u, k) { return u.st[k] || 0; }
  /** 実際のコスト: 戦闘中の値下げ (cd) とこのターンだけの値下げ (tcd) を引く */
  function costOf(inst) {
    const d = G.cardDef(inst);
    return Math.max(0, d.cost - (inst.cd || 0) - (inst.tcd || 0));
  }
  G.cardCost = costOf;
  function has(c, relic) { return c.relics.indexOf(relic) >= 0; }
  function alive(c) { return c.enemies.filter(function (e) { return e.hp > 0; }); }
  function findEnemy(c, uid) {
    for (let i = 0; i < c.enemies.length; i++) if (c.enemies[i].uid === uid) return c.enemies[i];
    return null;
  }

  function addSt(c, u, k, n) {
    if (!n || (u.hp <= 0)) return;
    const v = (u.st[k] || 0) + n;
    if (v === 0 || (v < 0 && !SIGNED[k])) delete u.st[k]; else u.st[k] = v;
    ev({ t: 'st', who: u.uid, s: k, n: n, v: u.st[k] || 0 });
  }
  // プレイヤー起点の燃焼付与 (余燼・灰の冠の補正込み)
  function burnFromPlayer(c, e, n) {
    if (n <= 0) return;
    addSt(c, e, 'burn', n + st(c.p, 'ember') + (has(c, 'ashcrown') ? 1 : 0) + elLv(c, 'fire'));
  }
  /** 属性レベル (v6): その属性のキーワードの数値が +Lv */
  function elLv(c, el) { return (c.elLv && c.elLv[el]) || 0; }
  function applyToEnemy(c, e, s, n) {
    if (!e || e.hp <= 0 || n <= 0) return;
    if (s === 'burn') burnFromPlayer(c, e, n);
    else if (s === 'poison') addSt(c, e, 'poison', n + elLv(c, 'shadow'));
    else addSt(c, e, s, n);
  }

  function calcAtk(c, src, tgt, base) {
    let n = base + st(src, 'str');
    if (src === c.p && has(c, 'skull') && c.p.hp * 2 <= c.p.maxHp) n += 2;
    if (st(src, 'weak') > 0) n *= 0.75;
    if (st(tgt, 'vuln') > 0) n *= 1.5;
    return Math.max(0, Math.floor(n));
  }
  G.calcAtk = calcAtk;

  function calcBlock(c, base) {
    let n = base + st(c.p, 'dex');
    if (st(c.p, 'frail') > 0) n *= 0.75;
    return Math.max(0, Math.floor(n));
  }
  G.calcBlock = calcBlock;

  // kind: atk / thorns / bolt (ブロックで防げる) | burn / lose (ブロック無視)
  function hit(c, tgt, n, kind, src) {
    if (tgt.hp <= 0 || n <= 0) { if (n <= 0 && tgt.hp > 0) ev({ t: 'hit', who: tgt.uid, n: 0, blocked: 0, kind: kind, src: src ? src.uid : null }); return 0; }
    let blocked = 0;
    if (kind !== 'burn' && kind !== 'poison' && kind !== 'lose' && kind !== 'allout' && kind !== 'over') { blocked = Math.min(tgt.block, n); tgt.block -= blocked; }
    const dmg = n - blocked;
    tgt.hp -= dmg;
    ev({ t: 'hit', who: tgt.uid, n: dmg, blocked: blocked, kind: kind, src: src ? src.uid : null, big: dmg >= BIG_HIT, aff: c.hitAff || null });
    let overflow = 0;
    if (tgt.hp <= 0) {
      // 余波 (火): 火のカード攻撃で倒したとき、あふれたダメージは残りの敵へ (ブロック無視)
      if (tgt !== c.p && src === c.p && ((kind === 'atk' && c.curEl === 'fire') || kind === 'over')) overflow = Math.floor(-tgt.hp * OVER_RATE);
      tgt.hp = 0;
      if (tgt === c.p) {
        if (c.revive) {
          c.revive = false; c.reviveUsed = true;
          tgt.hp = Math.max(1, Math.floor(tgt.maxHp * 0.15));
          ev({ t: 'relic', id: 'feather' }); ev({ t: 'heal', who: 0, n: tgt.hp });
        }
      } else {
        tgt.block = 0; tgt.st = {}; tgt.broken = 0; tgt.stun = 0;
        ev({ t: 'die', who: tgt.uid });
        c.kills++;
        if (has(c, 'fang')) heal(c, 2);
      }
    }
    if (tgt !== c.p) { c.dmgDealt += dmg; if (dmg > c.bestHit) c.bestHit = dmg; } else c.dmgTaken += dmg;
    if (overflow > 0) {
      const a = alive(c);
      if (a.length) { const nx = G.pick(c.rng, a); ev({ t: 'overflow', from: tgt.uid, to: nx.uid, n: overflow }); hit(c, nx, overflow, 'over', c.p); addCombo(c, 1); }
    }
    return dmg;
  }

  function attack(c, src, tgt, base) {
    if (tgt.hp <= 0 || src.hp <= 0) return 0;
    if (src === c.p && c.curEl) return playerAttack(c, tgt, base);
    const lost = hit(c, tgt, calcAtk(c, src, tgt, base), 'atk', src);
    const th = st(tgt, 'thorns');
    if (th > 0 && src.hp > 0) hit(c, src, th, 'thorns', tgt);
    return lost;
  }

  /** カードによるプレイヤーの攻撃: 弱点・耐性・ブレイク・コンボ倍率を乗せ、弱点ならシールドを削る */
  function playerAttack(c, tgt, base) {
    const p = c.p, el = c.curEl, aff = affinity(tgt, el);
    let mul = G.comboMul(c.combo);
    if (aff === 'weak') mul *= WEAK_MUL; else if (aff === 'res') mul *= RES_MUL;
    if (tgt.broken) mul *= BREAK_MUL;
    if (c.ley && el === c.ley) mul *= LEY_MUL;
    const n = Math.floor(calcAtk(c, p, tgt, base) * mul);
    if (aff) reveal(c, tgt, el, aff);
    c.hitAff = aff;   // 直後の hit イベントに付ける
    const lost = hit(c, tgt, n, 'atk', p);
    c.hitAff = null;
    if (n > 0) addCombo(c, (aff === 'weak' ? 2 : 1) + (lost >= BIG_HIT ? 1 : 0) + (st(tgt, 'mark') > 0 ? 1 : 0));
    if (lost > 0 && st(p, 'lifesteal')) heal(c, Math.floor(lost * 0.1 * st(p, 'lifesteal')));
    if (aff === 'weak') crack(c, tgt, 1);
    const th = st(tgt, 'thorns');
    if (th > 0 && p.hp > 0) hit(c, p, th, 'thorns', tgt);
    return lost;
  }
  /** コンボを伸ばす。5の倍数をまたぐたびに「連鎖の心得」でカードを引く、伸びるたびに「結晶鎧」でブロック */
  function addCombo(c, n) {
    if (n <= 0) return;
    const before = c.combo, p = c.p;
    c.combo += n;
    if (c.combo > c.comboMax) c.comboMax = c.combo;
    ev({ t: 'combo', n: c.combo, mul: G.comboMul(c.combo) });
    if (st(p, 'comboGuard')) gainBlock(c, p, st(p, 'comboGuard') * n);
    const steps = Math.floor(c.combo / 5) - Math.floor(before / 5);
    if (steps > 0 && st(p, 'chainDraw')) drawCards(c, steps * st(p, 'chainDraw'));
  }
  /** シールドを削る。0 になればブレイク */
  function crack(c, tgt, n) {
    if (!tgt || tgt.hp <= 0 || tgt.broken || !(tgt.shMax > 0) || n <= 0) return;
    tgt.sh = Math.max(0, tgt.sh - n);
    ev({ t: 'shield', who: tgt.uid, n: tgt.sh, max: tgt.shMax });
    if (tgt.sh === 0) breakEnemy(c, tgt);
  }
  function reveal(c, e, el, aff) {
    const k = c.known[e.id] || (c.known[e.id] = []);
    if (k.indexOf(el) < 0) { k.push(el); ev({ t: 'reveal', who: e.uid, el: el, aff: aff }); }
  }
  /** ブレイク: 次の敵ターンの行動を失い、それまで被ダメージ増。プレイヤーは「もう1回」(エネルギー+1・1枚引く) */
  function breakEnemy(c, e) {
    e.broken = BREAK_TURNS; e.stun = 1; c.breaks++;
    ev({ t: 'break', who: e.uid });
    if (st(c.p, 'conduct')) addSt(c, c.p, 'charge', 3 * st(c.p, 'conduct'));
    const en = 1 + st(c.p, 'breaker');
    c.energy += en;
    ev({ t: 'oneMore', who: e.uid });
    ev({ t: 'energy', n: en });
    drawCards(c, 1 + st(c.p, 'breaker'));
  }
  G.canAllOut = function (c) {
    if (c.over || c.alloutUsed) return false;
    return alive(c).some(function (e) { return e.broken; });
  };
  /** 乱舞の見込み: {n: 基本ダメージ, finish: 全員ブレイク中か, each:[{uid, n}]} */
  G.allOutPreview = function (c) {
    const a = alive(c), finish = a.length > 0 && a.every(function (e) { return e.broken; });
    const base = (ALLOUT_BASE + ALLOUT_PER * c.combo + 2 * st(c.p, 'str')) * (1 + 0.5 * st(c.p, 'alloutUp') + ((c.bonus && c.bonus.allout) || 0));
    return { n: Math.floor(base), finish: finish, each: a.map(function (e) {
      return { uid: e.uid, n: Math.floor(base * (e.broken ? BREAK_MUL : 1) * (finish ? FINISH_MUL : 1)) };
    }) };
  };
  /** 乱舞: ブレイク中の敵が1体でもいれば1ターンに1回。敵全体にブロック無視の攻撃 (ブレイク中の敵には×1.5)。
   *  全員ブレイク中なら「フィニッシュ」で全員に×2 */
  G.allOut = function (c) {
    if (!G.canAllOut(c)) return false;
    c.alloutUsed = true; c.allouts++;
    const pv = G.allOutPreview(c);
    if (pv.finish) c.finishes = (c.finishes || 0) + 1;
    ev({ t: 'allout', n: pv.n, combo: c.combo, finish: pv.finish });
    pv.each.forEach(function (x) { const e = findEnemy(c, x.uid); if (e) hit(c, e, x.n, 'allout', c.p); });
    addCombo(c, pv.each.length * (pv.finish ? 2 : 1));
    checkEnd(c);
    return true;
  };

  function heal(c, n) {
    const p = c.p;
    if (p.hp <= 0 || n <= 0) return;
    const v = Math.min(n, p.maxHp - p.hp);
    p.hp += v;
    ev({ t: 'heal', who: 0, n: v });
  }
  function gainBlock(c, u, n) { if (n > 0 && u.hp > 0) { u.block = Math.min(BLOCK_MAX, u.block + n); ev({ t: 'block', who: u.uid, n: n }); } }

  function drawCards(c, n) {
    for (let i = 0; i < n; i++) {
      if (c.hand.length >= (c.handCap || HAND_MAX)) break;
      if (c.draw.length === 0) {
        if (c.discard.length === 0) break;
        c.draw = G.shuffle(c.rng, c.discard); c.discard = [];
        ev({ t: 'shuffle' });
      }
      const card = c.draw.pop();
      c.hand.push(card);
      ev({ t: 'draw', uid: card.uid });
    }
  }

  function addCard(c, id, pile, n) {
    for (let i = 0; i < n; i++) {
      const inst = { id: id, up: 0, uid: c.nextUid++ };
      if (pile === 'hand' && c.hand.length < HAND_MAX) c.hand.push(inst);
      else if (pile === 'draw') c.draw.splice(G.rint(c.rng, c.draw.length + 1), 0, inst);
      else c.discard.push(inst);
      ev({ t: 'addCard', id: id, to: pile });
    }
  }

  function elemCount(c, def) {
    return c.elems.length + (def.el !== 'n' && c.elems.indexOf(def.el) < 0 ? 1 : 0);
  }
  function val(c, v, tgt, def) {
    if (typeof v === 'number') return v;
    let per = 0;
    switch (v.per) {
      case 'tBurn': per = tgt ? st(tgt, 'burn') : 0; break;
      case 'tPoison': per = tgt ? st(tgt, 'poison') : 0; break;
      case 'block': per = c.p.block; break;
      case 'charge': per = st(c.p, 'charge'); break;
      case 'played': per = c.played; break;
      case 'elems': per = elemCount(c, def); break;
      case 'missHp10': per = Math.floor((c.p.maxHp - c.p.hp) / 10); break;
      case 'x': per = c.xSpent || 0; break;
      case 'str': per = st(c.p, 'str'); break;
      case 'lost': per = c.lastLost || 0; break;
      case 'combo': per = c.combo; break;
      case 'grown': per = (c.grown && c.curUid != null && c.grown[c.curUid]) || 0; break;
      case 'spent': per = c.spent || 0; break;
      case 'spent5': per = Math.floor((c.spent || 0) / 5); break;
      case 'hand': per = c.hand.length; break;
      case 'breaks': per = c.breaks; break;
      default: per = 0;
    }
    return v.b + v.m * per;
  }
  function cond(c, k, tgt, def) {
    switch (k) {
      case 'reso': return def.el !== 'n' && c.elems.indexOf(def.el) >= 0;
      case 'fuse': return elemCount(c, def) >= 2;
      case 'tBurn': return !!tgt && st(tgt, 'burn') > 0;
      case 'tVuln': return !!tgt && st(tgt, 'vuln') > 0;
      case 'tPoison': return !!tgt && st(tgt, 'poison') > 0;
      case 'tWeak': return !!tgt && st(tgt, 'weak') > 0;
      case 'tLow': return !!tgt && tgt.hp > 0 && tgt.hp * 2 <= tgt.maxHp;
      case 'hpLow': return c.p.hp * 2 <= c.p.maxHp;
      case 'first': return c.played === 0;
      case 'tBroken': return !!tgt && tgt.hp > 0 && !!tgt.broken;
      case 'anyBroken': return alive(c).some(function (e) { return e.broken; });
      case 'c5': return c.combo >= 5;
      case 'pBlock': return c.p.block > 0;
      case 'c10': return c.combo >= 10;
      case 'c20': return c.combo >= 20;
      default: return false;
    }
  }
  G.cardCond = cond;
  G.cardVal = val;

  function runFx(c, fx, tgt, def) {
    const p = c.p;
    for (let i = 0; i < fx.length; i++) {
      if (p.hp <= 0) return;
      const op = fx[i];
      switch (op[0]) {
        case 'dmg': {
          const n = val(c, op[1], tgt, def), times = op[2] || 1;
          for (let k = 0; k < times && tgt && tgt.hp > 0 && p.hp > 0; k++) attack(c, p, tgt, n);
          break;
        }
        case 'dmgAll': {
          const n = val(c, op[1], tgt, def);
          for (let k = 0; k < (op[2] || 1); k++) alive(c).forEach(function (e) { if (p.hp > 0) attack(c, p, e, n); });
          break;
        }
        case 'dmgRand': {
          const n = val(c, op[1], tgt, def);
          for (let k = 0; k < op[2] && p.hp > 0; k++) {
            const a = alive(c); if (!a.length) break;
            attack(c, p, G.pick(c.rng, a), n);
          }
          break;
        }
        case 'leechAll': {
          const n = val(c, op[1], tgt, def); let sum = 0;
          alive(c).forEach(function (e) { if (p.hp > 0) sum += attack(c, p, e, n); });
          heal(c, Math.ceil(sum / 2));
          break;
        }
        case 'block': {
          const n = calcBlock(c, val(c, op[1], tgt, def) + (def.el === 'ice' ? elLv(c, 'ice') : 0));
          gainBlock(c, p, n);
          if (def.wall) c.keepBlock = Math.min(BLOCK_MAX, (c.keepBlock || 0) + n);   // 氷壁
          break;
        }
        case 'apply': applyToEnemy(c, tgt, op[1], val(c, op[2], tgt, def)); break;
        case 'applyAll': { const n = val(c, op[2], tgt, def); alive(c).forEach(function (e) { applyToEnemy(c, e, op[1], n); }); break; }
        case 'self': { const n = val(c, op[2], tgt, def); addSt(c, p, op[1], op[1] === 'charge' && n > 0 ? n + elLv(c, 'storm') : n); break; }
        case 'draw': drawCards(c, op[1]); break;
        case 'energy': { const n = Math.floor(val(c, op[1], tgt, def)); if (n > 0) { c.energy += n; ev({ t: 'energy', n: n }); } break; }
        case 'heal': heal(c, Math.floor(val(c, op[1], tgt, def))); break;
        case 'loseHp': hit(c, p, op[1], 'lose'); break;
        case 'loseHpPct': {
          // 現在HPの op[1]% を失う (端数切り捨て、最低1、自滅はしない)。失った量は 'lost' で参照できる
          const n = Math.min(p.hp - 1, Math.max(1, Math.floor(p.hp * op[1] / 100)));
          c.lastLost = n > 0 ? hit(c, p, n, 'lose') : 0;
          break;
        }
        case 'clearT': if (tgt && tgt.st[op[1]]) { delete tgt.st[op[1]]; ev({ t: 'st', who: tgt.uid, s: op[1], n: 0, v: 0 }); } break;
        case 'clearSelf': if (p.st[op[1]]) { delete p.st[op[1]]; ev({ t: 'st', who: 0, s: op[1], n: 0, v: 0 }); } break;
        case 'loseBlock': if (p.block > 0) { p.block = 0; ev({ t: 'block', who: 0, n: 0, clear: true }); } break;
        case 'maxHp': p.maxHp += op[1]; p.hp += op[1]; ev({ t: 'heal', who: 0, n: op[1] }); break;
        case 'add': addCard(c, op[1], op[2], op[3] || 1); break;
        case 'combo': addCombo(c, op[1]); break;
        case 'spendCombo': c.spent = c.combo; if (c.combo) { c.combo = 0; ev({ t: 'combo', n: 0, mul: 1 }); } break;
        case 'freeze': if (tgt && tgt.hp > 0 && G.ENEMIES[tgt.id].boss !== true) { tgt.stun = 1; ev({ t: 'freeze', who: tgt.uid }); } break;
        case 'freezeAll': alive(c).forEach(function (e) { if (!G.ENEMIES[e.id].boss) { e.stun = 1; ev({ t: 'freeze', who: e.uid }); } }); break;
        case 'costDown':
          for (let k = 0; k < (op[2] || 1); k++) {
            const hs = c.hand.filter(function (x) { return costOf(x) > 0; });
            if (!hs.length) break;
            const x = G.pick(c.rng, hs); x.cd = (x.cd || 0) + op[1]; ev({ t: 'cost', uid: x.uid });
          }
          break;
        case 'costDownHand': c.hand.forEach(function (x) { x.tcd = (x.tcd || 0) + op[1]; }); ev({ t: 'cost' }); break;
        case 'copyLast': if (c.lastCard && !(G.CARDS[c.lastCard.id].fx || []).some(function (o) { return o[0] === 'copyLast'; })) for (let k = 0; k < op[1]; k++) if (c.hand.length < HAND_MAX) { const inst = { id: c.lastCard.id, up: c.lastCard.up, uid: c.nextUid++, cd: 99 }; c.hand.push(inst); ev({ t: 'addCard', id: inst.id, to: 'hand' }); } break;
        case 'coin': runFx(c, G.rnd(c.rng) < 0.5 ? op[1] : op[2], tgt, def); ev({ t: 'coin' }); break;
        case 'doubleT': if (tgt && tgt.hp > 0) ['burn', 'vuln', 'weak', 'mark', 'doom'].forEach(function (k) { if (st(tgt, k) > 0) addSt(c, tgt, k, k === 'doom' ? 0 : st(tgt, k)); }); break;
        case 'gold': c.bonusGold = (c.bonusGold || 0) + op[1]; ev({ t: 'goldNote', n: op[1] }); break;
        case 'crack': crack(c, tgt, op[1]); break;
        case 'crackAll': alive(c).forEach(function (e) { crack(c, e, op[1]); }); break;
        case 'if': if (cond(c, op[1], tgt, def)) runFx(c, op[2], tgt, def); break;
        case 'onKill': if (tgt && tgt.hp <= 0) runFx(c, op[1], tgt, def); break;
        default: throw new Error('unknown fx op: ' + op[0]);
      }
    }
  }

  function checkEnd(c) {
    if (c.over) return true;
    if (c.p.hp <= 0) { c.over = 'lose'; ev({ t: 'over', r: 'lose' }); return true; }
    if (alive(c).length === 0) { c.over = 'win'; ev({ t: 'over', r: 'win' }); return true; }
    return false;
  }

  function chooseMove(c, e) {
    const def = G.ENEMIES[e.id];
    e.move = def.ai(e, c);
    if (!def.moves[e.move]) throw new Error('bad move ' + e.move + ' for ' + e.id);
  }

  function doMove(c, e) {
    const m = G.ENEMIES[e.id].moves[e.move], p = c.p;
    ev({ t: 'enemyMove', who: e.uid, name: m.n, k: m.k });
    if (m.d) {
      const base = Math.round(m.d * c.dmgMul), times = m.x || 1;
      for (let i = 0; i < times && p.hp > 0 && e.hp > 0; i++) attack(c, e, p, base);
    }
    if (e.hp > 0 && m.b) gainBlock(c, e, m.b);
    const fx = m.fx || [];
    for (let i = 0; i < fx.length && e.hp > 0 && p.hp > 0; i++) {
      const op = fx[i];
      switch (op[0]) {
        case 'p': addSt(c, p, op[1], op[2]); break;
        case 's': addSt(c, e, op[1], op[2]); break;
        case 'all': alive(c).forEach(function (o) { addSt(c, o, op[1], op[2]); }); break;
        case 'allBlock': alive(c).forEach(function (o) { gainBlock(c, o, op[1]); }); break;
        case 'card': addCard(c, op[1], op[2], op[3] || 1); break;
        case 'heal': { const v = Math.min(op[1], e.maxHp - e.hp); e.hp += v; ev({ t: 'heal', who: e.uid, n: v }); break; }
        case 'cleanse': ['weak', 'vuln', 'burn', 'poison'].forEach(function (s) { if (e.st[s]) { delete e.st[s]; ev({ t: 'st', who: e.uid, s: s, n: 0, v: 0 }); } }); break;
        default: throw new Error('unknown enemy fx: ' + op[0]);
      }
    }
    e.t++; e.last2 = e.last; e.last = e.move;
  }

  function tickDown(u, keys) {
    keys.forEach(function (k) { if (u.st[k] > 0) { u.st[k]--; if (u.st[k] <= 0) delete u.st[k]; } });
  }

  function startTurn(c) {
    const p = c.p;
    c.turn++;
    ev({ t: 'turn', who: 'p', n: c.turn });
    if (!st(p, 'permafrost')) p.block = Math.min(p.block, c.keepBlock || 0);
    c.keepBlock = 0;
    c.played = 0; c.elems = []; c.atkCount = 0; c.alloutUsed = false;
    // コンボはターンごとに途切れる。「流水の型」があれば N×25% を持ち越す (最大100%)
    const keep = Math.min(4, st(p, 'flow'));
    c.combo = Math.floor(c.combo * keep / 4);
    if (c.combo) ev({ t: 'combo', n: c.combo, mul: G.comboMul(c.combo) });
    if (c.turn === 1) {
      if (has(c, 'icecharm')) gainBlock(c, p, 6);
      if (has(c, 'battery')) addSt(c, p, 'charge', 2);
      if (has(c, 'whetstone')) addSt(c, p, 'str', 1);
      if (c.lvStr) addSt(c, p, 'str', c.lvStr);
      G.applyBonus(c, c.bonus || {}, { gainBlock: gainBlock, addSt: addSt, applyToEnemy: applyToEnemy, alive: alive });
      if (has(c, 'crest')) addSt(c, p, 'dex', 1);
      if (has(c, 'spikemail')) addSt(c, p, 'thorns', 2);
      if (has(c, 'flint')) alive(c).forEach(function (e) { burnFromPlayer(c, e, 4); });
      if (has(c, 'redmask')) alive(c).forEach(function (e) { addSt(c, e, 'weak', 1); });
      if (has(c, 'mirror')) alive(c).forEach(function (e) { addSt(c, e, 'vuln', 1); });
      if (has(c, 'engine')) addCard(c, 'wound', 'draw', 1);
    }
    if (has(c, 'hourglass')) gainBlock(c, p, 4);
    if (st(p, 'nextBlock')) { gainBlock(c, p, st(p, 'nextBlock')); delete p.st.nextBlock; }
    c.energy = Math.max(0, 3 + st(p, 'energize') + st(p, 'nextEnergy')
      + (has(c, 'engine') ? 1 : 0) + (has(c, 'crown') ? 1 : 0) + (c.turn === 1 && has(c, 'crystal') ? 1 : 0)
      + (c.turn === 1 && c.bonus && c.bonus.energy1 ? c.bonus.energy1 : 0)
      - (c.turn === 1 && c.side === 'ambush' ? 1 : 0));
    delete p.st.nextEnergy;
    if (st(p, 'ritual')) addSt(c, p, 'str', st(p, 'ritual'));
    if (st(p, 'dynamo')) addSt(c, p, 'charge', st(p, 'dynamo'));
    if (st(p, 'pyre')) { const n = st(p, 'pyre'); alive(c).forEach(function (e) { burnFromPlayer(c, e, n); }); }
    if (st(p, 'miasma')) { const n = st(p, 'miasma'); alive(c).forEach(function (e) { applyToEnemy(c, e, 'poison', 2 * n); }); }
    if (st(p, 'overclock')) { c.energy += st(p, 'overclock'); }
    if (st(p, 'fervor')) addCombo(c, st(p, 'fervor'));
    drawCards(c, Math.max(1, 5 + st(p, 'sage') - st(p, 'overclock') + (has(c, 'tome') ? 1 : 0) + (c.turn === 1 && has(c, 'boots') ? 2 : 0) + (c.turn === 1 && c.bonus && c.bonus.draw1 ? c.bonus.draw1 : 0)));
    G.ruleTurnStart(c);
    // 残響: 前のターンに使った残響カードがもう一度鳴る
    const echoes = c.echoes || []; c.echoes = [];
    echoes.forEach(function (x) {
      const a = alive(c); if (!a.length || p.hp <= 0) return;
      const def = G.cardDef(x), tgt = def.target ? G.pick(c.rng, a) : null;
      ev({ t: 'echo', id: x.id, up: x.up });
      c.curEl = def.el || 'n'; runFx(c, def.fx, tgt, def); c.curEl = null;
    });
    if (st(p, 'darkPact')) { hit(c, p, st(p, 'darkPact'), 'lose'); drawCards(c, 2 * st(p, 'darkPact')); }
    checkEnd(c);
  }

  /** 戦闘を開始して状態を返す。
   *  o: {deck, hp, maxHp, relics, enc:[enemyId], seed:int, hpMul, dmgMul, kind, revive,
   *      side:'normal'|'pre'|'ambush' (先制: 敵が全員ブレイク状態で始まる / 不意打ち: 1ターン目のエネルギー-1),
   *      known:{enemyId:[判明した属性]} (図鑑。戦闘中に判明した分が追記される)} */
  G.startCombat = function (o) {
    const c = {
      rng: { s: o.seed | 0 }, kind: o.kind || 'battle',
      hpMul: o.hpMul || 1, dmgMul: o.dmgMul || 1,
      relics: o.relics.slice(), revive: !!o.revive, reviveUsed: false,
      p: { uid: 0, hp: o.hp, maxHp: o.maxHp, block: 0, st: {} },
      enemies: [], draw: [], hand: [], discard: [], exhaust: [],
      turn: 0, energy: 0, played: 0, elems: [], atkCount: 0, cardCount: 0,
      nextUid: 100000, over: null, kills: 0, dmgDealt: 0, dmgTaken: 0,
      side: o.side || 'normal', known: G.clone(o.known || {}),
      curEl: null, curUid: null, grown: {}, echoes: [], lastCard: null, usedUids: {}, spent: 0, bonusGold: 0, ley: o.ley || null,
      hitAff: null, combo: 0, comboMax: 0, alloutUsed: false, breaks: 0, allouts: 0, finishes: 0, bestHit: 0,
      lvStr: o.str || 0, elLv: o.elLv || null, bonus: o.bonus || null, rule: o.rule || null, handCap: o.rule === 'handCap' ? 6 : 0,
      mainEl: o.mainEl || null, elPlays: {}, keepBlock: 0, unions: 0, unionTurn: {}, sameEl: null, sameRun: 0
    };
    o.enc.forEach(function (id, i) {
      const d = G.ENEMIES[id];
      const hp = Math.max(1, Math.round(G.rrange(c.rng, d.hp[0], d.hp[1]) * c.hpMul));
      const sh = d.sh || 0;
      c.enemies.push({ uid: i + 1, id: id, hp: hp, maxHp: hp, block: 0, st: Object.assign({}, d.init || {}), t: 0, last: null, last2: null, mem: {}, move: null,
        sh: sh, shMax: sh, broken: 0, stun: 0 });
    });
    if (c.side === 'pre') c.enemies.forEach(function (e) { if (!G.ENEMIES[e.id].boss) { e.broken = 1; e.stun = 1; e.sh = 0; } });
    const extra = (o.extra || []).map(function (id, i) { return { id: id, up: o.extraUp || 0, uid: 90000 + i }; });
    c.draw = G.shuffle(c.rng, o.deck.map(function (x) { return { id: x.id, up: x.up, uid: x.uid }; }).concat(extra));
    c.enemies.forEach(function (e) { chooseMove(c, e); });
    startTurn(c);
    return c;
  };

  G.canPlay = function (c, i) {
    const inst = c.hand[i];
    if (!inst || c.over) return false;
    const def = G.cardDef(inst);
    return !def.unplayable && (def.xcost || costOf(inst) <= c.energy);
  };

  /** 手札 i 番目を使う。対象が必要なカードは targetUid を渡す (敵1体なら省略可)。成功で true */
  G.playCard = function (c, i, targetUid) {
    if (!G.canPlay(c, i)) return false;
    const inst = c.hand[i], def = G.cardDef(inst), p = c.p;
    let tgt = null;
    if (def.target) {
      tgt = targetUid != null ? findEnemy(c, targetUid) : null;
      if (!tgt || tgt.hp <= 0) {
        const a = alive(c);
        if (a.length === 1) tgt = a[0]; else return false;
      }
    }
    if (def.xcost) { c.xSpent = c.energy; c.energy = 0; } else c.energy -= costOf(inst);
    delete inst.tcd;
    c.hand.splice(i, 1);
    ev({ t: 'play', uid: inst.uid, id: inst.id, up: inst.up, target: tgt ? tgt.uid : null });

    let reps = 1;
    if (def.type === 'atk' && st(p, 'dbl') > 0) { reps = 2; addSt(c, p, 'dbl', -1); }
    c.curEl = def.el || 'n'; c.curUid = inst.uid;
    const dealt0 = c.dmgDealt, prevEl = c.lastCard ? G.CARDS[c.lastCard.id].el : null;
    for (let r = 0; r < reps && p.hp > 0; r++) {
      if (def.target && tgt.hp <= 0) { const a = alive(c); if (!a.length) break; tgt = G.pick(c.rng, a); }
      runFx(c, def.fx, tgt, def);
    }
    if (def.drain && p.hp > 0) { const v = Math.floor((c.dmgDealt - dealt0) * def.drain / 100); if (v > 0) heal(c, v); }   // 吸収
    c.curEl = null; c.curUid = null;
    if (p.hp > 0 && c.lastTurnCard === c.turn) G.unionArt(c, prevEl, def.el, { hit: hit, alive: alive, gainBlock: gainBlock, applyToEnemy: applyToEnemy, drawCards: drawCards, ev: ev });
    c.lastTurnCard = c.turn;
    if (p.hp > 0) G.ruleOnPlay(c, def, { hit: hit, ev: ev });
    c.grown[inst.uid] = (c.grown[inst.uid] || 0) + 1;
    if (def.echo) c.echoes.push({ id: inst.id, up: inst.up });
    c.lastCard = { id: inst.id, up: inst.up };
    c.usedUids[inst.uid] = 1;
    if (def.el !== 'n') c.elPlays[def.el] = (c.elPlays[def.el] || 0) + 1;

    if (p.hp > 0) {
      if (def.type === 'atk') {
        c.atkCount++;
        if (st(p, 'flameAura')) { const n = st(p, 'flameAura'); alive(c).forEach(function (e) { burnFromPlayer(c, e, n); }); }
        if (st(p, 'tempest')) { const a = alive(c); if (a.length) hit(c, G.pick(c.rng, a), st(p, 'tempest'), 'bolt'); }
        if (has(c, 'fan') && c.atkCount % 3 === 0) gainBlock(c, p, 4);
      }
      if (def.type === 'skl') alive(c).forEach(function (e) { if (st(e, 'enrage')) addSt(c, e, 'str', st(e, 'enrage')); });
      if (def.el !== 'n' && c.elems.indexOf(def.el) < 0) {
        if (c.elems.length >= 1) {
          if (st(p, 'harmony')) gainBlock(c, p, st(p, 'harmony'));
          if (has(c, 'core')) alive(c).forEach(function (e) { hit(c, e, 3, 'bolt'); });
        }
        c.elems.push(def.el);
      }
      c.cardCount++;
      if (has(c, 'inkpot') && c.cardCount % 10 === 0) drawCards(c, 1);
    }
    c.played++;
    if (def.type === 'pow') ev({ t: 'power', uid: inst.uid });
    else if (def.exhaust) { c.exhaust.push(inst); ev({ t: 'exhaust', uid: inst.uid }); }
    else c.discard.push(inst);
    checkEnd(c);
    return true;
  };

  /** ターン終了 → 敵の行動 → 次のプレイヤーターン開始まで進める */
  G.endTurn = function (c) {
    if (c.over) return false;
    const p = c.p;
    if (st(p, 'frostAura')) gainBlock(c, p, st(p, 'frostAura'));
    if (st(p, 'blockCombo') && c.combo) gainBlock(c, p, c.combo * st(p, 'blockCombo'));
    if (has(c, 'frostring') && p.block === 0) gainBlock(c, p, 5);
    if (st(p, 'charge') > 0) { const n = st(p, 'charge'); alive(c).forEach(function (e) { hit(c, e, n, 'bolt'); }); }
    if (has(c, 'rod')) { const a = alive(c); if (a.length) hit(c, G.pick(c.rng, a), 3, 'bolt'); }
    if (checkEnd(c)) return true;
    // 手札を捨てる (眩暈は消滅)
    const hand = c.hand; c.hand = [];
    hand.forEach(function (inst) {
      delete inst.tcd;
      if (G.cardDef(inst).retain) c.hand.push(inst);
      else if (G.cardDef(inst).ethereal) { c.exhaust.push(inst); ev({ t: 'exhaust', uid: inst.uid }); }
      else c.discard.push(inst);
    });
    ev({ t: 'discardHand' });
    if (st(p, 'burn') > 0) { hit(c, p, st(p, 'burn'), 'burn'); const b = Math.floor(st(p, 'burn') / 2); if (b > 0) p.st.burn = b; else delete p.st.burn; }
    tickDown(p, ['weak', 'vuln', 'frail']);
    if (checkEnd(c)) return true;

    ev({ t: 'turn', who: 'e', n: c.turn });
    const list = c.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.hp <= 0) continue;
      e.block = 0;
      if (st(e, 'burn') > 0) {
        const b = st(e, 'burn');
        hit(c, e, b, 'burn');
        if (e.hp > 0) { const nb = Math.floor(b / 2); if (nb > 0) e.st.burn = nb; else delete e.st.burn; }
      }
      if (e.hp <= 0) continue;
      if (st(e, 'poison') > 0) {
        const pn = st(e, 'poison');
        hit(c, e, pn, 'poison');
        if (e.hp > 0) { if (pn > 1) e.st.poison = pn - 1; else delete e.st.poison; ev({ t: 'st', who: e.uid, s: 'poison', n: -1, v: e.st.poison || 0 }); }
      }
      if (e.hp <= 0) continue;
      if (st(e, 'doom') > 0) {
        // 死の宣告: 数字が0になると最大HPの25%を失う
        e.st.doom--; ev({ t: 'st', who: e.uid, s: 'doom', n: -1, v: e.st.doom });
        if (e.st.doom <= 0) { delete e.st.doom; hit(c, e, Math.ceil(e.maxHp * 0.25), 'lose'); if (e.hp <= 0) continue; }
      }
      if (e.stun) {
        // ブレイク直後・凍結中の敵ターン: 行動できない
        const was = e.broken;
        e.stun = 0; e.broken = Math.max(0, e.broken - 1); e.t++;
        ev({ t: 'stunned', who: e.uid });
        if (was && !e.broken) { e.sh = e.shMax; ev({ t: 'recover', who: e.uid, sh: e.sh }); }
      } else {
        if (e.broken) { e.broken = 0; e.sh = e.shMax; ev({ t: 'recover', who: e.uid, sh: e.sh }); }
        doMove(c, e);
      }
      if (e.hp > 0) {
        if (st(e, 'ritual')) addSt(c, e, 'str', st(e, 'ritual'));
        if (c.turn >= FRENZY_TURN) addSt(c, e, 'str', 2 + (c.turn - FRENZY_TURN));
        tickDown(e, ['weak', 'vuln', 'mark']);
      }
      if (p.hp <= 0) break;
    }
    if (checkEnd(c)) return true;
    alive(c).forEach(function (e) { chooseMove(c, e); });
    startTurn(c);
    return true;
  };

  /** 敵の予告情報 (現在の補正込み)。UI と bot が使う */
  G.intent = function (c, e) {
    const m = G.ENEMIES[e.id].moves[e.move];
    if (e.stun) return { name: 'ブレイク中', k: 'stun', dmg: 0, times: 0, block: 0, fx: [] };
    const out = { name: m.n, k: m.k, dmg: 0, times: 0, block: m.b || 0, fx: m.fx || [] };
    if (m.d) { out.dmg = calcAtk(c, e, c.p, Math.round(m.d * c.dmgMul)); out.times = m.x || 1; }
    return out;
  };
  G.aliveEnemies = alive;
  G.findEnemy = findEnemy;
})(globalThis.G);
