/* ui-main.js — 起動。すべての UI ファイルを読み終えたあとに 1 度だけ走る。 */
(function (G) {
  'use strict';
  const UI = G.UI;

  function boot() {
    UI.initCore();
    UI.Input.init();
    UI.view = 'title';
    UI.render();
  }

  globalThis.addEventListener('error', function (e) {
    // 予期しない例外で入力ロックが残らないようにする
    UI.locked = false;
    document.body.classList.remove('is-locked');
    UI.toast('エラー: ' + (e.message || '不明なエラー'));
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(globalThis.G);
