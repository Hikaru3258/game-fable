/* ui-end.js — 踏破 (勝利) / 全滅 (敗北) の画面。
   全滅: 最後の泉からやり直せるなら 1 操作で再開 (#116 リトライは迅速に)。あきらめるときだけ戦績を記録してタイトルへ。
   踏破: 戦績の記録とセーブ消去は UI.act 側 (persist) で済んでいる。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI;

  function stat(label, value) {
    return h('div', { class: 'end-stat' }, h('dt', { text: label }), h('dd', { class: 'num', text: String(value) }));
  }
  function floorName(run) { return UI.Hud && UI.Hud.floorName ? UI.Hud.floorName(run) : ''; }

  function stats(run) {
    const s = run.stats;
    return h('dl', { class: 'end-stats win' },
      stat('到達', floorName(run).replace(/\s+.*/, '')),
      stat('属性', G.ELEMENTS[run.element].name),
      stat('レベル', run.lv || 1), stat('日数', G.dayOf(run)),
      stat('戦闘', s.battles), stat('強敵', s.elites), stat('階の主', s.bosses),
      stat('先制', s.pre || 0), stat('ブレイク', s.breaks || 0), stat('乱舞', s.allouts || 0),
      stat('最大コンボ', s.maxCombo || 0), stat('撃破', s.kills),
      stat('与ダメージ', s.dmgDealt), stat('被ダメージ', s.dmgTaken),
      stat('倒れた回数', run.deaths || 0), stat('ゴールド', run.gold), stat('シード', run.seed));
  }

  function crest(won) {
    return h('div', { class: 'end-crest', 'aria-hidden': 'true' },
      won ? PXUI.hero(UI.run ? UI.run.element : 'n', { scale: 5 }) : PXUI.hero(UI.run ? UI.run.element : 'n', { scale: 5, silhouette: '#3b3a63' }));
  }

  function victory(main, run) {

    main.appendChild(h('section', { class: 'screen end end--win' },
      crest(true),
      h('p', { class: 'screen-kicker' }, PXUI.word('CHAPTER 1 CLEAR', Object.assign({ scale: 2 }, PXUI.TONE.gold))),
      h('h1', { class: 'end-title' }, PXUI.label('第1章 完', { size: 16, scale: innerWidth >= 700 ? 5 : 4, color: '#f2c14e' })),
      h('p', { class: 'screen-lead', text: '深淵の王は倒れ、町に光が戻った。……だが、旅はまだ続く。' }),
      h('p', { class: 'screen-lead', text: '町では長老が待っている。クリア後は「深層」と、さらに強い敵が解放される。' }),
      stats(run),
      h('div', { class: 'btn-row screen-foot' },
        UI.btn({ label: '冒険を続ける（町へ）', cls: 'btn--lg btn--primary', act: 'continue', sfx: 'stairs', onClick: function () { UI.act({ t: 'continue' }); } }),
        UI.btn({ label: 'タイトルへ', cls: 'btn--ghost', act: 'to-title', onClick: UI.toTitle })),
      h('hr', { class: 'rule' }),
      h('h2', { class: 'choice-title' }, PXUI.label('レリック（' + run.relics.length + '）', { size: 16, color: '#f2c14e' })),
      h('div', { class: 'end-relics' }, run.relics.map(UI.Hud.relicBtn)),
      h('h2', { class: 'choice-title' }, PXUI.label('最終デッキ（' + run.deck.length + '枚）', { size: 16, color: '#f2c14e' })),
      UI.Card.grid(UI.Card.sorted(run.deck))));
  }

  function defeat(main, run) {
    const canRetry = G.legal(run).some(function (a) { return a.t === 'retry'; });
    const giveUp = function () {
      UI.confirm({ title: 'あきらめる', text: 'この冒険を終えてタイトルへ戻ります。このスロットのセーブデータは消えます。', ok: 'あきらめる', danger: true,
        onOk: function () { UI.recordRun(run, false); UI.toTitle(); } });
    };
    const retry = canRetry ? UI.btn({ label: PXUI.label('町で目を覚ます（所持金半分）', { size: 14 }), aria: '町で目を覚ます（所持金半分）', cls: 'btn--lg btn--primary btn--retry', act: 'retry', sfx: 'spring',
      onClick: function () { UI.act({ t: 'retry' }); } }) : null;
    main.appendChild(h('section', { class: 'screen end end--lose' },
      crest(false),
      h('p', { class: 'screen-kicker' }, PXUI.word('GAME OVER', Object.assign({ scale: 3, bold: true }, PXUI.TONE.red))),
      h('h1', { class: 'end-title' }, PXUI.label('力尽きた……', { size: 16, scale: innerWidth >= 700 ? 4 : 3, color: '#ffc0c4' })),
      h('p', { class: 'screen-lead', text: floorName(run) + ' で倒れた。' + (canRetry ? 'カードと経験はそのまま。町で立て直して、もう一度挑もう。' : '') }),
      h('div', { class: 'end-choices win' },
        retry,
        UI.btn({ label: 'あきらめてタイトルへ', cls: canRetry ? 'btn--ghost' : 'btn--lg btn--danger', act: 'give-up', onClick: giveUp })),
      stats(run)));
    if (retry) setTimeout(function () { if (document.contains(retry)) retry.focus({ preventScroll: true }); }, 0);
  }

  let sung = '';
  function once(run, name) {
    const key = run.seed + ':' + run.log.length + ':' + name;
    if (sung !== key) { sung = key; Sfx.play(name); }
  }
  UI.screens.victory = function (main, run) { once(run, 'victory'); if (G.Bgm) G.Bgm.play('victory'); victory(main, run); };
  UI.screens.defeat = function (main, run) { once(run, 'defeat'); if (G.Bgm) G.Bgm.play('gameover'); defeat(main, run); };
})(globalThis.G);
