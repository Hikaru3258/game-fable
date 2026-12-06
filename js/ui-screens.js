/* ui-screens.js — 報酬 (戦闘後・宝箱)・店 (行商人)・祭壇・カード選択 (鍛冶台・除去・複製) の各画面。
   どれも探索に戻る (戻り先はエンジンが決める)。BGM は階の曲。
   カードを選ぶ操作は「タップで拡大ダイアログ → 決定」の 2 段階 (誤タップ防止と、小さい画面での可読性のため)。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, Icons = G.Icons, PXUI = G.PXUI;
  const DIALOG_CARD_W = 'min(200px, 58vw)', DIALOG_PAIR_W = 'min(170px, 36vw)';
  const PICK_TEXT = {
    upgrade: { title: '鍛冶台で強化する', lead: '選んだカード 1 枚を強化する。', ok: '強化する', kicker: 'FORGE' },
    remove: { title: '取り除くカードを選ぶ', lead: '選んだカード 1 枚をデッキから取り除く。', ok: '取り除く', kicker: 'PURGE' },
    dupe: { title: '複製するカードを選ぶ', lead: '選んだカード 1 枚の写しをデッキに加える。', ok: '複製する', kicker: 'COPY' }
  };

  function head(kicker, title, lead) {
    return h('header', { class: 'screen-head' },
      h('p', { class: 'screen-kicker' }, PXUI.word(kicker, Object.assign({ scale: 2 }, PXUI.TONE.gold))),
      h('h1', { class: 'screen-title' }, PXUI.label(title, { size: 16, scale: 2 })),
      lead ? h('p', { class: 'screen-lead', text: lead }) : null);
  }
  function choiceTitle(text) { return h('h2', { class: 'choice-title' }, PXUI.label(text, { size: 16, color: '#f2c14e' })); }
  /** 階の曲に戻す (戦闘の曲のままにしない) */
  function floorBgm(run) { if (G.Bgm) G.Bgm.play(G.MAPS[run.world.map] && G.MAPS[run.world.map].town ? 'b1' : 'b' + (run.act + 1)); }

  function bigCard(inst, width) {
    const el = UI.Card.el(inst);
    el.style.setProperty('--cw', width);
    return el;
  }

  /** カードの拡大確認ダイアログ。o: {title, inst, after?, okLabel, okDisabled?, note?, onOk} */
  function cardDialog(o) {
    let close = null;
    const kws = UI.Card.keywords(o.after || o.inst);
    close = UI.modal({
      title: o.title,
      body: h('div', { class: 'card-dialog' },
        h('div', { class: 'card-dialog-cards' },
          bigCard(o.inst, o.after ? DIALOG_PAIR_W : DIALOG_CARD_W),
          o.after ? h('span', { class: 'card-dialog-arrow', role: 'img', 'aria-label': '強化後' }, PXUI.icon('ui', 'arrow', { size: 16, scale: 2, color: '#5fd68a' })) : null,
          o.after ? bigCard(o.after, DIALOG_PAIR_W) : null),
        o.note ? h('p', { class: 'card-dialog-note', text: o.note }) : null,
        kws.length ? h('dl', { class: 'gloss card-dialog-kw' }, kws.map(function (k) { return [h('dt', { text: k[0] }), h('dd', { text: k[1] })]; })) : null),
      foot: h('div', { class: 'btn-row' },
        UI.btn({ label: '戻る', cls: 'btn--ghost', sfx: 'back', onClick: function () { close(); } }),
        UI.btn({ label: o.okLabel, cls: 'btn--primary', act: 'dialog-ok', disabled: !!o.okDisabled, sfx: false, onClick: function () { close(); o.onOk(); } }))
    });
  }

  function relicPlate(id, o) {
    const r = G.RELICS[id];
    o = o || {};
    return h(o.onClick ? 'button' : 'div', Object.assign({ class: 'relic-plate ' + (o.cls || ''), 'data-relic-opt': o.index },
      o.onClick ? { type: 'button', disabled: !!o.disabled, onclick: o.onClick, 'aria-label': r.name + '：' + r.desc + (o.price != null ? '　価格' + o.price + 'ゴールド' : '') } : {}),
      h('span', { class: 'relic-plate-ico' }, PXUI.icon('relic', id, { size: 24, color: '#f2c14e' })),
      h('span', { class: 'relic-plate-text' },
        h('span', { class: 'relic-plate-name', text: r.name }),
        h('span', { class: 'relic-plate-desc', text: r.desc })),
      o.tag ? h('span', { class: 'relic-plate-tag num' + (o.short ? ' is-short' : ''), text: o.tag }) : null);
  }

  UI.cardDialog = cardDialog;
  UI.relicPlate = relicPlate;
  UI.screenHead = head;
  UI.choiceTitle = choiceTitle;
  function whereNote(run, inst) {
    return G.deckWeight(run) + G.cardWeight(inst.id) <= G.deckCap(run) ? 'デッキに入る（コスト ' + G.deckWeight(run) + '+' + G.cardWeight(inst.id) + ' / ' + G.deckCap(run) + '）'
      : 'デッキのコスト上限を超えるので倉庫に入る（デッキ編集で入れ替えられる）';
  }
  UI.whereNote = whereNote;

  // ---------------- 報酬 ----------------
  const fanfared = new WeakSet();
  UI.screens.reward = function (main, run) {
    const rw = run.reward, step = rw.steps[rw.i], chest = !!rw.chest;
    if (rw.lv && rw.lv.ups.length && !fanfared.has(rw)) { fanfared.add(rw); setTimeout(function () { Sfx.play('oneMore'); }, 250); }
    floorBgm(run);
    const loot = chest ? null : h('ul', { class: 'loot win' },
      h('li', { class: 'loot-gold' }, PXUI.icon('ui', 'gold', { size: 16 }), h('span', { class: 'num', text: '+' + rw.gold }), ' ゴールド'),
      rw.lv ? h('li', { class: 'loot-exp' }, h('span', { class: 'num', text: '+' + rw.lv.exp }), ' 経験値　', h('span', { class: 'num', text: 'Lv' + run.lv }), '（次まで ' + (G.expNeed(run.lv) - run.exp) + '）') : null,
      rw.lv && rw.lv.ups.length ? h('li', { class: 'loot-lvup' }, PXUI.label('レベルアップ！', { size: 16, color: '#ffd84a' }),
        h('span', { text: '　Lv' + rw.lv.ups[rw.lv.ups.length - 1].lv + '　最大HP+' + rw.lv.ups.reduce(function (a, u) { return a + u.hp; }, 0) + (rw.lv.ups.some(function (u) { return u.str; }) ? '　力+1' : '') })) : null,
      (rw.mastered || []).length ? h('li', { class: 'loot-lvup' }, PXUI.label('覚醒！', { size: 16, color: '#6cd4ff' }),
        h('span', { text: '　使い込んだカードが「' + rw.mastered.join('」「') + '」になった' })) : null,
      (rw.learned || []).map(function (l) { return h('li', { class: 'loot-lvup' }, PXUI.label('技を覚えた！', { size: 16, color: '#c8a0ff' }), h('span', { text: '　' + G.ENEMIES[l.enemy].name + 'の技「' + G.CARDS[l.card].name + '」（' + (l.where === 'deck' ? 'デッキへ' : '倉庫へ') + '）' })); }),
      rw.night ? h('li', { class: 'loot-exp' }, h('span', { text: '夜の戦い：経験値とゴールド ×' + G.TIME.NIGHT_REWARD })) : null,
      rw.arena ? h('li', { class: 'loot-exp' }, h('span', { text: '闘技場 ' + rw.arena + ' / 3 戦目 突破' })) : null,
      (rw.quests || []).map(function (q) { return h('li', { class: 'loot-lvup' }, PXUI.label('依頼達成！', { size: 16, color: '#ffd84a' }), h('span', { text: '　' + G.questText(q) + ' → ' + (q.got ? 'レリック「' + G.RELICS[q.got].name + '」' : G.questRewardText(q)) })); }),
      rw.comp ? h('li', { class: 'loot-lvup' }, PXUI.label(G.COMPANIONS[rw.comp.id].name + ' Lv' + rw.comp.lv + '！', { size: 16, color: '#5fd68a' }), h('span', { text: '　' + G.COMP_GROW_TEXT[rw.comp.lv] })) : null,
      rw.hatched ? h('li', { class: 'loot-lvup' }, PXUI.label('卵が孵った！', { size: 16, color: '#5fd68a' }), h('span', { text: '　レリック「' + G.RELICS[rw.hatched].name + '」を得た' })) : null,
      run.winHeal > 0 ? h('li', { class: 'loot-heal' }, PXUI.icon('ui', 'hp', { size: 16 }), h('span', { text: '勝利の息吹 ' }), h('span', { class: 'num', text: 'HP +' + run.winHeal })) : null,
      rw.relic ? h('li', null, relicPlate(rw.relic, { tag: '入手済み' })) : null,
      rw.steps.filter(function (s) { return s.k === 'relic' && s.taken; }).map(function (s) { return h('li', null, relicPlate(s.taken, { tag: '入手済み' })); }),
      rw.steps.filter(function (s) { return s.k === 'card' && s.taken != null; }).map(function (s) { return h('li', { class: 'loot-exp' }, h('span', { text: '「' + G.cardName(s.opts[s.taken]) + '」を' + (s.where === 'deck' ? 'デッキに入れた' : '倉庫に入れた') })); }));
    let choice;
    if (step.k === 'summary') {
      choice = rw.steps.length === 1 && !chest ? h('p', { class: 'screen-lead', text: '今回はカードは見つからなかった。（カードは強敵・ボス・宝箱と、ときどき普通の戦闘で手に入る）' }) : null;
    } else if (step.k === 'relic') {
      choice = h('div', { class: 'choice' },
        choiceTitle('レリックをひとつ選ぶ'),
        h('div', { class: 'relic-choices' }, step.opts.map(function (id, i) {
          return relicPlate(id, { index: i, cls: 'is-choice', onClick: function () { Sfx.play('relic'); UI.act({ t: 'take', i: i }); } });
        })));
    } else {
      choice = h('div', { class: 'choice' },
        choiceTitle('カードを 1 枚選ぶ'),
        h('div', { class: 'card-row' }, step.opts.map(function (inst, i) {
          return UI.Card.el(inst, { attrs: { 'data-opt': i }, onClick: function () {
            Sfx.play('select');
            cardDialog({ title: 'このカードを得る？', inst: inst, okLabel: '手に入れる', note: whereNote(run, inst), onOk: function () { UI.act({ t: 'take', i: i }); } });
          } });
        })));
    }
    main.appendChild(h('section', { class: 'screen reward' + (chest ? ' is-chest' : '') },
      chest ? head('TREASURE', '宝箱を開けた！', '中には 3 枚のカードが入っていた。1 枚だけ持っていける。')
        : head('VICTORY', '戦利品', null),
      loot, loot ? h('hr', { class: 'rule' }) : null, choice,
      h('div', { class: 'btn-row screen-foot' },
        UI.btn({ label: step.k === 'summary' ? 'つぎへ' : step.k === 'relic' ? '受け取らずに進む' : 'カードを取らずに進む', cls: step.k === 'summary' ? 'btn--primary btn--lg' : 'btn--ghost', act: 'skip', sfx: false, onClick: function () { UI.act({ t: 'skip' }); } }))));
  };

  // ---------------- 店 ----------------
  UI.screens.shop = function (main, run) {
    const sh = run.shop, legal = G.legal(run);
    floorBgm(run);
    const canRemove = legal.some(function (a) { return a.t === 'buy' && a.k === 'remove'; });
    const cards = h('div', { class: 'card-row shop-cards' }, sh.cards.map(function (it, i) {
      if (it.sold) return h('div', { class: 'shop-sold', 'aria-label': '売り切れ' }, PXUI.word('SOLD', Object.assign({ scale: 3 }, PXUI.TONE.res)));
      const short = run.gold < it.price;
      return UI.Card.el(it.inst, { price: it.price, short: short, cls: short ? 'is-disabled' : '', attrs: { 'data-shop-card': i }, onClick: function () {
        Sfx.play('select');
        cardDialog({ title: 'カードを買う', inst: it.inst, okLabel: it.price + ' G で買う', okDisabled: short, note: short ? 'ゴールドが足りない（所持 ' + run.gold + ' G）' : whereNote(run, it.inst),
          onOk: function () { UI.act({ t: 'buy', k: 'card', i: i }); } });
      } });
    }));
    const relics = h('div', { class: 'relic-choices' }, sh.relics.map(function (it, i) {
      const short = run.gold < it.price;
      return relicPlate(it.id, { index: i, cls: 'is-choice' + (it.sold ? ' is-sold' : ''), disabled: it.sold || short, short: short, tag: it.sold ? '売約済' : it.price + ' G',
        price: it.price, onClick: function () { UI.act({ t: 'buy', k: 'relic', i: i }); } });
    }));
    const removeNote = sh.removed ? 'この店ではもう利用した' : run.gold < run.removeCost ? 'ゴールドが足りない' : canRemove ? 'デッキからカードを 1 枚取り除く' : '取り除けるカードがない';
    main.appendChild(h('section', { class: 'screen shop' },
      h('div', { class: 'shop-head' },
        h('div', { class: 'shop-keeper', 'aria-hidden': 'true' }, PXUI.hero('n', { scale: 3 })),
        h('div', { class: 'shop-talk win' },
          head('SHOP', (String(sh.key).indexOf('town') === 0 ? (String(sh.key).slice(-1) === 'n' ? '夜市' : '道具屋') : '行商人') + (sh.style ? '・' + G.SHOP_STYLES[sh.style].name : ''), sh.style ? G.SHOP_STYLES[sh.style].lead + (sh.focus ? '（' + G.ELEMENTS[sh.focus].name + '属性）' : '') : null),
          h('p', { class: 'shop-line', text: '「いらっしゃい。深淵じゃ金より命が大事さ。いい物を選びな」' }),
          h('p', { class: 'shop-purse' }, PXUI.icon('ui', 'gold', { size: 16 }), h('span', { class: 'num', text: run.gold + ' G' }), h('span', { class: 'field-note', text: '　買えないものは暗く表示される' })))),
      choiceTitle('カード'), cards,
      choiceTitle('レリック'),
      sh.relics.length ? relics : h('p', { class: 'screen-lead', text: '在庫なし' }),
      choiceTitle('サービス'),
      h('button', { type: 'button', class: 'relic-plate is-choice', 'data-act': 'shop-remove', disabled: !canRemove,
        onclick: function () { UI.act({ t: 'buy', k: 'remove' }); } },
        h('span', { class: 'relic-plate-ico' }, PXUI.icon('ui', 'trash', { size: 24, color: '#e8e4d8' })),
        h('span', { class: 'relic-plate-text' }, h('span', { class: 'relic-plate-name', text: 'カード除去' }), h('span', { class: 'relic-plate-desc', text: removeNote })),
        h('span', { class: 'relic-plate-tag num' + (run.gold < run.removeCost ? ' is-short' : ''), text: run.removeCost + ' G' })),
      h('div', { class: 'btn-row screen-foot' }, UI.btn({ label: '店を出る', cls: 'btn--primary btn--lg', act: 'leave', sfx: false, onClick: function () { UI.act({ t: 'leave' }); } }))));
  };

  // ---------------- イベント ----------------
  function reqText(opt) { return opt.req && opt.req.gold ? '（' + opt.req.gold + ' G 必要）' : ''; }

  UI.screens.event = function (main, run) {
    const E = G.eventDef(run), ev = run.event;
    floorBgm(run);
    let body;
    if (ev.done) {
      body = h('div', { class: 'event-result' },
        E.opts[ev.choice] ? h('p', { class: 'event-chosen', text: '選んだ行動：' + E.opts[ev.choice].label }) : null,
        h('ul', { class: 'event-lines' }, ev.result.map(function (line) { return h('li', { text: line }); })),
        h('div', { class: 'btn-row screen-foot' }, UI.btn({ label: '祭壇を離れる', cls: 'btn--primary btn--lg', act: 'leave', sfx: false, onClick: function () { UI.act({ t: 'leave' }); } })));
    } else {
      body = h('ul', { class: 'event-opts' }, E.opts.map(function (opt, i) {
        const ok = G.eventOptOk(run, opt);
        return h('li', null, h('button', { type: 'button', class: 'event-opt cmd', 'data-opt': i, disabled: !ok,
          'aria-label': opt.label + '：' + G.eventOptText(opt) + (ok ? '' : '　条件を満たしていない' + reqText(opt)),
          onclick: function () { UI.act({ t: 'choose', i: i }); } },
          h('span', { class: 'event-opt-label', text: opt.label }),
          h('span', { class: 'event-opt-fx', text: G.eventOptText(opt) + (ok ? '' : ' ' + reqText(opt) + ' — 条件未達') })));
      }));
    }
    main.appendChild(h('section', { class: 'screen event' },
      h('div', { class: 'event-tableau win', 'aria-hidden': 'true', style: { '--ec': Icons.accent('event', E.id) || 'var(--gold)' } },
        h('span', { class: 'event-altar' }), h('span', { class: 'event-art' }, PXUI.icon('event', E.id, { size: 32, scale: 3, color: Icons.accent('event', E.id) || '#f2c14e' }))),
      h('div', { class: 'event-body win' },
        head('ALTAR', E.name, null),
        h('p', { class: 'event-text', text: E.text }),
        body)));
  };

  // ---------------- カード選択 (強化・除去・複製) ----------------
  UI.screens.pick = function (main, run) {
    const pk = run.pick, T = PICK_TEXT[pk.mode], ok = G.pickable(run);
    const order = UI.Card.sorted(run.deck);
    floorBgm(run);
    const grid = h('div', { class: 'card-grid' }, order.map(function (inst) {
      const i = run.deck.indexOf(inst), can = ok.indexOf(i) >= 0;
      if (!can) return UI.Card.el(inst, { disabled: true });
      return UI.Card.el(inst, { attrs: { 'data-pick': i }, onClick: function () {
        Sfx.play('select');
        cardDialog({ title: T.title, inst: inst, after: pk.mode === 'upgrade' ? { id: inst.id, up: (inst.up || 0) + 1, uid: inst.uid } : null,
          okLabel: T.ok + (pk.cost ? '（' + pk.cost + ' G）' : ''), onOk: function () { UI.act({ t: 'pick', i: i }); } });
      } });
    }));
    main.appendChild(h('section', { class: 'screen pick' },
      head(T.kicker, T.title, T.lead + '（選べるカード ' + ok.length + ' 枚' + (ok.length < run.deck.length ? '・暗いカードは選べない' : '') + '）'),
      pk.cancel ? h('div', { class: 'btn-row pick-cancel' }, UI.btn({ label: 'やめて戻る', cls: 'btn--ghost', act: 'cancel', sfx: false, onClick: function () { UI.act({ t: 'cancel' }); } })) : null,
      grid));
  };
})(globalThis.G);
