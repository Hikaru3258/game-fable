/* run.js — ラン全体の進行: マップ生成・報酬・店・イベント・休憩。
   すべての操作は G.act(run, action) を通る (行動ログ=リプレイ・bot・UI 共通の唯一の入口)。
   run は JSON 化可能。 */
(function (G) {
  'use strict';

  // v6: 難易度はひとつ。倒れても町に戻るだけなので、救済は「町で立て直せること」
  G.DIFF = {
    normal: { name: 'ふつう', hp: 80, hpMul: 2.8, dmgMul: 1.9, spring: 1, actHeal: 1, winHeal: 0.08, gold: 1 }
  };
  const DEEP = { hpMul: 1.6, dmgMul: 1.35, reward: 1.5 };
  const CARD_CHANCE = 0.3, CARD_PITY = 3;   // 普通の戦闘でカード報酬が出る確率 / 何回出なければ確定にするか
  const ARENA_ROUNDS = 3;
  const ACTS = 3;
  const PRICE = { c: 48, u: 75, r: 125 };
  const RELIC_PRICE = 150;
  G.ACTS = ACTS;

  // ---------------- レベル (v4) ----------------
  // 戦った敵の強さ (平均HP) に応じて経験値。上がるたびに最大HP+5・HPを30%回復、3の倍数で力+1 (戦闘開始時)
  const LV = { HP: 5, HEAL: 0.3, STR_EVERY: 3, EXP_DIV: 3, NEED_BASE: 14, NEED_PER: 10 };
  G.LV_PARAMS = LV;
  G.expNeed = function (lv) { return LV.NEED_BASE + LV.NEED_PER * (lv - 1); };
  G.lvStr = function (lv) { return Math.floor(lv / LV.STR_EVERY); };
  G.expOf = function (enc) {
    return enc.reduce(function (a, id) { const d = G.ENEMIES[id]; return a + Math.max(2, Math.round((d.hp[0] + d.hp[1]) / 2 / LV.EXP_DIV)); }, 0);
  };
  // ---- カードの熟練: 勝った戦闘で使ったカードは熟練が1上がり、+ まで6戦・++ までさらに12戦で自動的に強化 ----
  //      強いカード (レア・奥義) は使い込みでは強くならない (鍛冶屋・合成で強化する)
  const MASTERY = [6, 12], EGG_WINS = 6;
  G.MASTERY = MASTERY; G.EGG_WINS = EGG_WINS;
  G.masteryNeed = function (inst) { return MASTERY[inst.up || 0] || 0; };
  function gainMastery(run, used) {
    const out = [];
    run.deck.forEach(function (inst) {
      if (!used[inst.uid] || (inst.up || 0) >= G.UP_MAX || !G.canMaster(inst.id)) return;
      inst.mx = (inst.mx || 0) + 1;
      if (inst.mx >= G.masteryNeed(inst)) { inst.up = (inst.up || 0) + 1; delete inst.mx; out.push(G.cardName(inst)); }
    });
    return out;
  }

  // ---- 討伐依頼 (v5): 階ごとにシードで2つ。達成で報酬 ----
  const QUESTS = [
    { k: 'combo', n: [15, 22, 30], text: function (n) { return '1回の戦闘で' + n + 'コンボ'; } },
    { k: 'finish', n: [1, 1, 2], text: function (n) { return 'フィニッシュを' + n + '回決める'; } },
    { k: 'pre', n: [3, 3, 4], text: function (n) { return '先制で' + n + '回勝つ'; } },
    { k: 'nodmg', n: [1, 1, 1], text: function () { return 'ダメージを受けずに勝つ'; } },
    { k: 'kills', n: [8, 10, 12], text: function (n) { return '魔物を' + n + '体倒す'; } },
    { k: 'bigHit', n: [60, 110, 180], text: function (n) { return '一撃で' + n + 'ダメージ以上'; } },
    { k: 'ley', n: [2, 2, 3], text: function (n) { return '地脈の上で' + n + '回勝つ'; } }
  ];
  const QUEST_REWARDS = [['gold', 40], ['relic', 20], ['upgrade', 25], ['maxHp', 15]];
  G.questText = function (q) { return QUESTS.filter(function (x) { return x.k === q.k; })[0].text(q.n); };
  G.questRewardText = function (q) { return { gold: q.amt + 'ゴールド', relic: 'レリック', upgrade: 'カード2枚強化', maxHp: '最大HP+' + q.amt }[q.reward]; };
  G.rollQuests = function (run, mapId) {
    const r = run.rng.map, act = G.MAPS[mapId].act, pool = QUESTS.slice(), out = [];
    for (let i = 0; i < 2; i++) {
      const q = pool.splice(G.rint(r, pool.length), 1)[0];
      const rw = G.wpick(r, QUEST_REWARDS.map(function (x) { return x[0]; }), QUEST_REWARDS.map(function (x) { return x[1]; }));
      out.push({ map: mapId, k: q.k, n: q.n[act], prog: 0, done: false, reward: rw, amt: rw === 'gold' ? 70 + 30 * act : rw === 'maxHp' ? 6 + 2 * act : 0 });
    }
    run.quests = (run.quests || []).concat(out);
  };
  function questStep(run, c, onLey) {
    const done = [];
    (run.quests || []).forEach(function (q) {
      if (q.done || q.map !== run.world.map) return;
      switch (q.k) {
        case 'combo': q.prog = Math.max(q.prog, c.comboMax); break;
        case 'finish': q.prog += c.finishes || 0; break;
        case 'pre': if (c.side === 'pre') q.prog++; break;
        case 'nodmg': if (c.dmgTaken === 0) q.prog = 1; break;
        case 'kills': q.prog += c.kills; break;
        case 'bigHit': q.prog = Math.max(q.prog, c.bestHit); break;
        case 'ley': if (onLey) q.prog++; break;
        default: break;
      }
      if (q.prog >= q.n) {
        q.done = true; q.prog = q.n;
        if (q.reward === 'gold') run.gold += q.amt;
        else if (q.reward === 'maxHp') { run.maxHp += q.amt; run.hp += q.amt; }
        else if (q.reward === 'upgrade') upgradeRandom(run, 2, run.rng.reward);
        else q.got = gainRandomRelic(run, run.rng.reward);
        done.push(q);
      }
    });
    return done;
  }

  function gainExp(run, n) {
    const out = { exp: n, ups: [] };
    run.exp += n;
    while (run.exp >= G.expNeed(run.lv)) {
      run.exp -= G.expNeed(run.lv); run.lv++;
      run.maxHp += LV.HP; run.hp += LV.HP;
      const heal = Math.min(run.maxHp - run.hp, Math.round(run.maxHp * LV.HEAL));
      run.hp += heal;
      run.sp = (run.sp || 0) + 1;
      out.ups.push({ lv: run.lv, hp: LV.HP, heal: heal, str: run.lv % LV.STR_EVERY === 0 ? 1 : 0, sp: 1 });
    }
    if (out.ups.length) G.chat(run, G.CHAT.levelUp);
    return out;
  }

  function newInst(run, id, up) { return { id: id, up: up || 0, uid: run.uid++ }; }
  function hasRelic(run, id) { return run.relics.indexOf(id) >= 0; }
  function ownsRelic(run, id) { return hasRelic(run, id) || (run.bag || []).indexOf(id) >= 0; }
  function say(run, who, lines) { run.world.msg = { who: who || '', lines: lines }; }

  // ---------------- カード・レリック抽選 ----------------
  function rollCard(run, weights, exclude) {
    const r = run.rng.reward;
    for (let tries = 0; tries < 30; tries++) {
      const rar = G.wpick(r, ['c', 'u', 'r'], weights);
      const own = G.rnd(r) < 0.45;
      const pool = G.cardPool(function (d) { return d.rar === rar && (!own || d.el === run.element); });
      const id = G.pick(r, pool);
      if (exclude.indexOf(id) < 0) return id;
    }
    return G.pick(r, G.cardPool());
  }
  function rollCards(run, n, weights) {
    const ids = [], upChance = [0, 0.15, 0.3][run.act];
    for (let i = 0; i < n; i++) ids.push(rollCard(run, weights, ids));
    return ids.map(function (id) { return newInst(run, id, G.rnd(run.rng.reward) < upChance); });
  }
  function relicPool(run, pool) {
    return Object.keys(G.RELICS).filter(function (id) { return G.RELICS[id].pool === pool && !ownsRelic(run, id); });
  }
  function upgradable(run) {
    return run.deck.filter(function (c) { return (c.up || 0) < G.UP_MAX && G.CARDS[c.id].up; });
  }
  function upgradeRandom(run, n, rng) {
    let done = 0;
    for (let i = 0; i < n; i++) {
      const u = upgradable(run);
      if (!u.length) break;
      const x = G.pick(rng, u); x.up = (x.up || 0) + 1; delete x.mx; done++;
    }
    return done;
  }
  function gainRelic(run, id) {
    G.equipOrBag(run, id);
    if (id === 'ironheart') { run.maxHp += 10; run.hp += 10; }
    if (id === 'dragonheart') { run.maxHp += 20; run.hp += 20; }
    if (id === 'coin') run.gold += 100;
    if (id === 'hammer') upgradeRandom(run, 2, run.rng.misc);
    if (id === 'feather') run.reviveLeft = 1;
    if (id === 'egg') run.eggWins = 0;
  }
  function gainRandomRelic(run, rng, boss) {
    const pool = boss && relicPool(run, 'boss').length ? relicPool(run, 'boss') : relicPool(run, 'common');
    if (!pool.length) { run.gold += 60; return null; }
    const id = G.pick(rng, pool);
    gainRelic(run, id);
    return id;
  }
  G.gainRelicPublic = gainRelic;
  G.cardPrice = function (run, def) {
    return Math.round(PRICE[def.rar] * (hasRelic(run, 'merchant') ? 0.8 : 1));
  };

  // ---------------- ラン開始 ----------------
  /** o: {seed?:string, diff:'easy'|'normal'|'hard', element:'fire'|'ice'|'storm'|'shadow'} */
  G.newRun = function (o) {
    const seed = String(o.seed == null || o.seed === '' ? G.randomSeed() : o.seed);
    const diff = 'normal';
    const element = G.STARTER[o.element] ? o.element : 'fire';
    const h = G.hashSeed(seed), D = G.DIFF[diff];
    const run = {
      v: G.VERSION, seed: seed, diff: diff, element: element,
      rng: { map: { s: h ^ 0x1111 }, combat: { s: h ^ 0x2222 }, reward: { s: h ^ 0x3333 }, misc: { s: h ^ 0x4444 } },
      hp: D.hp, maxHp: D.hp, gold: 60, deck: [], relics: [G.START_RELIC[element]],
      act: 0, phase: 'explore', world: G.newWorld(), bestiary: {}, lv: 1, exp: 0, quests: [], eggWins: 0,
      combat: null, reward: null, event: null, shop: null, pick: null,
      uid: 1, removeCost: 75, reviveLeft: 0, seenEvents: [],
      stats: { battles: 0, elites: 0, bosses: 0, turns: 0, dmgDealt: 0, dmgTaken: 0, kills: 0,
        pre: 0, ambush: 0, breaks: 0, allouts: 0, finishes: 0, maxCombo: 0, bestHit: 0, steps: 0 },
      deaths: 0, checkpoint: null, log: []
    };
    G.rpgInit(run);
    if (o.slot) run.slot = o.slot;
    if (G.DEMO_DECK && G.DEMO_DECKS) {
      // デモ: 旅の終わりに組み上がる完成形のデッキで始める。重さの上限はこのデッキが収まるよう広げる
      G.demoDeckList(element).forEach(function (c) { run.deck.push(newInst(run, c.id, c.up)); });
      run.capBonus = Math.max(0, G.deckWeight(run) - G.deckCap(run)) + 4;
    } else {
      ['strike', 'strike', 'strike', 'strike', 'defend', 'defend', 'defend', 'defend', G.STARTER[element], G.STARTER[element]]
        .forEach(function (id) { run.deck.push(newInst(run, id, 0)); });
    }
    G.enterMap(run, G.FIRST_MAP);
    say(run, '', G.STORY.intro);
    return run;
  };

  // ---------------- チェックポイント (泉・階の到着) ----------------
  G.makeCheckpoint = function () { /* v6: 倒れても町に戻るだけなので記録は取らない */ };
  /** 倒れたら町の宿屋で目を覚ます。所持金は半分。それまでに得たカード・経験はそのまま (長編RPG式) */
  function retry(run) {
    run.deaths++;
    run.gold = Math.floor(run.gold / 2);
    run.combat = null; run.reward = null; run.arena = null; run.world.battle = null;
    run.hp = run.maxHp;
    run.time = Math.ceil(((run.time || 0) + 1) / G.TIME.DAY) * G.TIME.DAY;
    run.phase = 'explore';
    G.enterMap(run, G.TOWN_MAP);
    say(run, '宿屋のおかみ', ['……気がついたかい？　町の入口で倒れてたんだよ。', '所持金が半分になった。カードと経験はそのまま残っている。']);
  }

  // ---------------- 戦闘・祭壇・店への出入り ----------------
  function startBattle(run, enc) {
    const m = G.worldMob(run, enc.key);
    const kind = m.pool === 'boss' ? 'boss' : m.pool === 'elite' ? 'elite' : 'battle';
    if (kind === 'battle' && G.mobIsWeak(run, m)) { quickWin(run, enc.key, m); return; }
    runCombat(run, m.enc, kind, enc.side, enc.key);
  }
  /** 格下の魔物: 触れただけで蹴散らす (経験とゴールドは半分、カードは出ない) */
  function quickWin(run, key, m) {
    G.worldMobDefeated(run, key);
    const exp = Math.max(1, Math.round(G.expOf(m.enc) / 2)), gold = Math.round(G.rrange(run.rng.reward, 5, 9));
    run.gold += gold;
    const lv = gainExp(run, exp);
    run.stats.kills += m.enc.length;
    if (G.worldFx && G.logFx) G.worldFx.push({ t: 'crush', key: key });
    say(run, '', ['格下の魔物を蹴散らした！　' + exp + 'の経験値と' + gold + 'ゴールド。'].concat(lv.ups.map(function (u) { return 'レベル' + u.lv + 'に上がった！'; })));
  }
  function runCombat(run, encIds, kind, side, key) {
    const D = G.DIFF[run.diff], map = G.MAPS[run.world.map], deep = !!map.deep, night = G.isNight(run);
    const ley = key ? G.leyAt(run, run.world.x, run.world.y) : null;
    run.world.battle = { key: key, side: side, kind: kind, ley: ley, night: night, deep: deep };
    if (side === 'pre') run.stats.pre++; else if (side === 'ambush') run.stats.ambush++;
    const rule = kind === 'boss' ? G.bossRule(encIds) : null;
    const comp = run.comp && G.COMPANIONS[run.comp];
    run.combat = G.startCombat({
      deck: run.deck, hp: run.hp, maxHp: run.maxHp, relics: run.relics,
      enc: encIds, seed: G.rint(run.rng.combat, 0x7fffffff),
      hpMul: D.hpMul * (night ? G.TIME.NIGHT_HP : 1) * (deep ? DEEP.hpMul : 1) * (kind === 'arena' ? 1.1 : 1),
      dmgMul: D.dmgMul * (deep ? DEEP.dmgMul : 1), kind: kind === 'arena' ? 'elite' : kind, revive: run.reviveLeft > 0,
      side: side, known: run.bestiary, str: G.lvStr(run.lv || 1), ley: ley,
      elLv: G.elLevels(run), bonus: G.combatBonus(run), rule: rule ? rule.id : null, mainEl: run.element,
      extra: comp ? G.compCards(run.comp, G.compLv(run, run.comp)) : [], extraUp: comp ? G.compUp(G.compLv(run, run.comp)) : 0
    });
    run.phase = 'combat';
    afterCombatStep(run);
  }
  /** 闘技場: 今いる所までの強敵と3連戦 */
  G.startArena = function (run) {
    const act = Math.min(2, run.world.maps.b3 ? 2 : run.world.maps.b2 ? 1 : 0);
    const enc = G.pick(run.rng.map, G.ENCOUNTERS[act].elite).slice();
    run.arena.round++;
    runCombat(run, enc, 'arena', 'normal', null);
  };
  /** 町の道具屋: 毎朝品物が入れ替わる。夜は掘り出し物の多い夜市 */
  G.enterTownShop = function (run) {
    const key = 'town:' + G.dayOf(run) + (G.isNight(run) ? ':n' : ':d');
    const S = G.worldState(run);
    run.shop = S.shops[key] || rollShop(run, G.isNight(run) ? 'rare' : null);
    run.shop.key = key;
    run.phase = 'shop';
  };
  function enterEvent(run) {
    const r = run.rng.misc;
    let pool = G.EVENTS.filter(function (e) { return run.seenEvents.indexOf(e.id) < 0; });
    if (!pool.length) { run.seenEvents = []; pool = G.EVENTS; }
    const e = G.pick(r, pool);
    run.seenEvents.push(e.id);
    run.event = { id: e.id, done: false, result: [] };
    run.phase = 'event';
  }
  // 行商人の気質 (シードで決まる): 品ぞろえと値段が変わる
  const SHOP_STYLES = {
    normal: { name: 'よろず屋', lead: 'いろいろ揃えてるよ。', n: 5, w: [50, 37, 13], relics: 2, price: 1 },
    element: { name: '属性の専門店', lead: 'この属性なら任せときな。', n: 6, w: [40, 42, 18], relics: 1, price: 1 },
    rare: { name: '骨董商', lead: '値は張るが、いい物しか置かないよ。', n: 4, w: [0, 45, 55], relics: 2, price: 1.15 },
    relic: { name: '遺物商', lead: '珍しい遺物が入ったんだ。', n: 3, w: [40, 40, 20], relics: 3, price: 1 },
    bargain: { name: '叩き売り', lead: '在庫処分だ！　安いよ安いよ！', n: 7, w: [60, 32, 8], relics: 1, price: 0.75 }
  };
  G.SHOP_STYLES = SHOP_STYLES;
  function rollShop(run, force) {
    const r = run.rng.reward;
    const style = force || G.wpick(r, ['normal', 'element', 'rare', 'relic', 'bargain'], [30, 20, 15, 15, 20]), S = SHOP_STYLES[style];
    const focus = style === 'element' ? G.pick(r, ['fire', 'ice', 'storm', 'shadow']) : null;
    const insts = focus ? Array.from({ length: S.n }, function () { return newInst(run, G.pick(r, G.cardPool(function (d) { return d.el === focus; })), G.rnd(r) < 0.2); })
      : rollCards(run, S.n, S.w);
    const cards = insts.map(function (inst) {
      const d = G.CARDS[inst.id];
      return { inst: inst, price: Math.round((G.cardPrice(run, d) + G.rrange(r, -5, 5) + (inst.up ? 20 : 0)) * S.price), sold: false };
    });
    const pool = G.shuffle(r, relicPool(run, 'common')).slice(0, S.relics);
    const relics = pool.map(function (id) {
      return { id: id, price: Math.round((RELIC_PRICE + G.rrange(r, -10, 10)) * S.price * (hasRelic(run, 'merchant') ? 0.8 : 1)), sold: false };
    });
    return { cards: cards, relics: relics, removed: false, style: style, focus: focus };
  }
  function enterShop(run, key) {
    const S = G.worldState(run);
    run.shop = S.shops[key] || rollShop(run);
    run.shop.key = key;
    run.phase = 'shop';
  }
  /** 戦闘・宝・祭壇・店・鍛冶から探索に戻る */
  function finish(run) {
    const bt = run.world.battle;
    run.reward = null; run.event = null; run.pick = null; run.combat = null;
    if (run.shop) { G.worldState(run).shops[run.shop.key] = run.shop; run.shop = null; }
    run.world.battle = null;
    run.phase = 'explore';
    if (bt && bt.kind === 'arena') {
      if (run.arena && run.arena.round < ARENA_ROUNDS) { G.startArena(run); return; }
      run.arena = null;
      say(run, '闘技場の番人', ['見事！　3連戦を制した！', 'また明日、挑みに来い。']);
      return;
    }
    if (bt && bt.kind === 'boss') {
      const deep = !!G.MAPS[run.world.map].deep;
      run.flags[run.world.map.replace('d', 'b') + (deep ? 'deep' : 'boss')] = 1;
      if (run.act >= ACTS - 1) {
        if (deep) { run.flags.deepClear = 1; say(run, '', ['深層の主を打ち倒した！', '深淵の奥底から、静かな光が差している。']); return; }
        run.flags.clear = 1; run.phase = 'victory'; return;
      }
      run.hp = Math.min(run.maxHp, run.hp + Math.round((run.maxHp - run.hp) * G.DIFF[run.diff].actHeal));
      say(run, '', ['階の主を倒した！　体に力がみなぎる。', '下り階段が通れるようになった。']);
    }
    if (bt && bt.kind === 'elite' && run.world.map === 'b2') run.flags.b2elite = 1;
  }

  // ---------------- 探索中の「調べる」 ----------------
  const HANDLERS = {
    chest: function (run, item) {
      const r = run.rng.reward;
      if (item.gold) { const g = Math.round(item.gold * G.DIFF[run.diff].gold); run.gold += g; say(run, '', ['宝箱を開けた。', g + 'ゴールドを手に入れた！']); }
      else if (item.key) { run.world.keys++; say(run, '', ['宝箱を開けた。', '古びた鍵を手に入れた！']); }
      else if (item.maxHp) { run.maxHp += item.maxHp; run.hp += item.maxHp; say(run, '', ['宝箱を開けた。', '命の木の実！　最大HPが' + item.maxHp + '増えた。']); }
      else if (item.upgrade) { const k = upgradeRandom(run, 2, r); say(run, '', ['宝箱を開けた。', k ? '鍛錬の書！　カード' + k + '枚が強化された。' : '鍛錬の書……強化できるカードがなかった。']); }
      else if (item.relic) { const id = gainRandomRelic(run, r, G.MAPS[run.world.map].deep); say(run, '', ['宝箱を開けた。', id ? 'レリック「' + G.RELICS[id].name + '」を手に入れた！' : '60ゴールドを手に入れた。']); }
      else if (item.card) {
        let opts;
        if (item.card === 'rare') opts = rollCards(run, 3, [0, 30, 70]);
        else if (item.card === 'element') {
          opts = rollCards(run, 3, [0, 60, 40]);
          const ids = G.cardPool(function (d) { return d.el === run.element && d.rar !== 'c'; });
          opts[0] = newInst(run, G.pick(r, ids), 0);
        } else opts = rollCards(run, 3, [55, 35, 10]);
        run.reward = { gold: 0, relic: null, steps: [{ k: 'card', opts: opts }], i: 0, chest: true };
        run.phase = 'reward';
      }
    },
    spring: function (run, def, used) {
      if (!used) {
        const amt = Math.round(run.maxHp * def.heal * G.DIFF[run.diff].spring * (hasRelic(run, 'herbs') ? 1.25 : 1));
        const v = Math.min(amt, run.maxHp - run.hp);
        run.hp += v;
        say(run, '', ['泉の水を飲んだ。HPが' + v + '回復した。']);
      } else {
        say(run, '', ['泉は涸れている。（町に戻って出直せば、また湧いている）']);
      }
    },
    anvil: function (run) {
      if (!pickable(run, 'upgrade').length) return false;
      run.pick = { mode: 'upgrade', ret: 'explore', cancel: true };
      run.phase = 'pick';
      return true;
    },
    altar: function (run) { enterEvent(run); },
    merchant: function (run, e) { enterShop(run, e.key); }
  };
  function worldHandlers(run) {
    return {
      chest: function (item) { HANDLERS.chest(run, item); },
      spring: function (d, e, used) { HANDLERS.spring(run, d, used); },
      anvil: function () { return HANDLERS.anvil(run); },
      altar: function () { HANDLERS.altar(run); },
      merchant: function (e) { HANDLERS.merchant(run, e); },
      svc: function (d) { return G.talkSvc(run, d); },
      mob: function (enc) { startBattle(run, enc); }
    };
  }

  // ---------------- 戦闘の決着 ----------------
  function afterCombatStep(run) {
    const c = run.combat;
    if (!c || !c.over) return;
    const n = { type: run.world.battle.kind }, s = run.stats, D = G.DIFF[run.diff];
    s.turns += c.turn; s.dmgDealt += c.dmgDealt; s.dmgTaken += c.dmgTaken; s.kills += c.kills;
    s.breaks += c.breaks; s.allouts += c.allouts; s.finishes = (s.finishes || 0) + (c.finishes || 0); s.maxCombo = Math.max(s.maxCombo, c.comboMax); s.bestHit = Math.max(s.bestHit, c.bestHit);
    run.bestiary = c.known;
    if (c.reviveUsed) { run.reviveLeft = 0; run.relics = run.relics.filter(function (x) { return x !== 'feather'; }); }
    run.maxHp = c.p.maxHp;
    s.unions = (s.unions || 0) + (c.unions || 0);
    run.elx = run.elx || {};
    Object.keys(c.elPlays || {}).forEach(function (el) { run.elx[el] = (run.elx[el] || 0) + c.elPlays[el]; });
    const bt = run.world.battle;
    if (c.over === 'lose') {
      if (bt.kind === 'arena') {
        // 闘技場で負けても町で倒れるだけ (お金は減らない)
        run.hp = 1; run.combat = null; run.arena = null; run.world.battle = null; run.phase = 'explore';
        say(run, '闘技場の番人', ['そこまで！　今日はここまでだ。', '（HPが1で残った。宿屋で休もう）']);
        return;
      }
      run.hp = 0; run.phase = 'defeat'; return;
    }
    run.hp = c.p.hp;
    const encIds = c.enemies.map(function (e) { return e.id; });
    if (bt.key) G.worldMobDefeated(run, bt.key);
    // 勝利の息吹: 勝つたびに最大HPの一定割合を回復 + スキル・仲間の手当て
    run.winHeal = Math.min(run.maxHp - run.hp, Math.round(run.maxHp * D.winHeal) + G.winHealBonus(run));
    run.hp += run.winHeal;
    if (run.hp < run.maxHp * 0.3) G.chat(run, G.CHAT.lowHp);
    if (hasRelic(run, 'shadowring')) run.hp = Math.min(run.maxHp, run.hp + 5);
    if (hasRelic(run, 'dragonheart')) run.hp = Math.min(run.maxHp, run.hp + 5);
    const r = run.rng.reward;
    const boost = (bt.night ? G.TIME.NIGHT_REWARD : 1) * (bt.deep ? DEEP.reward : 1);
    const base = n.type === 'boss' ? G.rrange(r, 55, 65) : n.type === 'elite' || n.type === 'arena' ? G.rrange(r, 28, 36) : G.rrange(r, 12, 18);
    const gold = Math.round(base * D.gold * boost * (hasRelic(run, 'luckycat') ? 1.25 : 1));
    run.gold += gold;
    if (c.bonusGold) run.gold += c.bonusGold;
    // 同じ魔物を何度も倒すと、その技を覚える
    const learned = [];
    run.kills = run.kills || {};
    encIds.forEach(function (id) {
      run.kills[id] = (run.kills[id] || 0) + 1;
      if (run.kills[id] === G.LEARN_KILLS) {
        const cid = G.learnCardOf(id);
        if (cid) { const inst = newInst(run, cid, 0); learned.push({ enemy: id, card: cid, where: G.gainCard(run, inst) }); }
      }
    });
    const rw = { gold: gold + (c.bonusGold || 0), relic: null, steps: [], i: 0, lv: gainExp(run, Math.round(G.expOf(encIds) * boost)),
      mastered: gainMastery(run, c.usedUids || {}), quests: bt.key ? questStep(run, c, !!bt.ley) : [], hatched: null, learned: learned,
      night: bt.night, arena: n.type === 'arena' ? run.arena.round : 0, comp: G.compWin(run) };
    if (hasRelic(run, 'egg') && ++run.eggWins >= EGG_WINS) {
      run.relics = run.relics.filter(function (x) { return x !== 'egg'; });
      const pool = relicPool(run, 'boss');
      if (pool.length) { rw.hatched = G.pick(r, pool); gainRelic(run, rw.hatched); }
    }
    const nCards = hasRelic(run, 'crown') ? 2 : 3;
    if (n.type === 'arena') {
      s.elites++;
      if (run.arena.round >= ARENA_ROUNDS) {
        run.flags.arenaWin = 1;
        rw.relic = gainRandomRelic(run, r);
        rw.steps.push({ k: 'card', opts: rollCards(run, nCards, [0, 40, 60]) });
      }
    } else if (n.type === 'boss') {
      s.bosses++;
      if (run.act < ACTS - 1 || G.MAPS[run.world.map].deep) {
        const opts = G.shuffle(r, relicPool(run, 'boss')).slice(0, 3);
        if (opts.length) rw.steps.push({ k: 'relic', opts: opts });
        const cardOpts = rollCards(run, nCards, [0, 50, 50]);
        // ボス報酬には必ず奥義を1枚混ぜる (自属性か無属性を優先)
        if (!cardOpts.some(function (x) { return G.CARDS[x.id].ult; })) {
          const ults = G.cardPool(function (d) { return d.ult && (d.el === run.element || d.el === 'n'); });
          cardOpts[cardOpts.length - 1] = newInst(run, G.pick(r, ults), 0);
        }
        rw.steps.push({ k: 'card', opts: cardOpts });
      }
    } else if (n.type === 'elite') {
      s.elites++;
      rw.relic = gainRandomRelic(run, r);
      rw.steps.push({ k: 'card', opts: rollCards(run, nCards, [40, 45, 15]) });
    } else {
      s.battles++;
      // v6: カードは毎回ではない (長い旅の中で少しずつデッキを作る)。出ない戦闘が続いたら確定
      run.noCard = (run.noCard || 0) + 1;
      if (run.noCard >= CARD_PITY || G.rnd(r) < CARD_CHANCE) { run.noCard = 0; rw.steps.push({ k: 'card', opts: rollCards(run, nCards, [62, 31, 7]) }); }
    }
    run.combat = null;
    run.reward = rw;
    run.phase = 'reward';
    rw.steps.push({ k: 'summary' });
  }

  // ---------------- イベント ----------------
  function applyEventFx(run, fx, out) {
    const r = run.rng.misc;
    fx.forEach(function (op) {
      switch (op[0]) {
        case 'gold': run.gold = Math.max(0, run.gold + op[1]); out.push(op[1] >= 0 ? op[1] + 'ゴールドを得た。' : (-op[1]) + 'ゴールドを支払った。'); break;
        case 'hp': {
          if (op[1] >= 0) { const v = Math.min(op[1], run.maxHp - run.hp); run.hp += v; out.push('HPが' + v + '回復した。'); }
          else { const v = Math.min(-op[1], run.hp - 1); run.hp -= v; out.push('HPを' + v + '失った。'); }
          break;
        }
        case 'hpPct': { const v = Math.min(Math.round(run.maxHp * op[1] / 100), run.maxHp - run.hp); run.hp += v; out.push('HPが' + v + '回復した。'); break; }
        case 'maxHp': run.maxHp += op[1]; run.hp += op[1]; out.push('最大HPが' + op[1] + '増えた。'); break;
        case 'card': {
          let id;
          if (op[1] === 'rare') id = rollCard(run, [0, 0, 1], []);
          else if (op[1] === 'element') id = G.pick(r, G.cardPool(function (d) { return d.el === run.element && d.rar !== 'c'; }));
          else id = rollCard(run, [55, 35, 10], []);
          const where = G.gainCard(run, newInst(run, id, 0));
          out.push('「' + G.CARDS[id].name + '」を得た。' + (where === 'stash' ? '（倉庫へ）' : ''));
          break;
        }
        case 'relic': { const id = gainRandomRelic(run, r); out.push(id ? 'レリック「' + G.RELICS[id].name + '」を得た。' : '60ゴールドを得た。'); break; }
        case 'curse': run.deck.push(newInst(run, 'curse', 0)); out.push('「呪い」がデッキに加わった……。'); break;
        case 'upgrade': { const k = upgradeRandom(run, op[1], r); out.push(k ? 'カード' + k + '枚が強化された。' : '強化できるカードがなかった。'); break; }
        case 'removeBasic': {
          let k = 0;
          for (let i = 0; i < op[1]; i++) {
            const b = run.deck.filter(function (c) { return c.id === 'strike' || c.id === 'defend'; });
            if (!b.length || run.deck.length <= 5) break;
            run.deck.splice(run.deck.indexOf(G.pick(r, b)), 1); k++;
          }
          out.push(k ? '基本カードを' + k + '枚取り除いた。' : '取り除けるカードがなかった。');
          break;
        }
        case 'transform': {
          for (let i = 0; i < op[1]; i++) {
            const cand = run.deck.filter(function (c) { return G.CARDS[c.id].rar !== 'x'; });
            if (!cand.length) break;
            const old = G.pick(r, cand), id = rollCard(run, [50, 38, 12], [old.id]);
            out.push('「' + G.CARDS[old.id].name + '」が「' + G.CARDS[id].name + '」に変化した。');
            run.deck[run.deck.indexOf(old)] = newInst(run, id, 0);
          }
          break;
        }
        case 'chance': applyEventFx(run, G.rnd(r) * 100 < op[1] ? op[2] : op[3], out); break;
        case 'pick':
          if (pickable(run, op[1]).length) run.pick = { mode: op[1], ret: 'event', cancel: false };
          else out.push('対象になるカードがなかった。');
          break;
        default: throw new Error('unknown event fx: ' + op[0]);
      }
    });
  }
  function eventOptOk(run, opt) { return !opt.req || run.gold >= (opt.req.gold || 0); }
  G.eventDef = function (run) { return run.event ? G.EVENTS.filter(function (e) { return e.id === run.event.id; })[0] : null; };
  G.eventOptOk = eventOptOk;

  // ---------------- カード選択 (強化・除去・複製) ----------------
  function pickable(run, mode) {
    const out = [];
    run.deck.forEach(function (c, i) {
      if (mode === 'upgrade' ? ((c.up || 0) < G.UP_MAX && !!G.CARDS[c.id].up) : mode === 'remove' ? run.deck.length > 5 : G.CARDS[c.id].rar !== 'x') out.push(i);
    });
    return out;
  }
  G.pickable = function (run) { return run.pick ? pickable(run, run.pick.mode) : []; };

  function doPick(run, i) {
    const pk = run.pick, c = run.deck[i];
    if (pickable(run, pk.mode).indexOf(i) < 0) return false;
    let msg;
    if (pk.mode === 'upgrade') { c.up = (c.up || 0) + 1; delete c.mx; msg = '「' + G.cardName(c) + '」に強化した。'; }
    else if (pk.mode === 'remove') { run.deck.splice(i, 1); msg = '「' + G.CARDS[c.id].name + '」を取り除いた。'; }
    else { G.gainCard(run, newInst(run, c.id, c.up)); msg = '「' + G.CARDS[c.id].name + '」を複製した。'; }
    run.pick = null;
    if (pk.ret === 'explore') { run.phase = 'explore'; say(run, '', [msg]); }
    else if (pk.ret === 'shop') { run.gold -= pk.cost; run.removeCost += 25; run.shop.removed = true; run.phase = 'shop'; }
    else { run.event.result.push(msg); run.event.done = true; run.phase = 'event'; }
    return true;
  }

  // ---------------- 行動ディスパッチ ----------------
  function dispatch(run, a) {
    const v6 = G.rpgAct(run, a);
    if (v6 !== null) return v6;
    switch (run.phase) {
      case 'explore': {
        if (a.t === 'mv') {
          if (!(a.d >= 0 && a.d < 4)) return false;
          const r = G.worldMove(run, a.d);
          if (r.moved) { run.stats.steps++; G.tickTime(run); }
          if (r.exit) { run.phase = 'worldmap'; run.world.msg = null; return true; }
          if (r.enc) startBattle(run, r.enc);
          return true;
        }
        if (a.t === 'act') return G.worldAct(run, worldHandlers(run));
        return false;
      }
      case 'defeat':
        if (a.t === 'retry') { retry(run); return true; }
        return false;
      case 'combat': {
        let ok = false;
        if (a.t === 'play') ok = G.playCard(run.combat, a.i, a.target);
        else if (a.t === 'allout') ok = G.allOut(run.combat);
        else if (a.t === 'end') ok = G.endTurn(run.combat);
        if (ok) afterCombatStep(run);
        return ok;
      }
      case 'reward': {
        const rw = run.reward, step = rw.steps[rw.i];
        if (step.k === 'summary') {
          if (a.t !== 'skip' && a.t !== 'take') return false;
        } else if (a.t === 'take') {
          if (!(a.i >= 0 && a.i < step.opts.length)) return false;
          if (step.k === 'relic') { gainRelic(run, step.opts[a.i]); step.taken = step.opts[a.i]; }
          else { step.where = G.gainCard(run, step.opts[a.i]); step.taken = a.i; }
        } else if (a.t !== 'skip') return false;
        rw.i++;
        if (rw.i >= rw.steps.length) finish(run);
        return true;
      }
      case 'event': {
        const E = G.eventDef(run);
        if (a.t === 'choose' && !run.event.done) {
          const opt = E.opts[a.i];
          if (!opt || !eventOptOk(run, opt)) return false;
          run.event.choice = a.i;
          applyEventFx(run, opt.fx, run.event.result);
          if (run.pick) run.phase = 'pick';
          else { run.event.done = true; if (!run.event.result.length) run.event.result.push('何事もなく立ち去った。'); }
          return true;
        }
        if (a.t === 'leave' && run.event.done) { finish(run); return true; }
        return false;
      }
      case 'shop': {
        const sh = run.shop;
        if (a.t === 'leave') { finish(run); return true; }
        if (a.t === 'buy') {
          if (a.k === 'remove') {
            if (sh.removed || run.gold < run.removeCost || !pickable(run, 'remove').length) return false;
            run.pick = { mode: 'remove', ret: 'shop', cancel: true, cost: run.removeCost };
            run.phase = 'pick'; return true;
          }
          const it = (a.k === 'card' ? sh.cards : a.k === 'relic' ? sh.relics : [])[a.i];
          if (!it || it.sold || run.gold < it.price) return false;
          run.gold -= it.price; it.sold = true;
          if (a.k === 'card') it.where = G.gainCard(run, it.inst); else gainRelic(run, it.id);
          return true;
        }
        return false;
      }
      case 'pick':
        if (a.t === 'pick') return doPick(run, a.i);
        if (a.t === 'cancel' && run.pick.cancel) {
          if (run.pick.ret === 'explore') G.worldState(run).used[G.mapInfo(run.world.map).byPos[(run.world.x + G.DX[run.world.dir]) + ',' + (run.world.y + G.DY[run.world.dir])].key] = 0;
          run.phase = run.pick.ret; run.pick = null; return true;
        }
        return false;
      default: return false;
    }
  }

  /** 唯一の操作入口。成功で true (行動ログに記録される) */
  G.act = function (run, a) {
    const ok = dispatch(run, a);
    if (ok) run.log.push(a);
    return ok;
  };

  /** 現在の局面で実行可能な行動の一覧 (bot・進行不能検出用) */
  G.legal = function (run) {
    const out = [];
    switch (run.phase) {
      case 'explore':
        for (let d = 0; d < 4; d++) out.push({ t: 'mv', d: d });
        if (G.facing(run)) out.push({ t: 'act' });
        break;
      case 'defeat': out.push({ t: 'retry' }); break;
      case 'worldmap': G.worldDests(run).forEach(function (d) { if (d.open) out.push({ t: 'travel', to: d.id }); }); out.push({ t: 'back' }); break;
      case 'victory': out.push({ t: 'continue' }); break;
      case 'combat': {
        const c = run.combat;
        c.hand.forEach(function (inst, i) {
          if (!G.canPlay(c, i)) return;
          if (G.cardDef(inst).target) G.aliveEnemies(c).forEach(function (e) { out.push({ t: 'play', i: i, target: e.uid }); });
          else out.push({ t: 'play', i: i });
        });
        if (G.canAllOut(c)) out.push({ t: 'allout' });
        out.push({ t: 'end' });
        break;
      }
      case 'reward': (run.reward.steps[run.reward.i].opts || []).forEach(function (_, i) { out.push({ t: 'take', i: i }); }); out.push({ t: 'skip' }); break;
      case 'event':
        if (run.event.done) out.push({ t: 'leave' });
        else G.eventDef(run).opts.forEach(function (o, i) { if (eventOptOk(run, o)) out.push({ t: 'choose', i: i }); });
        break;
      case 'shop': {
        const sh = run.shop;
        sh.cards.forEach(function (it, i) { if (!it.sold && run.gold >= it.price) out.push({ t: 'buy', k: 'card', i: i }); });
        sh.relics.forEach(function (it, i) { if (!it.sold && run.gold >= it.price) out.push({ t: 'buy', k: 'relic', i: i }); });
        if (!sh.removed && run.gold >= run.removeCost && pickable(run, 'remove').length) out.push({ t: 'buy', k: 'remove' });
        out.push({ t: 'leave' });
        break;
      }
      case 'pick': pickable(run, run.pick.mode).forEach(function (i) { out.push({ t: 'pick', i: i }); }); if (run.pick.cancel) out.push({ t: 'cancel' }); break;
      default: break;
    }
    return out;
  };

  /** 行動ログから同じランを再現する (リプレイ検証用) */
  G.replay = function (seed, diff, element, log) {
    const run = G.newRun({ seed: seed, element: element });
    for (let i = 0; i < log.length; i++) {
      if (!G.act(run, log[i])) throw new Error('replay diverged at action ' + i);
    }
    return run;
  };
})(globalThis.G);
