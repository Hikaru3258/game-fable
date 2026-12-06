/* ui-title.js — タイトル画面と「新しい冒険」の準備 (主人公の属性 = 職業・難易度・シード)。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI;
  const SEED_MAX = 24;
  const EL_ORDER = ['fire', 'ice', 'storm', 'shadow'];
  // 属性ごとの職業名と紹介文 (雰囲気づけの文章。数値・カード・レリックは G から引く)
  const EL_INTRO = {
    fire: { cls: '焔の剣士', tag: '焼き尽くす者', text: '【燃焼】で焼き続け、【余波】で倒した敵の余りダメージを次へつなぐ。' },
    ice: { cls: '氷の守り手', tag: '凍てつく盾', text: '【氷壁】のブロックは次のターンまで残る。【凍結】で敵の動きを止める。' },
    storm: { cls: '雷の疾風', tag: '奔る稲妻', text: '【連鎖】の雷が毎ターン敵全体を撃つ。【残響】のカードは次のターンにもう一度鳴る。' },
    shadow: { cls: '影の刺客', tag: '闇に潜む刃', text: '【毒】でじわじわ削り、【吸収】で与えたダメージを命に変える。' }
  };
  const LOGO_TONE = { color: '#f2efe6', hi: '#ffffff', lo: '#8d93b8' };
  const Title = UI.Title = { mode: 'menu', pick: { element: 'fire', diff: 'normal', seed: '' } };

  function records() {
    const r = G.loadRecords(), wins = r.wins || {};
    const m = G.loadMeta(), nAch = Object.keys(m.ach).length;
    return h('dl', { class: 'title-records', 'aria-label': '戦績' },
      h('div', null, h('dt', { text: '冒険' }), h('dd', { class: 'num', text: String(r.runs || 0) })),
      h('div', null, h('dt', { text: '称号' }), h('dd', { class: 'num', text: nAch + '/' + G.ACHIEVEMENTS.length })),
      h('div', null, h('dt', { text: 'カード図鑑' }), h('dd', { class: 'num', text: Object.keys(m.cards).length + '/' + G.cardPool().length })));
  }

  function logo() {
    const big = innerWidth >= 700 ? 7 : innerWidth >= 400 ? 5 : 4;
    return h('div', { class: 'title-logo' },
      h('div', { class: 'title-heroes', 'aria-hidden': 'true' }, EL_ORDER.map(function (el, i) {
        return h('span', { class: 'title-hero', style: { '--i': String(i) } }, PXUI.hero(el, { scale: big >= 7 ? 3 : 2 }));
      })),
      h('h1', { class: 'title-name', id: 'title-h' },
        h('span', { class: 'sr-only', text: 'ELEMENT DEPTHS 元素の深淵' }),
        PXUI.word('ELEMENT', Object.assign({ scale: big, bold: true, shadow: '#000000' }, PXUI.TONE.gold)),
        PXUI.word('DEPTHS', Object.assign({ scale: big, bold: true, shadow: '#000000' }, LOGO_TONE))),
      h('p', { class: 'title-sub' }, PXUI.label('元素の深淵', { size: 16, scale: big >= 7 ? 3 : 2, color: '#c4c0d4' })),
      h('p', { class: 'title-copy', text: '弱点を突き、盾を砕き、もう一度動く。四つの元素が眠るダンジョンへ。' }));
  }

  function cmd(label, act, onClick, o) {
    o = o || {};
    return h('button', { type: 'button', class: 'cmd' + (o.primary ? ' cmd--primary' : ''), 'data-act': act, disabled: !!o.disabled,
      onclick: function () { Sfx.play(o.sfx || 'select'); onClick(); } },
      PXUI.label(label, { size: 16, color: o.disabled ? '#8d93b8' : '#f2efe6' }), o.note ? h('span', { class: 'cmd-note', text: o.note }) : null);
  }

  /** セーブの1行要約 */
  function saveSummary(run) {
    let floor = '';
    try { floor = G.mapInfo(run.world.map).def.name.replace(/\s+.*/, ''); } catch (e) { floor = ''; }
    return G.ELEMENTS[run.element].name + '・Lv' + (run.lv || 1) + '・' + G.dayOf(run) + '日目' + (floor ? '・' + floor : '');
  }
  Title.saveSummary = saveSummary;
  /** スロット選択 (はじめから / つづきから 共通) */
  function slotDialog(mode) {
    let close = null;
    const list = G.listSaves();
    const body = h('ul', { class: 'ex-list' }, list.map(function (s) {
      const label = 'スロット' + s.slot + '：' + (s.run ? saveSummary(s.run) : '空き');
      return h('li', null, UI.btn({ label: label, cls: 'btn--block' + (s.run || mode === 'new' ? '' : ' is-disabled'), act: 'slot-' + s.slot, disabled: mode === 'load' && !s.run,
        onClick: function () {
          if (mode === 'load') { close(); UI.startRun(s.run); return; }
          const go = function () { close(); Title.slot = s.slot; Title.mode = 'setup'; UI.render(); };
          if (s.run) UI.confirm({ title: '上書きの確認', text: 'スロット' + s.slot + 'のデータは消えます。よろしいですか？', ok: '上書きする', danger: true, onOk: go });
          else go();
        } }));
    }));
    close = UI.modal({ title: mode === 'load' ? 'どのスロットから？' : 'どのスロットで始める？', body: body });
  }
  function renderMenu(main) {
    const hasSave = G.hasSave(), save = hasSave ? G.loadRun() : null;
    const saveNote = save ? 'スロット' + save.slot + '：' + saveSummary(save) : null;
    main.appendChild(h('section', { class: 'screen title', 'aria-labelledby': 'title-h' },
      logo(),
      h('nav', { class: 'title-menu win', 'aria-label': 'メインメニュー' },
        cmd('つづきから', 'continue', function () {
          const run = G.loadRun();
          if (!run) { UI.toast('セーブデータを読み込めませんでした'); UI.render(); return; }
          UI.startRun(run);
        }, { disabled: !hasSave, note: saveNote, primary: hasSave }),
        cmd('はじめから', 'new', function () { const f = G.freeSlot(); if (f && !hasSave) { Title.slot = f; Title.mode = 'setup'; UI.render(); } else slotDialog('new'); }, { primary: !hasSave }),
        cmd('ロード', 'load', function () { slotDialog('load'); }, { disabled: !hasSave }),
        cmd('遊び方', 'howto', UI.Dialogs.howto),
        cmd('設定', 'settings', UI.Dialogs.settings)),
      h('div', { class: 'title-foot' }, records(), h('p', { class: 'title-hint', text: '↑↓ で選択　Enter で決定' }))));
    const first = UI.$('.title-menu .cmd', main);
    if (first) setTimeout(function () { if (document.activeElement === UI.$('#main')) first.focus({ preventScroll: true }); }, 0);
  }

  function elementDetail(el) {
    const dd = G.DEMO_DECK && G.DEMO_DECKS ? G.DEMO_DECKS[el] : null;
    const starter = dd ? { id: dd.ace, up: 2, uid: 'starter' } : { id: G.STARTER[el], up: 0, uid: 'starter' }, relic = G.RELICS[G.START_RELIC[el]];
    return h('div', { class: 'setup-detail win', style: { '--c': 'var(--el-' + el + ')' } },
      UI.Card.el(starter),
      h('div', { class: 'setup-detail-text' },
        h('p', { class: 'setup-tag' }, PXUI.icon('element', el, { size: 24 }), PXUI.label(EL_INTRO[el].cls + '　' + G.ELEMENTS[el].name + 'の属性', { size: 16 })),
        h('p', { text: EL_INTRO[el].text }),
        dd ? h('p', { class: 'setup-line' }, h('b', { text: '完成形デッキ「' + dd.name + '」 ' }), dd.lead + '（主役の力：' + dd.keys.join('・') + '／切り札「' + G.CARDS[dd.ace].name + '」）')
          : h('p', { class: 'setup-line' }, h('b', { text: '初期カード ' }), '「' + G.CARDS[starter.id].name + '」×2 と基本カード'),
        h('p', { class: 'setup-line' }, h('b', { text: '初期レリック ' }), PXUI.icon('relic', G.START_RELIC[el], { size: 16, color: '#f2c14e' }), ' ' + relic.name + '：' + relic.desc)));
  }

  function renderSetup(main) {
    const pick = Title.pick;
    const seedInput = h('input', { class: 'input num', id: 'seed', type: 'text', maxlength: String(SEED_MAX), autocomplete: 'off', spellcheck: 'false', placeholder: '空欄ならランダム', value: pick.seed });
    const elBtns = EL_ORDER.map(function (el) {
      const on = pick.element === el;
      return h('button', { type: 'button', class: 'el-pillar', role: 'radio', 'aria-checked': String(on), 'data-el': el,
        style: { '--c': 'var(--el-' + el + ')' }, 'aria-label': EL_INTRO[el].cls + '（' + G.ELEMENTS[el].name + '属性）：' + EL_INTRO[el].tag,
        onclick: function () { Sfx.playCard(el); Title.pick = Object.assign({}, pick, { element: el, seed: seedInput.value }); UI.render(); } },
        h('span', { class: 'el-pillar-hero' }, PXUI.hero(el, { scale: innerWidth >= 720 ? 4 : 2 })),
        h('span', { class: 'el-pillar-name' }, PXUI.icon('element', el, { size: 14 }), PXUI.label(G.ELEMENTS[el].name, { size: 16 })),
        h('span', { class: 'el-pillar-tag', text: EL_INTRO[el].cls }));
    });
    const start = function () {
      const seed = seedInput.value.trim().slice(0, SEED_MAX);
      Title.pick = Object.assign({}, pick, { seed: '' });
      Title.mode = 'menu';
      Sfx.play('stairs');
      UI.startRun(G.newRun({ seed: seed, element: pick.element, slot: Title.slot || 1 }));
    };
    main.appendChild(h('section', { class: 'screen setup', 'aria-labelledby': 'setup-h' },
      h('header', { class: 'screen-head' },
        h('p', { class: 'screen-kicker' }, PXUI.word('NEW GAME', Object.assign({ scale: 2 }, PXUI.TONE.gold))),
        h('h1', { class: 'screen-title', id: 'setup-h' }, PXUI.label('主人公を選ぶ', { size: 16, scale: 2 }))),
      h('div', { class: 'el-pillars', role: 'radiogroup', 'aria-label': '主人公の属性' }, elBtns),
      elementDetail(pick.element),
      h('div', { class: 'setup-opts win' },
        h('p', { class: 'field-note', text: 'スロット' + (Title.slot || 1) + 'に記録されます。' }),
        h('div', { class: 'field' }, h('label', { for: 'seed', text: 'シード（同じシードなら同じ冒険になる）' }), seedInput)),
      h('div', { class: 'btn-row' },
        UI.btn({ label: '戻る', cls: 'btn--ghost', sfx: 'back', act: 'setup-back', onClick: function () { Title.pick = Object.assign({}, pick, { seed: seedInput.value }); Title.mode = 'menu'; UI.render(); } }),
        UI.btn({ label: PXUI.label('冒険に出る', { size: 16 }), cls: 'btn--lg btn--primary', act: 'start', sfx: false, aria: '冒険に出る', onClick: start }))));
    seedInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') start(); });
  }

  /** タイトルの選択肢は上下キーでも動かせる */
  document.addEventListener('keydown', function (e) {
    if (UI.view !== 'title' || UI.modalOpen() || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const list = UI.$$('.title-menu .cmd:not(:disabled)');
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = list[(i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length];
    e.preventDefault(); next.focus(); Sfx.play('click');
  });

  Title.render = function (main) {
    if (UI.Hud && UI.Hud.applyBackdrop) UI.Hud.applyBackdrop('title');
    if (G.Bgm) G.Bgm.play('title');
    if (Title.mode === 'setup') renderSetup(main); else renderMenu(main);
  };
})(globalThis.G);
