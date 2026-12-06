/* ui-town.js — 町の施設の画面 (宿屋・鍛冶屋・合成屋・酒場・ギルド・闘技場・書庫・師範・長老の道選び) と、ワールドマップ。
   施設の人に話しかけるとエンジンが world.svc を立て、探索画面がここを開く。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI;
  const Town = UI.Town = {};
  function live(title, build) { return UI.Deck.liveModal(title, build); }
  function gold(run) { return h('p', { class: 'shop-purse' }, PXUI.icon('ui', 'gold', { size: 16 }), h('span', { class: 'num', text: run.gold + ' G' })); }
  function owned(run) { return UI.Card.sorted(run.deck.concat(run.stash || [])); }
  function inDeck(run, inst) { return run.deck.indexOf(inst) >= 0; }

  // ---------------- 宿屋 ----------------
  function inn() {
    const run = UI.run, p = G.innPrice(run);
    UI.confirm({ title: '宿屋', text: '一晩 ' + p + ' ゴールド。HPが全快して、次の日の朝になる。（所持 ' + run.gold + ' G）', ok: run.gold >= p ? '泊まる' : 'お金が足りない',
      onOk: function () { if (!UI.act({ t: 'svc', k: 'inn' })) UI.toast('ゴールドが足りない'); else Sfx.play('spring'); } });
  }

  // ---------------- 鍛冶屋 ----------------
  function smithCard(run, inst, act) {
    const d = G.CARDS[inst.id], up = inst.up || 0, canUp = !!d.up && up < G.UP_MAX, p = canUp ? G.upPrice(inst) : 0;
    let close = null;
    const after = canUp ? { id: inst.id, up: up + 1, uid: inst.uid } : null;
    const btn = function (label, ok, a) { return UI.btn({ label: label, cls: 'btn--block' + (ok ? '' : ' is-disabled'), disabled: !ok, onClick: function () { close(); act(a); } }); };
    close = UI.modal({ title: '鍛冶屋：' + G.cardName(inst), body: h('div', { class: 'card-dialog' },
      h('div', { class: 'card-dialog-cards' }, UI.Card.el(inst), after ? PXUI.icon('ui', 'arrow', { size: 16, scale: 2, color: '#5fd68a' }) : null, after ? UI.Card.el(after) : null),
      h('div', { class: 'rpg-smith-opts' },
        btn(canUp ? '強化する（' + p + ' G）' : '強化はここまで', canUp && run.gold >= p, { t: 'svc', k: 'smith', op: 'up', uid: inst.uid }),
        btn('作り変える（' + G.SMITH_PRICE.transform + ' G）同じレア度の別のカードに', run.gold >= G.SMITH_PRICE.transform && d.rar !== 'x', { t: 'svc', k: 'smith', op: 'transform', uid: inst.uid }),
        btn('処分する（' + G.SMITH_PRICE.remove + ' G）', run.gold >= G.SMITH_PRICE.remove && !(inDeck(run, inst) && run.deck.length <= G.DECK_MIN), { t: 'svc', k: 'smith', op: 'remove', uid: inst.uid }))) });
  }
  function smith() {
    live('鍛冶屋', function (act) {
      const run = UI.run;
      return h('div', null, gold(run),
        h('p', { class: 'screen-lead', text: 'カードを選ぶ。強化は「+」「++」の2段階。レアは強化代が高い。（デッキも倉庫も選べる）' }),
        h('div', { class: 'card-grid' }, owned(run).map(function (inst) {
          return UI.Card.el(inst, { cls: inDeck(run, inst) ? '' : 'is-stash', onClick: function () { Sfx.play('select'); smithCard(run, inst, act); } });
        })));
    });
  }

  // ---------------- 合成屋 ----------------
  function synth() {
    let sel = [];
    live('合成屋', function (act) {
      const run = UI.run, list = owned(run);
      sel = sel.filter(function (u) { return G.findOwned(run, u); });
      const insts = sel.map(function (u) { const f = G.findOwned(run, u); return f.list[f.i]; });
      const canMerge = insts.length === 2 && insts[0].id === insts[1].id && !!G.CARDS[insts[0].id].up && Math.max(insts[0].up || 0, insts[1].up || 0) < G.UP_MAX;
      const els = insts.map(function (x) { return G.CARDS[x.id].el; });
      const canFuse = insts.length === 3 && els.every(function (e) { return e === els[0]; });
      const redraw = function () { act(null); };
      return h('div', null,
        h('p', { class: 'screen-lead', text: '【重ねる】同じカード2枚 → 1枚が1段階強化される。　【溶かす】同じ属性のカード3枚 → その属性の1つ上のレア度のカード1枚。' }),
        h('div', { class: 'btn-row' },
          UI.btn({ label: '重ねる（2枚）', cls: canMerge ? 'btn--primary' : '', disabled: !canMerge, onClick: function () { const s = sel; sel = []; act({ t: 'svc', k: 'synth', op: 'merge', uids: s }); } }),
          UI.btn({ label: '溶かす（3枚）', cls: canFuse ? 'btn--primary' : '', disabled: !canFuse, onClick: function () { const s = sel; sel = []; act({ t: 'svc', k: 'synth', op: 'fuse', uids: s }); } }),
          UI.btn({ label: '選び直す', cls: 'btn--ghost', onClick: function () { sel = []; redraw(); } })),
        h('p', { class: 'field-note', text: '選択中 ' + sel.length + ' 枚' + (insts.length ? '：' + insts.map(G.cardName).join('、') : '') }),
        h('div', { class: 'card-grid' }, list.map(function (inst) {
          const on = sel.indexOf(inst.uid) >= 0;
          return UI.Card.el(inst, { cls: (on ? 'is-selected ' : '') + (inDeck(run, inst) ? '' : 'is-stash'), onClick: function () {
            Sfx.play('click');
            if (on) sel.splice(sel.indexOf(inst.uid), 1); else if (sel.length < 3) sel.push(inst.uid);
            redraw();
          } });
        })));
    });
  }

  // ---------------- 酒場 ----------------
  function tavern() {
    live('酒場', function (act) {
      const run = UI.run;
      return h('div', null,
        h('p', { class: 'screen-lead', text: '仲間を1人連れていける。仲間のカードが戦闘の山札に混ざる（デッキのコストは使わない）。一緒に勝つたびに仲間も育つ：Lv2 カードが＋、Lv3 支援が強くなる、Lv4 新しい技、Lv5 カードが＋＋で支援が最大。' }),
        h('ul', { class: 'ex-list' }, Object.keys(G.COMPANIONS).map(function (id) {
          const c = G.COMPANIONS[id], locked = c.req && !(run.flags || {})[c.req], cur = run.comp === id;
          const lv = G.compLv(run, id), next = G.compNext(run, id), tier = G.compTier(lv);
          const lvText = 'Lv' + lv + (lv >= G.COMP_MAX ? '（最大）' : '　次のLvまで あと' + next + '勝');
          return h('li', { class: 'ex-list-row rpg-comp' + (locked ? ' is-locked' : '') },
            h('div', null,
              h('b', { text: c.name + (cur ? '（同行中）' : '') }),
              locked ? null : h('p', { class: 'rpg-comp-lv', text: lvText }),
              locked ? null : h('span', { class: 'rpg-bar', 'aria-hidden': 'true' }, h('span', { class: 'rpg-bar-fill', style: { width: (lv >= G.COMP_MAX ? 100 : Math.round(100 * (((run.compx || {})[id] || 0) - G.COMP_EXP[lv - 1]) / (G.COMP_EXP[lv] - G.COMP_EXP[lv - 1]))) + '%' } })),
              h('p', { text: locked ? '？？？（地下1階の主を倒すと酒場に来る）' : '支援：' + c.desc[tier] + (lv < G.COMP_MAX ? '　→ 次のLvで' + G.COMP_NEXT_TEXT[lv + 1] : '') }),
              locked ? null : h('div', { class: 'rpg-comp-cards' }, G.compCards(id, lv).map(function (cid) { return UI.Card.el({ id: cid, up: G.compUp(lv), uid: cid }); })),
              locked || lv >= 4 ? null : h('p', { class: 'rpg-weight', text: 'Lv4で覚える技：「' + G.CARDS[c.card4].name + '」' }),
              locked ? null : UI.btn({ label: cur ? '別れる' : '仲間にする', cls: cur ? 'btn--ghost' : 'btn--primary', onClick: function () { act({ t: 'svc', k: 'tavern', id: cur ? null : id }); } })));
        })));
    });
  }

  // ---------------- 師範 (スキル) ----------------
  function skills() {
    live(function () { return '師範　スキルポイント ' + (UI.run.sp || 0); }, function (act) {
      const run = UI.run, has = run.skills || {};
      return h('div', null,
        h('p', { class: 'screen-lead', text: 'レベルが上がるたびにスキルポイントが1増える。「〜の次」と書かれた技は、その技を覚えたあとで覚えられる。' }),
        h('ul', { class: 'ex-list rpg-skills' }, G.SKILLS.map(function (s) {
          const got = !!has[s.id], reqOk = !s.req || has[s.req], can = !got && reqOk && (run.sp || 0) >= s.cost;
          const req = s.req ? G.SKILLS.filter(function (x) { return x.id === s.req; })[0] : null;
          return h('li', { class: 'ex-list-row' + (got ? ' is-got' : reqOk ? '' : ' is-locked') },
            h('span', { class: 'ex-list-ico' }, s.el ? PXUI.icon('element', s.el, { size: 24 }) : PXUI.icon('ui', got ? 'check' : 'buf', { size: 20, color: got ? '#5fd68a' : '#f2c14e' })),
            h('div', null, h('b', { text: (got ? '★ ' : '') + s.name + '（' + s.cost + 'SP）' }), h('p', { text: s.desc + (req ? '　← 「' + req.name + '」の次' : '') })),
            got ? null : UI.btn({ label: '覚える', cls: can ? 'btn--primary' : '', disabled: !can, onClick: function () { act({ t: 'svc', k: 'skills', id: s.id }); } }));
        })));
    });
  }

  // ---------------- ギルド (依頼・学者・称号) ----------------
  function guild() {
    const run = UI.run, qs = (run.quests || []).slice().reverse(), m = G.loadMeta(), f = run.flags || {};
    const sage = ['未着手（町の学者セージに話しかける）', '地下1階の「ひびの入った壁」の奥にある古い手記を探す', '地下2階の強敵を倒して、セージに報告する', '達成済み'][f.sage || 0];
    UI.modal({ title: '冒険者ギルド', wide: true, body: h('div', null,
      UI.choiceTitle('学者セージの依頼'), h('p', { text: sage + (f.tmap ? '（宝の地図を持っている：地図に隠し部屋が記される）' : '') }),
      UI.choiceTitle('討伐依頼（階に入ると掲示される）'),
      qs.length ? h('ul', { class: 'ex-list' }, qs.map(function (q) {
        return h('li', { class: 'ex-list-row' }, h('div', null, h('b', { text: (q.done ? '【達成】' : '') + G.questText(q) }),
          h('p', { text: G.MAPS[q.map].name.split('　')[0] + '　' + Math.min(q.prog, q.n) + ' / ' + q.n + '　報酬：' + G.questRewardText(q) })));
      })) : h('p', { text: 'まだ依頼はない。' }),
      UI.choiceTitle('称号 ' + Object.keys(m.ach).length + ' / ' + G.ACHIEVEMENTS.length),
      h('p', { text: G.ACHIEVEMENTS.filter(function (a) { return m.ach[a.id]; }).map(function (a) { return '★' + a.name; }).join('　') || 'まだない。' })) });
  }

  // ---------------- 闘技場 ----------------
  function arena() {
    const run = UI.run, done = run.arenaDay === G.dayOf(run);
    UI.confirm({ title: '闘技場', text: done ? '今日はもう戦った。また明日来い。（宿屋で寝ると次の日になる）'
      : '強敵と3連戦。負けてもお金は減らない（HP1で終わる）。全勝するとレリックとレアカード。今のHP ' + run.hp + '/' + run.maxHp + 'で挑む？',
      ok: done ? '戻る' : '挑む', onOk: function () { if (!done) UI.act({ t: 'svc', k: 'arena' }); } });
  }

  // ---------------- 長老 (道を選ぶ) ----------------
  function route() {
    let close = null;
    close = UI.modal({ title: '長老', body: h('div', null,
      h('ul', { class: 'event-lines' }, G.STORY.elderClear.map(function (l) { return h('li', { text: l }); })),
      h('ul', { class: 'event-opts' }, Object.keys(G.ROUTES).map(function (k) {
        const R = G.ROUTES[k];
        return h('li', null, h('button', { type: 'button', class: 'event-opt cmd', onclick: function () { close(); UI.act({ t: 'svc', k: 'elder', route: k }); } },
          h('span', { class: 'event-opt-label', text: R.name }), h('span', { class: 'event-opt-fx', text: R.desc + '　選ぶと' + G.ELEMENTS[R.el].name + 'の属性レベルが上がる' })));
      })),
      h('p', { class: 'field-note', text: 'あとで選んでもいい（もう一度長老に話しかける）。選んだ道で第2章の行き先が決まる。' })) });
  }

  const OPEN = { inn: inn, smith: smith, synth: synth, tavern: tavern, skills: skills, guild: guild, arena: arena, library: function () { UI.Deck.openLibrary(); }, route: route };
  Town.open = function (k) { if (OPEN[k]) OPEN[k](); };

  // ---------------- ワールドマップ ----------------
  const POS = { town: [50, 78], b1: [50, 30], b2: [38, 20], b3: [62, 14], d1: [22, 40], d2: [16, 26], d3: [26, 12], 'route:volcano': [82, 44], 'route:glacier': [80, 70] };
  UI.screens.worldmap = function (main, run) {
    if (G.Bgm) G.Bgm.play('title');
    const dests = G.worldDests(run);
    const map = h('div', { class: 'wm-map win', role: 'group', 'aria-label': 'ワールドマップ' },
      h('span', { class: 'wm-mountain', 'aria-hidden': 'true' }), h('span', { class: 'wm-river', 'aria-hidden': 'true' }),
      dests.map(function (d) {
        const p = POS[d.id] || [50, 50];
        return h('button', { type: 'button', class: 'wm-node wm-' + d.kind + (d.open ? '' : ' is-locked') + (d.chosen ? ' is-chosen' : ''), 'data-dest': d.id, disabled: !d.open,
          style: { left: p[0] + '%', top: p[1] + '%' }, 'aria-label': d.name + (d.open ? '' : '（' + (d.lock || 'まだ行けない') + '）'),
          onclick: function () { Sfx.play('stairs'); UI.act({ t: 'travel', to: d.id }); } },
          h('span', { class: 'wm-dot', 'aria-hidden': 'true' }), h('span', { class: 'wm-name', text: d.name.replace(/^元素の深淵　/, '') }));
      }));
    main.appendChild(h('section', { class: 'screen worldmap' },
      UI.screenHead('WORLD MAP', 'どこへ行く？', G.dayOf(run) + '日目・' + G.timeName(run) + '　一度行った階には直接行ける'),
      map,
      h('ul', { class: 'wm-list' }, dests.map(function (d) {
        return h('li', null, UI.btn({ label: d.name + (d.open ? '' : '（' + (d.lock || 'まだ行けない') + '）'), cls: 'btn--block' + (d.open ? '' : ' is-disabled'), disabled: !d.open, act: 'go-' + d.id,
          onClick: function () { UI.act({ t: 'travel', to: d.id }); } }));
      })),
      h('div', { class: 'btn-row screen-foot' }, UI.btn({ label: '戻る', cls: 'btn--ghost', act: 'back', onClick: function () { UI.act({ t: 'back' }); } }))));
  };
})(globalThis.G);
