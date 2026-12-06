/* rpg.js — 長編RPGの仕組み (v6)。run.js の行動ディスパッチから呼ばれる。
   デッキ編集・倉庫・プリセット / 装備枠 / スキル / 属性レベル・加護・陣 / 仲間 / 時間 / 町の施設 / ワールドマップ。
   ここでの操作もすべて G.act を通る (リプレイと同じ結果になるように乱数は run.rng を使う)。 */
(function (G) {
  'use strict';
  const ELS = ['fire', 'ice', 'storm', 'shadow'];
  const DECK_MIN = 8, CAP_BASE = 12, CAP_PER_LV = 2;
  const PRESETS = 3;
  G.DECK_MIN = DECK_MIN;

  function flags(run) { return run.flags || (run.flags = {}); }
  function say(run, who, lines) { run.world.msg = { who: who || '', lines: lines }; }
  G.say = say;

  // ---------------- 時間 ----------------
  G.dayOf = function (run) { return Math.floor((run.time || 0) / G.TIME.DAY) + 1; };
  G.isNight = function (run) { return ((run.time || 0) % G.TIME.DAY) >= G.TIME.NIGHT_FROM; };
  G.timeName = function (run) {
    const t = (run.time || 0) % G.TIME.DAY;
    return t < 60 ? '朝' : t < 120 ? '昼' : t < G.TIME.NIGHT_FROM ? '夕方' : '夜';
  };
  /** 1歩進んだ。夜に入った瞬間・HPが減ったときにひとこと */
  G.tickTime = function (run) {
    const was = G.isNight(run);
    run.time = (run.time || 0) + 1;
    if (!was && G.isNight(run) && !G.MAPS[run.world.map].town) G.chat(run, G.CHAT.night);
  };
  /** 歩きながら流れるひとこと (メッセージ窓をふさがない)。仲間がいれば仲間がしゃべる */
  G.chat = function (run, text, who) {
    const comp = run.comp && G.COMPANIONS[run.comp];
    run.world.chat = { who: who || (comp ? comp.name.replace(/^.*?(\S+)$/, '$1') : 'あなた'), text: text, n: ((run.world.chat && run.world.chat.n) || 0) + 1 };
  };

  // ---------------- 属性レベル・フィールドスキル ----------------
  G.elLevel = function (run, el) {
    const n = (run.elx && run.elx[el]) || 0;
    let lv = 0;
    G.EL_LV_STEPS.forEach(function (s) { if (n >= s) lv++; });
    return lv;
  };
  G.elNext = function (run, el) {
    const n = (run.elx && run.elx[el]) || 0;
    for (let i = 0; i < G.EL_LV_STEPS.length; i++) if (n < G.EL_LV_STEPS[i]) return { n: n, need: G.EL_LV_STEPS[i] };
    return { n: n, need: null };
  };
  function elCount(run, el) { return run.deck.filter(function (c) { return G.CARDS[c.id].el === el; }).length; }
  G.elCount = elCount;
  G.hasFieldSkill = function (run, el) { return run.element === el || elCount(run, el) >= G.FIELD_SKILL_CARDS; };

  // ---------------- 魔物の強さ (格下は触れるだけで倒せる) ----------------
  const POOL_LV = { easy: 1, hard: 3, elite: 5, boss: 7 };
  G.mobLevel = function (run, m) { return (G.MAPS[run.world.map].act || 0) * 4 + (POOL_LV[m.pool] || 2) + (G.MAPS[run.world.map].deep ? 10 : 0); };
  G.mobIsWeak = function (run, m) { return !!m && (m.pool === 'easy' || m.pool === 'hard' || !m.pool) && (run.lv || 1) >= G.mobLevel(run, m) + 4; };

  // ---------------- デッキのコスト ----------------
  G.cardWeight = function (id) { const d = G.CARDS[id]; return Math.max(1, d.cost < 0 ? 2 : d.cost) + (d.rar === 'r' ? 1 : 0); };
  G.deckWeight = function (run) { return run.deck.reduce(function (a, c) { return a + G.cardWeight(c.id); }, 0); };
  G.deckCap = function (run) { return CAP_BASE + CAP_PER_LV * (run.lv || 1) + (run.capBonus || 0); };
  /** 手に入れたカード: 重さに余裕があればデッキへ、なければ倉庫へ。行き先を返す */
  G.gainCard = function (run, inst) {
    run.stash = run.stash || [];
    if (G.deckWeight(run) + G.cardWeight(inst.id) <= G.deckCap(run)) { run.deck.push(inst); return 'deck'; }
    run.stash.push(inst); return 'stash';
  };
  function findOwned(run, uid) {
    let i = run.deck.findIndex(function (c) { return c.uid === uid; });
    if (i >= 0) return { list: run.deck, i: i, inDeck: true };
    i = (run.stash || []).findIndex(function (c) { return c.uid === uid; });
    return i >= 0 ? { list: run.stash, i: i, inDeck: false } : null;
  }
  G.findOwned = findOwned;
  function removeOwned(run, uid) { const f = findOwned(run, uid); if (f) f.list.splice(f.i, 1); return f; }

  // ---------------- 加護・陣・スキル・仲間 → 戦闘開始時のボーナス ----------------
  G.resonance = function (run) {
    const cnt = ELS.map(function (el) { return { el: el, n: elCount(run, el) }; }).sort(function (a, b) { return b.n - a.n || ELS.indexOf(a.el) - ELS.indexOf(b.el); });
    const out = { counts: cnt, main: null, pair: null };
    if (cnt[0].n >= G.RESO_MAIN_N) out.main = Object.assign({ el: cnt[0].el }, G.RESO_MAIN[cnt[0].el]);
    if (cnt[0].n >= G.RESO_SUB_N && cnt[1].n >= G.RESO_SUB_N) {
      const k = G.unionKey(cnt[0].el, cnt[1].el);
      out.pair = Object.assign({ key: k, a: cnt[0].el, b: cnt[1].el }, G.RESO_PAIR[k]);
    }
    return out;
  };
  function addEff(out, eff) { Object.keys(eff || {}).forEach(function (k) { out[k] = (out[k] || 0) + eff[k]; }); }
  G.skillEff = function (run) {
    const out = {};
    G.SKILLS.forEach(function (s) { if (run.skills && run.skills[s.id]) addEff(out, s.eff); });
    return out;
  };
  G.combatBonus = function (run) {
    const out = {}, rs = G.resonance(run), sk = G.skillEff(run);
    addEff(out, sk);
    if (rs.main) addEff(out, rs.main.eff);
    if (rs.pair) addEff(out, rs.pair.eff);
    const comp = run.comp && G.COMPANIONS[run.comp];
    if (comp) addEff(out, comp.bonus[G.compTier(G.compLv(run, run.comp))]);
    delete out.maxHp; delete out.winHeal;
    return out;
  };
  G.winHealBonus = function (run) {
    const comp = run.comp && G.COMPANIONS[run.comp];
    return (G.skillEff(run).winHeal || 0) + (comp && comp.winHeal ? comp.winHeal[G.compTier(G.compLv(run, run.comp))] : 0);
  };
  /** 仲間と一緒に勝った: 経験を積む。レベルが上がったら {id, lv} を返す */
  G.compWin = function (run) {
    if (!run.comp || !G.COMPANIONS[run.comp]) return null;
    run.compx = run.compx || {};
    const before = G.compLv(run, run.comp);
    run.compx[run.comp] = (run.compx[run.comp] || 0) + 1;
    const lv = G.compLv(run, run.comp);
    if (lv === before) return null;
    G.chat(run, G.COMPANIONS[run.comp].grow.replace(/^.*?「|」$/g, ''));
    return { id: run.comp, lv: lv };
  };
  G.elLevels = function (run) { const o = {}; ELS.forEach(function (el) { o[el] = G.elLevel(run, el); }); return o; };

  // ---------------- 装備 ----------------
  function slotUsed(run, slot) { return run.relics.filter(function (id) { return G.RELICS[id].slot === slot; }).length; }
  /** 新しく得たレリック: 枠が空いていれば装備、埋まっていれば袋へ */
  G.equipOrBag = function (run, id) {
    run.bag = run.bag || [];
    const slot = G.RELICS[id].slot || 'acc';
    if (slotUsed(run, slot) < G.SLOTS[slot].n) run.relics.push(id); else run.bag.push(id);
  };
  function equip(run, id) {
    const bi = (run.bag || []).indexOf(id);
    if (bi < 0) return false;
    const slot = G.RELICS[id].slot;
    run.bag.splice(bi, 1);
    if (slotUsed(run, slot) >= G.SLOTS[slot].n) {
      const out = run.relics.filter(function (x) { return G.RELICS[x].slot === slot; })[0];
      run.relics.splice(run.relics.indexOf(out), 1); run.bag.push(out);
    }
    run.relics.push(id);
    return true;
  }
  function unequip(run, id) {
    const i = run.relics.indexOf(id);
    if (i < 0) return false;
    run.relics.splice(i, 1); (run.bag = run.bag || []).push(id);
    return true;
  }

  // ---------------- 施設 ----------------
  const PRICE = { up: [40, 90], remove: 60, transform: 50, inn: 10 };
  G.SMITH_PRICE = PRICE;
  G.upPrice = function (inst) { return Math.round(PRICE.up[inst.up || 0] * (G.CARDS[inst.id].rar === 'r' ? 1.5 : 1)); };
  G.innPrice = function (run) { return PRICE.inn + 2 * (run.lv || 1); };
  G.unlocked = function (run, svc) { const u = G.UNLOCKS[svc]; return !u || !!flags(run)[u.flag]; };

  function rollCardOf(run, filter) {
    const pool = G.cardPool(filter);
    return pool.length ? G.pick(run.rng.reward, pool) : G.pick(run.rng.reward, G.cardPool());
  }
  function newInst(run, id, up) { return { id: id, up: up || 0, uid: run.uid++ }; }
  G.newInst = newInst;

  const SVC = {
    inn: function (run) {
      const p = G.innPrice(run);
      if (run.gold < p) return false;
      run.gold -= p; run.hp = run.maxHp;
      run.time = Math.ceil(((run.time || 0) + 1) / G.TIME.DAY) * G.TIME.DAY;   // 次の朝
      say(run, '宿屋のおかみ', ['ゆっくり休んでいきな。', 'HPが全快した。' + G.dayOf(run) + '日目の朝になった。']);
      return true;
    },
    smith: function (run, a) {
      const f = findOwned(run, a.uid);
      if (!f) return false;
      const inst = f.list[f.i], d = G.CARDS[inst.id];
      if (a.op === 'up') {
        if (!d.up || (inst.up || 0) >= G.UP_MAX) return false;
        const p = G.upPrice(inst); if (run.gold < p) return false;
        run.gold -= p; inst.up = (inst.up || 0) + 1; delete inst.mx;
        say(run, '鍛冶屋', ['「' + G.cardName(inst) + '」に仕上げたぜ。']);
        return true;
      }
      if (a.op === 'remove') {
        if (run.gold < PRICE.remove || (f.inDeck && run.deck.length <= DECK_MIN)) return false;
        run.gold -= PRICE.remove; f.list.splice(f.i, 1);
        say(run, '鍛冶屋', ['「' + d.name + '」を処分した。']);
        return true;
      }
      if (a.op === 'transform') {
        if (run.gold < PRICE.transform || d.rar === 'x' || d.comp) return false;
        run.gold -= PRICE.transform;
        const id = rollCardOf(run, function (x) { return x.rar === (d.rar === 's' ? 'c' : d.rar) && x.id !== d.id; });
        f.list[f.i] = newInst(run, id, inst.up);
        say(run, '鍛冶屋', ['「' + d.name + '」が「' + G.CARDS[id].name + '」に生まれ変わった！']);
        return true;
      }
      return false;
    },
    synth: function (run, a) {
      if (!G.unlocked(run, 'synth')) return false;
      const uids = a.uids || [];
      if (new Set(uids).size !== uids.length) return false;
      const fs = uids.map(function (u) { return findOwned(run, u); });
      if (fs.some(function (f) { return !f; })) return false;
      const insts = fs.map(function (f) { return f.list[f.i]; }), defs = insts.map(function (x) { return G.CARDS[x.id]; });
      if (a.op === 'merge') {
        // 同じカード2枚 → 片方が1段階強化され、もう片方は消える
        if (uids.length !== 2 || insts[0].id !== insts[1].id || !defs[0].up) return false;
        const up = Math.max(insts[0].up || 0, insts[1].up || 0);
        if (up >= G.UP_MAX) return false;
        removeOwned(run, uids[1]);
        insts[0].up = up + 1; delete insts[0].mx;
        say(run, '合成屋', ['2枚の力がひとつに……「' + G.cardName(insts[0]) + '」になった！']);
        return true;
      }
      if (a.op === 'fuse') {
        // 同じ属性のカード3枚 → その属性の1段上のレア度のカード1枚
        if (uids.length !== 3) return false;
        const el = defs[0].el;
        if (defs.some(function (d) { return d.el !== el || d.rar === 'x' || d.comp; })) return false;
        const deckN = run.deck.length - fs.filter(function (f) { return f.inDeck; }).length;
        if (deckN + 1 < DECK_MIN) return false;
        const best = defs.some(function (d) { return d.rar === 'r'; }) ? 'r' : defs.some(function (d) { return d.rar === 'u'; }) ? 'r' : 'u';
        uids.forEach(function (u) { removeOwned(run, u); });
        const id = rollCardOf(run, function (x) { return x.el === el && x.rar === best; });
        const where = G.gainCard(run, newInst(run, id, 0));
        say(run, '合成屋', ['3枚が溶け合い……「' + G.CARDS[id].name + '」が生まれた！', where === 'deck' ? 'デッキに入れた。' : '倉庫に入れた。']);
        return true;
      }
      return false;
    },
    tavern: function (run, a) {
      if (a.id === null) { run.comp = null; say(run, '酒場の主人', ['ひとり旅か。気をつけてな。']); return true; }
      const c = G.COMPANIONS[a.id];
      if (!c || (c.req && !flags(run)[c.req]) || run.comp === a.id) return false;
      run.comp = a.id;
      say(run, c.name, [c.lines[0]]);
      return true;
    },
    skills: function (run, a) {
      const s = G.SKILLS.filter(function (x) { return x.id === a.id; })[0];
      run.skills = run.skills || {};
      if (!s || run.skills[s.id] || (s.req && !run.skills[s.req]) || (run.sp || 0) < s.cost) return false;
      run.sp -= s.cost; run.skills[s.id] = 1;
      if (s.eff.maxHp) { run.maxHp += s.eff.maxHp; run.hp += s.eff.maxHp; }
      say(run, '師範', ['「' + s.name + '」を授けた。' + s.desc + '。']);
      return true;
    },
    arena: function (run) {
      if (!G.unlocked(run, 'arena') || run.arenaDay === G.dayOf(run)) return false;
      run.arenaDay = G.dayOf(run);
      run.arena = { round: 0 };
      G.startArena(run);
      return true;
    },
    elder: function (run, a) {
      const f = flags(run);
      if (a.route) {
        if (!f.clear || run.route || !G.ROUTES[a.route]) return false;
        run.route = a.route; run.chapter = 2;
        const R = G.ROUTES[a.route];
        run.elx = run.elx || {}; run.elx[R.el] = Math.max(run.elx[R.el] || 0, G.EL_LV_STEPS[0]);
        say(run, '長老', ['「' + R.name + '」か……よかろう。', R.name.replace(/^.*の/, '') + 'の元素が力を貸してくれる。（' + G.ELEMENTS[R.el].name + 'の属性レベルが上がった）', G.STORY.chapter2]);
        return true;
      }
      if (f.clear && !run.route) { say(run, '長老', G.STORY.elderClear); run.world.svc = 'route'; return true; }
      say(run, '長老', f.clear ? G.STORY.elderAfter : f.metElder ? G.STORY.elder1 : G.STORY.elder0);
      f.metElder = 1;
      return true;
    },
    scholar: function (run) {
      const f = flags(run), step = f.sage || 0;
      if (step === 0) { say(run, '学者セージ', G.SAGE[0].text); f.sage = 1; return true; }
      if (step === 1) {
        if (!run.world.flags['item:note']) { say(run, '学者セージ', ['地下1階の「ひびの入った壁」じゃ。壁を向いて調べてみるのじゃ。']); return true; }
        say(run, '学者セージ', G.SAGE[1].text); f.sage = 2; return true;
      }
      if (step === 2) {
        if (!f.b2elite) { say(run, '学者セージ', ['地下2階の強敵じゃ。頼んだぞ。']); return true; }
        f.sage = 3; f.tmap = 1; run.gold += 100;
        const pool = Object.keys(G.RELICS).filter(function (id) { return G.RELICS[id].pool === 'common' && run.relics.indexOf(id) < 0 && (run.bag || []).indexOf(id) < 0; });
        const id = pool.length ? G.pick(run.rng.reward, pool) : null;
        if (id) G.gainRelicPublic(run, id);
        say(run, '学者セージ', G.SAGE[2].text.concat(['「宝の地図」と100ゴールド' + (id ? '、「' + G.RELICS[id].name + '」' : '') + 'を受け取った。']));
        return true;
      }
      say(run, '学者セージ', ['おぬしのおかげで研究がはかどっておる。']);
      return true;
    }
  };

  // ---------------- ワールドマップ ----------------
  G.worldDests = function (run) {
    const w = run.world, f = flags(run), out = [{ id: 'town', name: '光の町　ルミナ', open: true, kind: 'town' }];
    out.push({ id: 'b1', name: '元素の深淵　地下1階', open: true, kind: 'dungeon' });
    ['b2', 'b3'].forEach(function (id) { out.push({ id: id, name: '元素の深淵　' + G.MAPS[id].name.split('　')[0], open: !!w.maps[id], kind: 'dungeon', shortcut: true }); });
    out.push({ id: 'd1', name: '深層　1階', open: !!f.clear, kind: 'deep', lock: '第1章クリアで開く' });
    ['d2', 'd3'].forEach(function (id) { out.push({ id: id, name: '深層　' + id.slice(1) + '階', open: !!f.clear && !!w.maps[id], kind: 'deep', shortcut: true }); });
    Object.keys(G.ROUTES).forEach(function (k) {
      const R = G.ROUTES[k];
      out.push({ id: 'route:' + k, name: R.name, open: false, kind: 'region', lock: run.route === k ? '第2章で行ける（準備中）' : run.route ? '別の道を選んだ' : '第1章クリア後に長老と話す', chosen: run.route === k });
    });
    return out;
  };
  function travel(run, to) {
    const d = G.worldDests(run).filter(function (x) { return x.id === to; })[0];
    if (!d || !d.open) return false;
    run.phase = 'explore';
    G.enterMap(run, to);
    if (to === 'town') run.world.msg = null;
    return true;
  }

  // ---------------- 行動 ----------------
  /** 探索中・ワールドマップでの v6 の操作。扱わない行動なら null */
  G.rpgAct = function (run, a) {
    const ph = run.phase;
    if (ph === 'worldmap') {
      if (a.t === 'travel') return travel(run, a.to);
      if (a.t === 'back') { run.phase = 'explore'; return true; }
    }
    if (ph === 'victory' && a.t === 'continue') {
      run.phase = 'explore';
      G.enterMap(run, 'town');
      run.hp = run.maxHp;
      say(run, '', ['町に戻ると、人々が歓声で迎えてくれた。', '長老が話したがっているようだ。']);
      return true;
    }
    if (ph !== 'explore' && ph !== 'worldmap') return null;
    switch (a.t) {
      case 'deck': {
        const f = findOwned(run, a.uid);
        if (!f) return false;
        if (a.op === 'in' && !f.inDeck) {
          if (G.deckWeight(run) + G.cardWeight(f.list[f.i].id) > G.deckCap(run)) return false;
          run.deck.push(f.list.splice(f.i, 1)[0]); return true;
        }
        if (a.op === 'out' && f.inDeck) {
          if (run.deck.length <= DECK_MIN) return false;
          (run.stash = run.stash || []).push(f.list.splice(f.i, 1)[0]); return true;
        }
        return false;
      }
      case 'preset': {
        run.presets = run.presets || [];
        if (!(a.i >= 0 && a.i < PRESETS)) return false;
        if (a.op === 'save') { run.presets[a.i] = { uids: run.deck.map(function (c) { return c.uid; }) }; return true; }
        if (a.op === 'load') {
          const p = run.presets[a.i]; if (!p) return false;
          const all = run.deck.concat(run.stash || []);
          const want = all.filter(function (c) { return p.uids.indexOf(c.uid) >= 0; });
          if (want.length < DECK_MIN) return false;
          let w = 0; const deck = [];
          want.forEach(function (c) { if (w + G.cardWeight(c.id) <= G.deckCap(run)) { deck.push(c); w += G.cardWeight(c.id); } });
          if (deck.length < DECK_MIN) return false;
          run.deck = deck; run.stash = all.filter(function (c) { return deck.indexOf(c) < 0; });
          return true;
        }
        return false;
      }
      case 'equip': return equip(run, a.id);
      case 'unequip': return unequip(run, a.id);
      case 'svc': {
        if (!G.MAPS[run.world.map].town && a.k !== 'skills') return false;
        const fn = SVC[a.k];
        return fn ? fn(run, a) : false;
      }
      default: return null;
    }
  };

  /** 町の人に話しかけた (world.js から)。施設は画面を開く (world.svc)。会話だけのものはその場で */
  G.talkSvc = function (run, d) {
    if (d.svc === 'elder' || d.svc === 'scholar') return SVC[d.svc](run, {});
    if (G.UNLOCKS[d.svc] && !G.unlocked(run, d.svc)) { say(run, d.name, [G.UNLOCKS[d.svc].text]); return true; }
    if (d.svc === 'shop') { G.enterTownShop(run); return true; }
    run.world.svc = d.svc;
    say(run, d.name, d.text);
    return true;
  };

  /** 敵ごとに覚えられる技 (同じ魔物を3回倒すと覚える) */
  G.LEARN_KILLS = 3;
  G.learnCardOf = function (enemyId) {
    const d = G.ENEMIES[enemyId];
    const el = (d.res && d.res[0]) || (d.weak && d.weak[0] ? ({ fire: 'ice', ice: 'fire', storm: 'shadow', shadow: 'storm' })[d.weak[0]] || 'n' : 'n');
    const pool = G.cardPool(function (x) { return x.el === el && x.rar === (d.boss ? 'r' : 'u'); }).sort();
    if (!pool.length) return null;
    let h = 0; for (let i = 0; i < enemyId.length; i++) h = (h * 31 + enemyId.charCodeAt(i)) >>> 0;
    return pool[h % pool.length];
  };

  G.rpgInit = function (run) {
    Object.assign(run, { stash: [], presets: [], bag: [], comp: null, compx: {}, skills: {}, sp: 1, elx: {}, time: 0, chapter: 1,
      flags: {}, route: null, arena: null, arenaDay: 0, kills: {}, found: {}, slot: run.slot || 1, noCard: 0 });
  };
})(globalThis.G);
