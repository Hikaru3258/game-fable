/* ui-smoke.js — UI の結合スモークテスト (v3: ダンジョン探索)。ヘッドレス Chrome で index.html を file:// で開いて操作する。
 *
 * 実行: PUPPETEER_CORE=<puppeteer-core のパス> node test/ui-smoke.js [--shots <dir>] [--steps 500]
 *   puppeteer-core はプロジェクトの外に入れる (例: mkdir /tmp/uitest && cd /tmp/uitest && npm i puppeteer-core)
 *
 * 検証内容 (幅 375 と 1280 の両方で):
 *   boot     … 起動・タイトル表示・コンソールエラー 0
 *   walk     … 矢印キーの実入力で歩ける / 壁にぶつかると向きだけ変わる / Z で調べる
 *   preempt  … 背を向けた敵に背後から当たり、先制で戦闘が始まる (演出のあと戦闘画面になる)
 *   autoplay … UI.act だけで探索・戦闘・報酬・店・祭壇などを進め、毎回「画面＝局面」になっているか、
 *              入力ロックが残らないか、横スクロールが出ないかを検査 (戦闘はカードを順に使う簡易方針)
 *   reload   … 途中でリロードして「つづきから」で同じ状態に戻る
 * 終了コード: 失敗が 1 件でもあれば 1。 */
'use strict';
const path = require('path');
const fs = require('fs');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : dflt; }
const ROOT = path.resolve(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const PPTR = arg('puppeteer', process.env.PUPPETEER_CORE);
const CHROME = arg('chrome', process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const SHOTS = arg('shots', null);
const STEPS = parseInt(arg('steps', '500'), 10);
if (!PPTR) { console.error('PUPPETEER_CORE を指定してください'); process.exit(2); }
const puppeteer = require(PPTR);

let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL ' + msg); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitIdle(page, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 8000)) {
    const busy = await page.evaluate(() => !!(G.UI.locked || (G.UI.Explore && G.UI.Explore.busy && G.UI.Explore.busy())));
    if (!busy) return true;
    await sleep(40);
  }
  return false;
}

async function suite(browser, w, h) {
  const tag = w + 'x' + h;
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: w < 600, hasTouch: w < 600, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* なし */ } });
  await page.reload();
  await sleep(500);
  const shot = async name => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, tag + '-' + name + '.png') }); } };

  // ---- boot ----
  ok(await page.evaluate(() => document.body.dataset.view === 'title'), tag + ' boot: タイトル画面');
  await shot('title');

  // ---- walk ----
  await page.evaluate(() => { G.UI.startRun(G.newRun({ seed: 'SMOKE', diff: 'normal', element: 'ice' })); });
  await sleep(400);
  // v6: 冒険は町から始まる。最初の語りを Z で送って閉じ、ワールドマップから地下1階へ
  ok(await page.evaluate(() => G.UI.run.world.map === 'town' && !!G.UI.run.world.msg), tag + ' walk: 町で物語が始まる');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('z'); await sleep(300); }
  await page.evaluate(() => { const r = G.UI.run; r.world.x = 15; r.world.y = 23; r.world.dir = 2; G.UI.render(); });
  await sleep(200);
  await page.keyboard.press('ArrowDown'); await sleep(500);
  ok(await page.evaluate(() => G.UI.run.phase === 'worldmap' && document.body.dataset.view === 'worldmap'), tag + ' walk: 町の門からワールドマップへ');
  await page.evaluate(() => { const b = document.querySelector('[data-dest="b1"]'); b.click(); });
  await sleep(700);
  ok(await page.evaluate(() => G.UI.run.world.map === 'b1' && !!G.UI.run.world.msg), tag + ' walk: 地下1階に着くと討伐依頼が出る');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('z'); await sleep(300); }
  ok(await page.evaluate(() => document.body.dataset.view === 'explore' && !!document.querySelector('canvas')), tag + ' walk: 探索画面に canvas');
  const p0 = await page.evaluate(() => [G.UI.run.world.x, G.UI.run.world.y]);
  await page.keyboard.press('ArrowLeft'); await waitIdle(page); await sleep(200);
  await page.keyboard.press('ArrowLeft'); await waitIdle(page); await sleep(200);
  const p1 = await page.evaluate(() => [G.UI.run.world.x, G.UI.run.world.y]);
  ok(p1[0] < p0[0], tag + ' walk: 矢印キーで左へ歩ける ' + p0 + ' → ' + p1);
  // 壁に向かって: 位置は変わらず向きが変わる
  await page.evaluate(() => { const r = G.UI.run; r.world.x = 12; r.world.y = 22; r.world.dir = 2; G.UI.render(); });
  await sleep(200);
  await page.keyboard.press('ArrowLeft'); await waitIdle(page); await sleep(250);
  ok(await page.evaluate(() => G.UI.run.world.x === 12 && G.UI.run.world.dir === 3), tag + ' walk: 壁では向きだけ変わる');
  // 看板を調べる (a は 14,22。13,22 から右を向いて Z)
  await page.evaluate(() => { const r = G.UI.run; r.world.x = 13; r.world.y = 22; r.world.dir = 1; G.UI.render(); });
  await sleep(200);
  await page.keyboard.press('z'); await sleep(500);
  ok(await page.evaluate(() => !!G.UI.run.world.msg), tag + ' walk: Z で看板を読める');
  await shot('sign');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('z'); await sleep(150); }

  // ---- preempt ----
  await page.evaluate(() => {
    const r = G.UI.run, S = G.worldState(r);
    const key = Object.keys(S.mobs).find(k => S.mobs[k].lead === 'slime' && S.mobs[k].ai === 'guard');
    const m = S.mobs[key]; r.world.x = m.x; r.world.y = m.y + 1; r.world.dir = 0; r.world.msg = null; G.UI.render();
  });
  await sleep(250);
  await page.keyboard.press('ArrowUp');
  await sleep(1500); await waitIdle(page);
  const pre = await page.evaluate(() => ({ phase: G.UI.run.phase, side: G.UI.run.combat && G.UI.run.combat.side, view: document.body.dataset.view }));
  ok(pre.phase === 'combat' && pre.side === 'pre' && pre.view === 'combat', tag + ' preempt: 先制で戦闘開始 ' + JSON.stringify(pre));
  await shot('combat-pre');

  // ---- autoplay ----
  const res = await page.evaluate(async (STEPS) => {
    const UI = G.UI, out = { steps: 0, phases: {}, mismatch: [], stuckLock: 0, overflow: 0, wins: 0 };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    async function idle() { for (let i = 0; i < 300; i++) { if (!UI.locked && !(UI.Explore && UI.Explore.busy && UI.Explore.busy())) return true; await sleep(20); } return false; }
    const r0 = { s: 99 };
    for (let i = 0; i < STEPS; i++) {
      const run = UI.run;
      if (!run || run.phase === 'victory') break;
      if (!(await idle())) { out.stuckLock++; break; }
      // 画面と局面の一致 (演出中でなければ)
      const view = document.body.dataset.view;
      if (view !== run.phase) out.mismatch.push(view + '!=' + run.phase);
      if (document.documentElement.scrollWidth > window.innerWidth + 1) out.overflow++;
      out.phases[run.phase] = (out.phases[run.phase] || 0) + 1;
      const L = G.legal(run);
      let a;
      if (run.phase === 'combat') a = L.find(x => x.t === 'allout') || L.find(x => x.t === 'play') || L.find(x => x.t === 'end');
      else if (run.phase === 'explore') a = L[G.rint(r0, L.length)];
      else if (run.phase === 'reward') a = L[0];
      else if (run.phase === 'event') a = L[0];
      else if (run.phase === 'shop' || run.phase === 'pick') a = L[L.length - 1];
      else if (run.phase === 'defeat') a = L.find(x => x.t === 'retry');
      else if (run.phase === 'worldmap') a = L.find(x => x.t === 'travel' && x.to === 'b1');
      else if (run.phase === 'victory') a = L.find(x => x.t === 'continue');
      if (!a) break;
      const before = run.phase;
      UI.act(a);
      if (before === 'combat' && run.phase !== 'combat' && run.phase !== 'defeat') out.wins++;
      if (run.world && run.world.msg && run.phase === 'explore') run.world.msg = null;
      out.steps++;
    }
    await idle();
    return out;
  }, STEPS);
  ok(res.stuckLock === 0, tag + ' autoplay: 入力ロックが残らない');
  ok(res.mismatch.length === 0, tag + ' autoplay: 画面と局面が一致 ' + res.mismatch.slice(0, 5));
  ok(res.overflow === 0, tag + ' autoplay: 横スクロールなし (' + res.overflow + ')');
  ok(res.wins >= 1, tag + ' autoplay: 戦闘に勝って探索へ戻れた (' + res.wins + '回)');
  console.log('  ' + tag + ' autoplay', JSON.stringify(res.phases), 'steps', res.steps, 'wins', res.wins);
  await shot('autoplay-end');

  // ---- reload ----
  const sig = await page.evaluate(() => JSON.stringify([G.UI.run.phase, G.UI.run.hp, G.UI.run.world.x, G.UI.run.world.y, G.UI.run.deck.length]));
  await page.reload(); await sleep(600);
  const cont = await page.evaluate(() => {
    const r = G.loadRun(); if (!r) return null;
    G.UI.startRun(r); return JSON.stringify([r.phase, r.hp, r.world.x, r.world.y, r.deck.length]);
  });
  ok(cont === sig, tag + ' reload: つづきから同じ状態 ' + sig + ' / ' + cont);
  await sleep(400);
  ok(errors.length === 0, tag + ' コンソール/ページエラー 0 件: ' + errors.slice(0, 5).join(' | '));
  await page.close();
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
  try {
    await suite(browser, 375, 740);
    await suite(browser, 1280, 800);
  } finally { await browser.close(); }
  console.log('\n結果: ' + passed + ' / ' + (passed + failed) + ' 通過');
  process.exit(failed ? 1 : 0);
})();
