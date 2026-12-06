/* ui-deck.js — v6 の「旅の手帳」: デッキ編集 (倉庫・コスト・プリセット・加護と陣) / 装備 / 成長 (属性レベル・スキル) /
   図鑑 (カード・魔物・レリック) / 称号 / セーブ。どれも探索中のメニューから開くモーダル。
   操作は UI.act を通し、終わったらモーダルを描き直す (liveModal)。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI;
  const ELS = ['fire', 'ice', 'storm', 'shadow'];
  const Deck = UI.Deck = {};

  /** 中身を作り直せるモーダル。build(act) は本文を返す。act(a) は UI.act して描き直す */
  function liveModal(title, build, wide) {
    let close = null;
    function act(a) {
      if (!a) { draw(); return true; }
      const ok = UI.act(a);
      const ph = UI.run && UI.run.phase;
      if (ph !== 'explore' && ph !== 'worldmap') { if (close) close(); return ok; }
      draw();
      return ok;
    }
    function draw() {
      const y = UI.$('.modal-body') ? UI.$('.modal-body').scrollTop : 0;
      if (close) close();
      close = UI.modal({ title: typeof title === 'function' ? title() : title, body: build(act), wide: wide !== false });
      const b = UI.$('.modal-body'); if (b) b.scrollTop = y;
    }
    draw();
    return function () { if (close) close(); };
  }
  Deck.liveModal = liveModal;

  function elChip(el, text) {
    return h('span', { class: 'rpg-chip', style: { '--c': 'var(--el-' + el + ')' } }, PXUI.icon('element', el, { size: 14 }), h('span', { text: text }));
  }
  function bar(v, max) {
    return h('span', { class: 'rpg-bar', role: 'img', 'aria-label': v + ' / ' + max },
      h('span', { class: 'rpg-bar-fill' + (v > max ? ' is-over' : ''), style: { width: Math.min(100, Math.round(100 * v / Math.max(1, max))) + '%' } }));
  }

  // ---------------- デッキ編集 ----------------
  function resoBlock(run) {
    const rs = G.resonance(run);
    return h('div', { class: 'rpg-reso win' },
      h('p', { class: 'rpg-reso-counts' }, rs.counts.map(function (c) { return elChip(c.el, G.ELEMENTS[c.el].name + ' ' + c.n + '枚'); })),
      h('p', null, h('b', { text: '加護：' }), rs.main ? rs.main.name + '（' + rs.main.desc + '）' : 'なし（同じ属性のカードを' + G.RESO_MAIN_N + '枚以上）'),
      h('p', null, h('b', { text: '陣：' }), rs.pair ? rs.pair.name + '（' + rs.pair.desc + '）' : 'なし（上位2属性がどちらも' + G.RESO_SUB_N + '枚以上）'),
      h('p', null, h('b', { text: '属性の力：' }), ELS.filter(function (el) { return G.hasFieldSkill(run, el); }).map(function (el) { return G.OBSTACLES[Object.keys(G.OBSTACLES).filter(function (k) { return G.OBSTACLES[k].el === el; })[0]].name + 'を開ける'; }).join('・') || 'なし',
        h('span', { class: 'field-note', text: '（その属性のカードが' + G.FIELD_SKILL_CARDS + '枚以上で、迷宮の仕掛けを開けられる）' })));
  }
  function deckBody(run, act) {
    const w = G.deckWeight(run), cap = G.deckCap(run), stash = run.stash || [];
    const row = function (inst, inDeck) {
      const canIn = w + G.cardWeight(inst.id) <= cap, canOut = run.deck.length > G.DECK_MIN;
      return h('div', { class: 'rpg-card-cell' },
        UI.Card.el(inst, { onClick: function () { Sfx.play('select'); UI.cardDialog({ title: G.cardName(inst), inst: inst, okLabel: inDeck ? '倉庫へ移す' : 'デッキに入れる', okDisabled: inDeck ? !canOut : !canIn,
          note: '重さ ' + G.cardWeight(inst.id) + (inDeck ? (canOut ? '' : '（デッキは' + G.DECK_MIN + '枚より減らせない）') : (canIn ? '' : '（コスト上限を超える）')),
          onOk: function () { act({ t: 'deck', op: inDeck ? 'out' : 'in', uid: inst.uid }); } }); } }),
        h('span', { class: 'rpg-weight num', text: '重さ' + G.cardWeight(inst.id) }));
    };
    const presets = h('div', { class: 'btn-row rpg-presets' }, [0, 1, 2].map(function (i) {
      const p = (run.presets || [])[i];
      return h('span', { class: 'rpg-preset' },
        h('span', { class: 'field-note', text: '型' + (i + 1) + (p ? '（' + p.uids.length + '枚）' : '（空）') }),
        UI.btn({ label: '記録', cls: 'btn--sm', act: 'preset-save-' + i, onClick: function () { act({ t: 'preset', op: 'save', i: i }); UI.toast('いまのデッキを型' + (i + 1) + 'に記録した'); } }),
        UI.btn({ label: '呼び出す', cls: 'btn--sm', act: 'preset-load-' + i, disabled: !p, onClick: function () { if (!act({ t: 'preset', op: 'load', i: i })) UI.toast('呼び出せない（カードが足りないかコスト超過）'); } }));
    }));
    return h('div', { class: 'rpg-deck' },
      h('p', { class: 'rpg-cost' }, h('b', { text: 'デッキのコスト ' }), h('span', { class: 'num', text: w + ' / ' + cap }), bar(w, cap),
        h('span', { class: 'field-note', text: '　上限はレベルで増える（Lv' + run.lv + '）。デッキは最低' + G.DECK_MIN + '枚。' })),
      resoBlock(run),
      UI.choiceTitle('デッキ（' + run.deck.length + '枚）　タップで倉庫へ'),
      h('div', { class: 'card-grid' }, UI.Card.sorted(run.deck).map(function (c) { return row(c, true); })),
      UI.choiceTitle('倉庫（' + stash.length + '枚）　タップでデッキへ'),
      stash.length ? h('div', { class: 'card-grid' }, UI.Card.sorted(stash).map(function (c) { return row(c, false); })) : h('p', { class: 'screen-lead', text: '倉庫は空。デッキのコストを超えて手に入れたカードはここに入る。' }),
      UI.choiceTitle('デッキの型（3つまで記録できる）'), presets);
  }
  Deck.openDeck = function () { liveModal(function () { return 'デッキ編集'; }, function (act) { return deckBody(UI.run, act); }); };

  // ---------------- 装備 ----------------
  function equipBody(run, act) {
    const slots = Object.keys(G.SLOTS);
    return h('div', null,
      h('p', { class: 'screen-lead', text: 'レリックは装備しているものだけが効く。武器1・防具1・装飾品2。' }),
      slots.map(function (sl) {
        const on = run.relics.filter(function (id) { return G.RELICS[id].slot === sl; });
        const off = (run.bag || []).filter(function (id) { return G.RELICS[id].slot === sl; });
        return h('div', { class: 'rpg-slot' },
          UI.choiceTitle(G.SLOTS[sl].name + '（' + on.length + ' / ' + G.SLOTS[sl].n + '）'),
          on.map(function (id) { return UI.relicPlate(id, { cls: 'is-choice', tag: '装備中', onClick: function () { act({ t: 'unequip', id: id }); } }); }),
          off.map(function (id) { return UI.relicPlate(id, { cls: 'is-choice is-off', tag: '装備する', onClick: function () { act({ t: 'equip', id: id }); } }); }),
          !on.length && !off.length ? h('p', { class: 'field-note', text: 'なし' }) : null);
      }));
  }
  Deck.openEquip = function () { liveModal('装備', function (act) { return equipBody(UI.run, act); }); };

  // ---------------- 成長 (状態) ----------------
  function growthBody(run) {
    const comp = run.comp && G.COMPANIONS[run.comp];
    return h('div', null,
      h('dl', { class: 'rpg-stats' },
        [['レベル', 'Lv' + run.lv + '（次まで ' + (G.expNeed(run.lv) - run.exp) + '）'], ['最大HP', run.maxHp], ['スキルポイント', (run.sp || 0) + '（町の師範で使う）'],
          ['日数', G.dayOf(run) + '日目・' + G.timeName(run) + (G.isNight(run) ? '（夜は敵が強いが、経験値とゴールド×' + G.TIME.NIGHT_REWARD + '）' : '')],
          ['章', run.chapter === 2 ? G.STORY.chapter2 : G.STORY.chapter1], ['仲間', comp ? comp.name + ' Lv' + G.compLv(run, run.comp) + '：' + comp.desc[G.compTier(G.compLv(run, run.comp))] : 'なし（町の酒場で雇える）']]
          .map(function (r) { return h('div', null, h('dt', { text: r[0] }), h('dd', { text: String(r[1]) })); })),
      UI.choiceTitle('属性レベル（その属性のカードを使うほど上がる。Lvごとにキーワードの数値+1）'),
      h('ul', { class: 'ex-list' }, ELS.map(function (el) {
        const lv = G.elLevel(run, el), nx = G.elNext(run, el);
        return h('li', { class: 'ex-list-row' }, elChip(el, G.ELEMENTS[el].name + ' Lv' + lv),
          h('span', { class: 'field-note', text: nx.need ? '　' + nx.n + ' / ' + nx.need + '回' : '　最大' }));
      })),
      UI.choiceTitle('覚えたスキル'),
      h('p', { text: G.SKILLS.filter(function (s) { return run.skills && run.skills[s.id]; }).map(function (s) { return s.name + '（' + s.desc + '）'; }).join('　') || 'まだない。' }),
      UI.choiceTitle('合体技（同じターンに違う属性を続けて使うと出る）'),
      h('ul', { class: 'ex-list' }, Object.keys(G.UNIONS).map(function (k) {
        const p = k.split('+'), u = G.UNIONS[k];
        return h('li', { class: 'ex-list-row' }, elChip(p[0], G.ELEMENTS[p[0]].name), '＋', elChip(p[1], G.ELEMENTS[p[1]].name), h('span', { text: '　' + u.name + '：' + u.text }));
      })));
  }
  Deck.openGrowth = function () { UI.modal({ title: 'ステータス', body: growthBody(UI.run), wide: true }); };

  // ---------------- 図鑑 ----------------
  function pct(a, b) { return b ? Math.floor(100 * a / b) + '%' : '-'; }
  Deck.openLibrary = function (tab) {
    const m = G.loadMeta(), pool = G.cardPool(), relics = Object.keys(G.RELICS), enemies = Object.keys(G.ENEMIES);
    const nC = pool.filter(function (id) { return m.cards[id]; }).length, nR = relics.filter(function (id) { return m.relics[id]; }).length, nE = enemies.filter(function (id) { return m.enemies[id]; }).length;
    let close = null;
    const go = function (t) { if (close) close(); Deck.openLibrary(t); };
    tab = tab || 'cards';
    const tabs = h('div', { class: 'btn-row rpg-tabs' },
      UI.btn({ label: 'カード ' + pct(nC, pool.length), cls: tab === 'cards' ? 'btn--primary' : '', onClick: function () { go('cards'); } }),
      UI.btn({ label: '魔物 ' + pct(nE, enemies.length), cls: tab === 'enemies' ? 'btn--primary' : '', onClick: function () { go('enemies'); } }),
      UI.btn({ label: 'レリック ' + pct(nR, relics.length), cls: tab === 'relics' ? 'btn--primary' : '', onClick: function () { go('relics'); } }),
      UI.btn({ label: '称号', cls: tab === 'ach' ? 'btn--primary' : '', onClick: function () { go('ach'); } }));
    let body;
    if (tab === 'cards') {
      body = h('div', { class: 'card-grid rpg-dex' }, UI.Card.sorted(pool.map(function (id) { return { id: id, up: 0, uid: id }; })).map(function (inst) {
        return m.cards[inst.id] ? UI.Card.el(inst) : h('div', { class: 'rpg-unknown', text: '？' });
      }));
    } else if (tab === 'enemies') {
      body = h('ul', { class: 'ex-list' }, enemies.map(function (id) {
        const d = G.ENEMIES[id], n = m.enemies[id] || 0, lc = G.learnCardOf(id);
        return h('li', { class: 'ex-list-row' }, n ? h('span', { class: 'ex-list-ico ex-list-ico--enemy' }, G.Icons.enemy(id)) : h('span', { class: 'rpg-unknown is-small', text: '？' }),
          h('div', null, h('b', { text: n ? d.name : '？？？' }),
            h('p', { text: n ? '倒した数 ' + n + '　弱点：' + (d.weak.map(function (e) { return G.ELEMENTS[e].name; }).join('・') || 'なし') + '　覚える技：' + (lc ? (n >= G.LEARN_KILLS ? '「' + G.CARDS[lc].name + '」' : '？（' + G.LEARN_KILLS + '回倒すと覚える）') : 'なし') : 'まだ出会っていない' })));
      }));
    } else if (tab === 'relics') {
      body = h('div', null, relics.map(function (id) { return m.relics[id] ? UI.relicPlate(id) : h('p', { class: 'rpg-unknown is-row', text: '？？？' }); }));
    } else {
      body = h('ul', { class: 'ex-list' }, G.ACHIEVEMENTS.map(function (a) {
        return h('li', { class: 'ex-list-row' + (m.ach[a.id] ? '' : ' is-locked') }, h('div', null, h('b', { text: (m.ach[a.id] ? '★ ' : '☆ ') + a.name }), h('p', { text: a.desc })));
      }));
    }
    close = UI.modal({ title: '図鑑', body: h('div', null, tabs, body), wide: true });
  };

  // ---------------- セーブ ----------------
  Deck.openSave = function () {
    const run = UI.run;
    let close = null;
    const body = h('div', null,
      h('p', { class: 'screen-lead', text: '冒険はいまのスロット（' + run.slot + '）に自動で記録されている。別のスロットにも残せる。' }),
      h('ul', { class: 'ex-list' }, G.listSaves().map(function (s) {
        const label = 'スロット' + s.slot + '：' + (s.run ? UI.Title.saveSummary(s.run) : '空き') + (s.slot === run.slot ? '（いま）' : '');
        return h('li', null, UI.btn({ label: label, cls: 'btn--block', act: 'save-' + s.slot, onClick: function () {
          const doIt = function () { if (G.saveRun(run, s.slot)) { Sfx.play('spring'); UI.toast('スロット' + s.slot + 'に記録した'); } else UI.toast('セーブできませんでした'); close(); };
          if (s.run && s.slot !== run.slot) UI.confirm({ title: '上書きの確認', text: 'スロット' + s.slot + 'を上書きします。', ok: '上書きする', onOk: doIt }); else doIt();
        } }));
      })));
    close = UI.modal({ title: 'セーブ', body: body });
  };
})(globalThis.G);
