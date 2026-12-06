/* ui-hud.js — 常時表示のヘッダー (HP・ゴールド・階・鍵・デッキ・レリック・シード・メニュー) と、
   メニュー / 設定 / 遊び方 のダイアログ。画面の背景タイル (階ごと) もここで切り替える。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, Icons = G.Icons, PXUI = G.PXUI;
  const LOW_HP_RATIO = 0.3;
  const Hud = UI.Hud = {};
  const Dialogs = UI.Dialogs = {};

  function curHp(run) {
    const p = run.phase === 'combat' && run.combat ? run.combat.p : run;
    return { hp: p.hp, maxHp: p.maxHp };
  }

  function copySeed(seed) {
    const done = function () { UI.toast('シード「' + seed + '」をコピーしました'); };
    const fallback = function () {
      const ta = h('textarea', { class: 'sr-only' }); ta.value = seed;
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done(); else UI.toast('シード: ' + seed + '（コピーできませんでした）');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(seed).then(done, fallback);
    else fallback();
  }

  function relicBtn(id) {
    const r = G.RELICS[id];
    return h('button', { type: 'button', class: 'relic-btn', 'data-relic': id, 'aria-label': 'レリック ' + r.name + '：' + r.desc, 'data-tip-title': r.name, 'data-tip': r.desc }, PXUI.icon('relic', id, { size: 16, color: '#f2c14e' }));
  }
  /** 今いる階の名前 (探索の地図データから) */
  function floorName(run) {
    try { return G.mapInfo(run.world.map).def.name; } catch (e) { return G.ACT_NAME[run.act] || ''; }
  }
  Hud.floorName = floorName;
  /** 画面の背景タイル (階ごと / タイトル) */
  Hud.applyBackdrop = function (act) {
    document.body.style.setProperty('--bg-tile', 'url(' + PXUI.tile(act) + ')');
  };
  Hud.relicBtn = relicBtn;

  function menuBtn() {
    return h('button', { type: 'button', class: 'hud-chip hud-menu', 'aria-label': 'メニュー', 'data-act': 'menu', onclick: function () { Sfx.play('click'); Dialogs.menu(); } },
      PXUI.icon('ui', 'menu', { size: 16, color: '#f2efe6' }), h('span', { class: 'sr-only', text: 'メニュー' }));
  }

  Hud.render = function (hud, run) {
    const hp = curHp(run), name = floorName(run), keys = run.world && run.world.keys || 0;
    const short = name.replace(/^地下(\d)階\s*/, 'B$1 ').replace(/^最下層\s*/, 'B3 ');
    Hud.applyBackdrop(run.act);
    UI.clear(hud);
    hud.appendChild(h('div', { class: 'hud-row hud-row--main' },
      h('div', { class: 'hud-chip hud-hp' + (hp.hp <= hp.maxHp * LOW_HP_RATIO ? ' is-low' : ''), 'aria-label': 'HP ' + hp.hp + ' / ' + hp.maxHp },
        PXUI.word('HP', Object.assign({ scale: 1 }, PXUI.TONE.gold)),
        h('span', { class: 'num', id: 'hud-hp', text: hp.hp + '/' + hp.maxHp })),
      h('div', { class: 'hud-chip hud-gold', 'aria-label': 'ゴールド ' + run.gold },
        PXUI.icon('ui', 'gold', { size: 16 }), h('span', { class: 'num', text: String(run.gold) })),
      keys > 0 ? h('div', { class: 'hud-chip hud-keys', 'aria-label': '鍵 ' + keys + '本' }, PXUI.label('鍵', { size: 14, color: '#f2c14e' }), h('span', { class: 'num', text: '×' + keys })) : null,
      h('div', { class: 'hud-chip hud-floor', 'aria-label': name },
        h('span', { class: 'long' }, PXUI.label(name, { size: 14 })),
        h('span', { class: 'short' }, PXUI.label(short, { size: 14 }))),
      h('span', { class: 'hud-spacer' }),
      h('button', { type: 'button', class: 'hud-chip', 'data-act': 'deck', 'aria-label': 'デッキ ' + run.deck.length + '枚。一覧を開く',
        onclick: function () { Sfx.play('click'); UI.Card.showList('デッキ', run.deck); } },
        PXUI.icon('ui', 'deck', { size: 16, color: '#c4c0d4' }), h('span', { class: 'num', text: String(run.deck.length) })),
      menuBtn()));
    hud.appendChild(h('div', { class: 'hud-row hud-row--sub' },
      h('div', { class: 'hud-relics', role: 'list', 'aria-label': 'レリック' }, run.relics.map(relicBtn)),
      h('button', { type: 'button', class: 'hud-chip hud-seed', 'aria-label': 'シード ' + run.seed + '。タップでコピー', 'data-tip': 'タップでコピー（' + G.DIFF[run.diff].name + '）', 'data-tip-title': 'シード ' + run.seed,
        onclick: function () { copySeed(run.seed); } },
        h('span', { text: 'SEED' }), h('span', { class: 'num', text: run.seed })),
      menuBtn()));
  };

  /** 演出中に HP 表示だけを更新する */
  Hud.setHp = function (hp, maxHp) {
    const el = UI.$('#hud-hp');
    if (el) el.textContent = hp + '/' + maxHp;
  };
  Hud.flashRelic = function (id) {
    const el = UI.$('.relic-btn[data-relic="' + id + '"]');
    if (!el) return;
    el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
  };

  // ---------------- メニュー ----------------
  Dialogs.menu = function () {
    const run = UI.run;
    let close = null;
    const item = function (label, fn, cls, act) { return UI.btn({ label: label, cls: 'cmd ' + (cls || ''), act: act, onClick: function () { close(); fn(); } }); };
    close = UI.modal({
      title: 'メニュー',
      body: h('div', { class: 'menu-list' },
        item('設定', Dialogs.settings, '', 'menu-settings'),
        item('遊び方', Dialogs.howto),
        item('タイトルへ戻る（セーブ済み）', UI.toTitle, '', 'menu-title'),
        item('この冒険をあきらめる', function () {
          UI.confirm({ title: '冒険をあきらめる', text: 'この冒険を終了し、セーブデータを消します。よろしいですか？', ok: 'あきらめる', danger: true,
            onOk: function () { UI.recordRun(run, false); UI.toTitle(); } });
        }, 'cmd--danger', 'menu-abandon'))
    });
  };

  // ---------------- 設定 ----------------
  function seg(label, options, current, onPick) {
    const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
    options.forEach(function (o) {
      box.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.v === current), text: o.label,
        onclick: function () {
          Sfx.play('select');
          UI.$$('button', box).forEach(function (b) { b.setAttribute('aria-checked', 'false'); });
          this.setAttribute('aria-checked', 'true');
          onPick(o.v);
        } }));
    });
    return box;
  }
  Dialogs.seg = seg;

  function saveIo() {
    const ta = h('textarea', { class: 'textarea', 'aria-label': 'セーブデータ', placeholder: 'ここにセーブデータを貼り付けて「読み込む」', spellcheck: 'false' });
    const doExport = function () {
      const run = UI.run || G.loadRun();
      if (!run) { UI.toast('書き出せるセーブデータがありません'); return; }
      ta.value = G.exportRun(run); ta.focus(); ta.select();
      UI.toast('セーブデータを書き出しました。コピーして保管してください');
    };
    const doImport = function () {
      const run = G.importRun(ta.value.trim());
      if (!run) { Sfx.play('error'); UI.toast('読み込めません。データが壊れているか、形式が違います'); return; }
      const prev = { run: UI.run, view: UI.view };
      try {
        UI.startRun(run);
        UI.toast('セーブデータを読み込みました');
      } catch (err) {
        console.error('セーブデータの復元に失敗', err);
        UI.run = prev.run; UI.view = prev.view;
        if (prev.run) G.saveRun(prev.run); else G.clearSave();
        UI.render();
        UI.toast('読み込みに失敗しました（内容が不正です）');
      }
    };
    return h('div', { class: 'field' },
      h('span', { class: 'label', text: 'セーブデータの書き出し / 読み込み' }), ta,
      h('div', { class: 'btn-row' },
        UI.btn({ label: '書き出す', act: 'save-export', onClick: doExport }),
        UI.btn({ label: '読み込む', act: 'save-import', onClick: doImport })));
  }

  Dialogs.settings = function () {
    const s = UI.settings;
    const volume = function (id, label, key, dflt, onDone) {
      const out = h('output', { for: id, text: String(Math.round((s[key] == null ? dflt : s[key]) * 100)) });
      const input = h('input', { type: 'range', id: id, min: '0', max: '1', step: '0.05', value: String(s[key] == null ? dflt : s[key]), 'aria-label': label + 'の音量',
        oninput: function () { const p = {}; p[key] = Number(this.value); UI.saveSettings(p); out.textContent = String(Math.round(Number(this.value) * 100)); },
        onchange: onDone });
      return h('div', { class: 'vol-row' }, h('label', { for: id, text: label }), input, out);
    };
    const check = function (id, label, key) {
      const input = h('input', { type: 'checkbox', id: id, onchange: function () { const p = {}; p[key] = this.checked; UI.saveSettings(p); Sfx.play('select'); } });
      input.checked = !!s[key];
      return h('label', { class: 'check', for: id }, input, h('span', { text: label }));
    };
    UI.modal({
      title: '設定',
      body: h('div', null,
        h('div', { class: 'field' }, h('span', { class: 'label', text: '音量' }),
          volume('set-vol', '効果音', 'sfx', 0.6, function () { Sfx.play('weak'); }),
          volume('set-bgm', 'BGM', 'bgm', 0.5, null),
          check('set-mute', 'すべて消音（ミュート）', 'muted')),
        h('div', { class: 'field' }, h('span', { class: 'label', text: '演出の速さ' }),
          seg('演出の速さ', [{ v: 1, label: '標準' }, { v: 2, label: '2倍速' }, { v: 4, label: '4倍速' }], s.speed || 1, function (v) { UI.saveSettings({ speed: v }); }),
          h('p', { class: 'field-note', text: '演出中に画面をタップ（またはキーを押す）と、残りを早送りできます。' }),
          check('set-reduce', '演出を軽減する（アニメーションを省く）', 'reduceMotion')),
        h('hr', { class: 'rule' }),
        saveIo())
    });
  };

  // ---------------- 遊び方 ----------------
  Dialogs.howto = function () {
    const p = function (text) { return h('p', { text: text }); };
    const head = function (text) { return h('h3', null, PXUI.label(text, { size: 14, color: '#f2c14e' })); };
    const gloss = function (pairs) {
      const dl = h('dl', { class: 'gloss' });
      pairs.forEach(function (x) { dl.appendChild(h('dt', { class: x[2] || null }, x[0])); dl.appendChild(h('dd', { text: x[1] })); });
      return dl;
    };
    const P = G.COMBAT_PARAMS;
    const statuses = Object.keys(G.STATUS).map(function (k) { const d = G.STATUS[k]; return [[PXUI.icon('status', k, { size: 16 }), ' ' + d.name], (d.kind === 'buff' ? '【強化】' : '【弱体】') + d.desc, 'st--' + d.kind]; });
    UI.modal({
      title: '遊び方', wide: true,
      body: h('div', { class: 'prose' },
        head('目的'),
        p('光の町ルミナを拠点に、ダンジョン「元素の深淵」を攻略します。最下層の「深淵の王」を倒すと第1章クリア。クリア後は「深層」や次の章への道が開きます。'),
        head('町'),
        p('宿屋（HP全快・朝になる）、道具屋（毎朝品替え・夜は夜市）、鍛冶屋（強化・作り変え・処分）、合成屋（同じカード2枚で強化、同じ属性3枚で上位カード）、酒場（仲間）、師範（スキル）、闘技場（1日1回の3連戦）、書庫（図鑑）、冒険者ギルド（依頼・称号）。町の南の門からワールドマップに出て行き先を選びます。'),
        head('探索'),
        p('矢印キー / WASD（スマホは十字ボタン）で歩き、Z / Enter / Space（A ボタン）で向いている物を調べます。主人公が1歩動くと敵も1歩動き、時間も進みます（夜は敵が強いが、経験値とゴールドが多い）。'),
        p('気づかれていない魔物の隣で、魔物の方を向いて調べる（Z / A）と「先制」— 敵は全員ブレイク状態で戦闘が始まります。魔物は壁の向こうは見えません。追いつかれて背後を取られると「不意打ち」。半透明の魔物は格下で、触れるだけで倒せます。'),
        p('カードは強敵・ボス・宝箱と、ときどき普通の戦闘で手に入ります。デッキには「コスト上限」があり（レベルで増える）、入りきらないカードは倉庫へ。メニューの「デッキ」でいつでも入れ替えられ、型を3つまで記録できます。'),
        p('同じ属性のカードを8枚入れると「加護」、上位2属性が4枚ずつで「陣」の力が戦闘開始時に働きます。属性のカードが4枚以上あれば、いばら・深い水・封印扉・闇の帳などの仕掛けを開けられます。ひびの入った壁の奥には隠し部屋も。'),
        p('勝った戦闘で使ったカードは「熟練」が上がり、6戦で+、さらに12戦で++に自動強化されます（レア・奥義は対象外）。同じ魔物を3回倒すと、その技（カード）を覚えます。'),
        p('倒れても町の宿屋で目を覚まします（所持金は半分。カードと経験はそのまま）。'),
        head('戦闘'),
        p('毎ターン、エネルギーを使って手札のカードを使います。カードをタップして選び、対象が必要なら敵をタップ、不要ならもう一度タップ（または「使う」）。使い終えたら「ターン終了」。敵の頭上には次の行動の予告が出ます。'),
        gloss([
          ['弱点', '敵の弱点の属性で攻撃するとダメージ×' + P.WEAK_MUL + '、シールドを1つ削る。当てた属性の相性は記録され、以後は敵の下に表示される（未判明は「？」）。'],
          ['耐性', 'ダメージ×' + P.RES_MUL + '。シールドは削れない。'],
          ['ブレイク', 'シールドが0になると、その敵は次の行動を失う。さらに次の自分のターンの終わりまで、カード攻撃のダメージ×' + P.BREAK_MUL + '。「盾を削る」カードは属性に関係なくシールドを削る。'],
          ['もう1回', 'ブレイクさせるたびにエネルギー+1・カードを1枚引く。'],
          ['コンボ', '自分のターン中、攻撃が当たるたびに+1（弱点は+2）。1コンボにつきダメージ+' + Math.round(P.COMBO_STEP * 100) + '%（最大×' + (1 + P.COMBO_STEP * P.COMBO_CAP).toFixed(1) + '）。'],
          ['乱舞', 'ブレイク中の敵が1体でもいれば、1ターンに1回使える全体攻撃（ブロック無視）。ブレイク中の敵には×' + P.BREAK_MUL + '。コンボが多いほど強い。'],
          ['合体技', '同じターンに違う属性のカードを続けて使うと、組み合わせごとの合体技が出る（組み合わせごとに1ターン1回）。'],
          ['フィニッシュ', '全員ブレイク中に乱舞すると、威力がさらに×' + P.FINISH_MUL + '。']
        ]),
        p(G.FRENZY_TURN + ' ターン目以降は「狂乱」となり、敵が毎ターン強くなります。'),
        p('キーボード: 1〜9・0 でカード選択、←→ / Tab で対象切替、Enter で使用、E でターン終了、Q で乱舞、Esc で選択解除。演出中に画面をタップ（またはキーを押す）と早送りできます。'),
        head('キーワード'),
        gloss(Object.keys(G.KEYWORDS).map(function (k) { return [k, G.KEYWORDS[k]]; })),
        head('状態'),
        gloss(statuses))
    });
  };
})(globalThis.G);
