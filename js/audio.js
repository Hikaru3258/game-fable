/* audio.js — WebAudio で効果音を合成する (音声ファイルなし)。
   オシレーター + ノイズ + エンベロープの組み合わせ。AudioContext が無い環境では何もしない。
   公開: G.Sfx.play(name, arg?) / setVolume(0..1) / setMuted(bool) / unlock() / names()
   arg は音ごとの補助値 (comboTick ならコンボ数。数が増えるほど音程が上がる)。
   桜井政博「ゲーム作るには」#165: 強い攻撃は強く、適度な残響を。#032: 重要な音を優先 (鳴っている間は細かい音を控える)。 */
(function (G) {
  'use strict';
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext || null;
  const MIN_GAP_MS = 35;      // 同じ音の連打を間引く
  const MASTER_SCALE = 0.5;   // 全体の頭打ち
  let ctx = null, master = null, noiseBuf = null, revIn = null;
  // 優先度: 3 = 決定的な瞬間 (ブレイク・乱舞など)。鳴った直後しばらくは優先度 1 の細かい音を控える
  const PRIORITY = { break: 3, allout: 3, oneMore: 3, bossDie: 3, bigHit2: 2, weak: 2, encounter: 3 };
  const DUCK_MS = 140;
  let duckUntil = 0;
  let volume = 0.6, muted = false;
  const lastAt = {};
  let silentTried = false;

  /** 無音の短いWAVを<audio>で鳴らし、iOSのオーディオセッションを「再生」側に切り替える */
  function playSilentTag() {
    silentTried = true;
    try {
      const a = document.createElement('audio');
      a.setAttribute('playsinline', '');
      a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
      a.loop = false;
      const p = a.play();
      if (p && p.catch) p.catch(function () { silentTried = false; });
    } catch (e) { silentTried = false; }
  }

  function ensure() {
    if (ctx || !AC) return !!ctx;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume * MASTER_SCALE;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // 残響: 減衰するノイズのインパルス応答 (約1.1秒)
      const conv = ctx.createConvolver(), irLen = Math.floor(ctx.sampleRate * 1.1), ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < irLen; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2); }
      conv.buffer = ir;
      revIn = ctx.createGain(); revIn.gain.value = 0.32;
      revIn.connect(conv); conv.connect(master);
    } catch (e) {
      ctx = null;   // 音が出せない環境: 以後は無音で動かす
    }
    return !!ctx;
  }

  function env(g, t, a, dur, peak) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  /** 音程のある音。o: {type, f, f2?, dur, gain?, at?, attack?} */
  function tone(o) {
    const t = ctx.currentTime + (o.at || 0), osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur);
    env(g, t, o.attack || 0.005, o.dur, o.gain || 0.3);
    osc.connect(g); g.connect(master);
    if (o.rev && revIn) { const s = ctx.createGain(); s.gain.value = o.rev; g.connect(s); s.connect(revIn); }
    osc.start(t); osc.stop(t + o.dur + 0.03);
  }

  /** フィルターを通したノイズ。o: {dur, f, f2?, q?, filter?, gain?, at?, attack?} */
  function noise(o) {
    const t = ctx.currentTime + (o.at || 0), src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    flt.type = o.filter || 'bandpass';
    flt.Q.value = o.q || 1;
    flt.frequency.setValueAtTime(o.f, t);
    if (o.f2) flt.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + o.dur);
    env(g, t, o.attack || 0.004, o.dur, o.gain || 0.3);
    src.connect(flt); flt.connect(g); g.connect(master);
    if (o.rev && revIn) { const s = ctx.createGain(); s.gain.value = o.rev; g.connect(s); s.connect(revIn); }
    src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.03);
  }

  function chord(type, freqs, step, dur, gain, rev) {
    freqs.forEach(function (f, i) { tone({ type: type, f: f, dur: dur, gain: gain, at: i * step, rev: rev }); });
  }

  const SOUNDS = {
    // --- UI ---
    click: function () { tone({ type: 'triangle', f: 660, f2: 440, dur: 0.07, gain: 0.18 }); },
    select: function () { tone({ type: 'sine', f: 520, f2: 780, dur: 0.08, gain: 0.2 }); },
    back: function () { tone({ type: 'triangle', f: 420, f2: 260, dur: 0.1, gain: 0.16 }); },
    error: function () { tone({ type: 'square', f: 140, dur: 0.12, gain: 0.12 }); tone({ type: 'square', f: 110, dur: 0.14, gain: 0.12, at: 0.08 }); },
    // 歩くたびに鳴るので、軽く短く
    step: function () { noise({ dur: 0.045, f: 420, f2: 180, gain: 0.13, filter: 'lowpass' }); },
    buy: function () { chord('triangle', [1318, 1760], 0.07, 0.16, 0.2); noise({ dur: 0.05, f: 6000, gain: 0.12, filter: 'highpass' }); },
    gold: function () { chord('square', [1568, 2093, 2637], 0.05, 0.1, 0.08); },
    relic: function () { chord('sine', [523, 659, 784, 1047], 0.07, 0.4, 0.16); },
    upgrade: function () { noise({ dur: 0.07, f: 3500, q: 4, gain: 0.3 }); tone({ type: 'triangle', f: 880, f2: 1760, dur: 0.3, gain: 0.16, at: 0.04 }); },
    remove: function () { noise({ dur: 0.35, f: 2400, f2: 200, gain: 0.25 }); },
    takeCard: function () { noise({ dur: 0.1, f: 1800, f2: 3600, gain: 0.2 }); tone({ type: 'sine', f: 660, f2: 990, dur: 0.14, gain: 0.16, at: 0.03 }); },
    // --- カード ---
    draw: function () { noise({ dur: 0.07, f: 2600, f2: 4800, q: 0.8, gain: 0.14 }); },
    shuffle: function () { for (let i = 0; i < 5; i++) noise({ dur: 0.05, f: 2000 + i * 300, gain: 0.12, at: i * 0.045 }); },
    discard: function () { noise({ dur: 0.14, f: 3200, f2: 900, gain: 0.14 }); },
    exhaust: function () { noise({ dur: 0.3, f: 5000, f2: 400, q: 2, gain: 0.16 }); },
    playN: function () { noise({ dur: 0.09, f: 1500, f2: 2600, gain: 0.2 }); tone({ type: 'triangle', f: 330, f2: 440, dur: 0.1, gain: 0.14 }); },
    playFire: function () { noise({ dur: 0.28, f: 500, f2: 2600, q: 0.7, gain: 0.3 }); tone({ type: 'sawtooth', f: 110, f2: 220, dur: 0.22, gain: 0.1 }); },
    playIce: function () { chord('sine', [1760, 2349, 2794], 0.03, 0.26, 0.11); noise({ dur: 0.1, f: 7000, filter: 'highpass', gain: 0.1 }); },
    playStorm: function () { noise({ dur: 0.06, f: 4000, q: 0.5, gain: 0.3 }); tone({ type: 'sawtooth', f: 1400, f2: 180, dur: 0.14, gain: 0.14 }); },
    playShadow: function () { tone({ type: 'sine', f: 220, f2: 82, dur: 0.34, gain: 0.26 }); tone({ type: 'triangle', f: 233, f2: 87, dur: 0.34, gain: 0.12 }); },
    power: function () { chord('triangle', [262, 392, 523], 0.06, 0.45, 0.14); },
    // --- 戦闘 ---
    hit: function () { noise({ dur: 0.1, f: 900, f2: 200, gain: 0.42, filter: 'lowpass' }); tone({ type: 'square', f: 180, f2: 70, dur: 0.1, gain: 0.16 }); },
    heavy: function () { noise({ dur: 0.22, f: 600, f2: 80, gain: 0.5, filter: 'lowpass' }); tone({ type: 'sine', f: 120, f2: 40, dur: 0.26, gain: 0.4 }); },
    blocked: function () { tone({ type: 'square', f: 760, f2: 620, dur: 0.07, gain: 0.1 }); noise({ dur: 0.07, f: 3000, q: 6, gain: 0.3 }); },
    block: function () { tone({ type: 'triangle', f: 300, f2: 420, dur: 0.12, gain: 0.2 }); noise({ dur: 0.08, f: 1200, q: 3, gain: 0.16 }); },
    hurt: function () { tone({ type: 'sawtooth', f: 240, f2: 90, dur: 0.2, gain: 0.2 }); noise({ dur: 0.14, f: 500, gain: 0.34, filter: 'lowpass' }); },
    burn: function () { noise({ dur: 0.26, f: 900, f2: 3400, q: 1.5, gain: 0.24 }); },
    bolt: function () { noise({ dur: 0.05, f: 5000, q: 0.4, gain: 0.34 }); tone({ type: 'square', f: 1800, f2: 120, dur: 0.11, gain: 0.1 }); },
    heal: function () { chord('sine', [523, 659, 880], 0.07, 0.3, 0.16); },
    buff: function () { tone({ type: 'triangle', f: 392, f2: 784, dur: 0.2, gain: 0.16 }); },
    debuff: function () { tone({ type: 'sawtooth', f: 330, f2: 150, dur: 0.22, gain: 0.1 }); },
    die: function () { noise({ dur: 0.4, f: 1600, f2: 90, gain: 0.34 }); tone({ type: 'sine', f: 300, f2: 50, dur: 0.4, gain: 0.2 }); },
    // 大ダメージ: 鋭いアタック + 低音の胴鳴り + 長めの余韻
    bigHit: function () {
      noise({ dur: 0.04, f: 3200, q: 0.5, gain: 0.55 });
      tone({ type: 'sine', f: 120, f2: 34, dur: 0.5, gain: 0.55, rev: 0.3 });
      tone({ type: 'square', f: 72, f2: 36, dur: 0.24, gain: 0.18 });
      noise({ dur: 0.45, f: 900, f2: 60, gain: 0.55, filter: 'lowpass' });
    },
    bigHit2: function () {
      noise({ dur: 0.05, f: 4200, q: 0.4, gain: 0.6 });
      tone({ type: 'sine', f: 140, f2: 28, dur: 0.7, gain: 0.6, rev: 0.4 });
      tone({ type: 'sawtooth', f: 90, f2: 30, dur: 0.35, gain: 0.16 });
      noise({ dur: 0.8, f: 700, f2: 40, gain: 0.6, filter: 'lowpass' });
      tone({ type: 'sine', f: 55, f2: 24, dur: 0.9, gain: 0.45, at: 0.06 });
      tone({ type: 'triangle', f: 1760, f2: 440, dur: 0.3, gain: 0.07, at: 0.02 });
    },
    kill: function () { noise({ dur: 0.2, f: 2600, f2: 260, gain: 0.36 }); tone({ type: 'square', f: 440, f2: 110, dur: 0.22, gain: 0.12 }); chord('sine', [988, 1319], 0.04, 0.22, 0.1); },
    bossDie: function () {
      tone({ type: 'sine', f: 90, f2: 24, dur: 1.4, gain: 0.6 });
      noise({ dur: 1.6, f: 1200, f2: 50, gain: 0.5, filter: 'lowpass' });
      chord('sawtooth', [330, 262, 196, 131], 0.16, 0.6, 0.08);
      noise({ dur: 0.06, f: 5000, q: 0.4, gain: 0.5 });
    },
    ultCharge: function () { tone({ type: 'sawtooth', f: 110, f2: 880, dur: 0.55, gain: 0.12 }); noise({ dur: 0.55, f: 300, f2: 5000, q: 2, gain: 0.22 }); },
    ultRelease: function () { noise({ dur: 0.09, f: 6000, q: 0.4, gain: 0.45 }); tone({ type: 'sine', f: 1760, f2: 220, dur: 0.3, gain: 0.18 }); },
    shatter: function () { noise({ dur: 0.26, f: 7000, f2: 1800, q: 3, gain: 0.3 }); chord('sine', [2637, 3136], 0.02, 0.15, 0.08); },
    windup: function () { tone({ type: 'triangle', f: 160, f2: 300, dur: 0.24, gain: 0.12 }); noise({ dur: 0.2, f: 300, f2: 900, gain: 0.08 }); },
    enemyAtk: function () { noise({ dur: 0.1, f: 400, f2: 1400, gain: 0.2 }); },
    enemyBuf: function () { tone({ type: 'sawtooth', f: 98, f2: 147, dur: 0.24, gain: 0.14 }); },
    energy: function () { tone({ type: 'sine', f: 880, f2: 1320, dur: 0.14, gain: 0.18 }); },
    turnEnd: function () { tone({ type: 'triangle', f: 330, f2: 220, dur: 0.16, gain: 0.2 }); },
    turnStart: function () { chord('triangle', [294, 440], 0.08, 0.2, 0.16); },
    enemyTurn: function () { chord('sawtooth', [147, 110], 0.1, 0.24, 0.1); },
    battleStart: function () { noise({ dur: 0.3, f: 200, f2: 60, gain: 0.4, filter: 'lowpass' }); chord('sawtooth', [147, 175, 220], 0.09, 0.3, 0.09); },
    win: function () { chord('triangle', [523, 659, 784, 1047], 0.09, 0.3, 0.17); },
    victory: function () { chord('triangle', [392, 523, 659, 784, 1047, 1319], 0.13, 0.6, 0.17); chord('sine', [196, 262, 330], 0.26, 1.0, 0.14); },
    // --- 探索 (ui-explore.js から呼ばれる) ---
    bump: function () { tone({ type: 'square', f: 110, f2: 70, dur: 0.06, gain: 0.14 }); noise({ dur: 0.05, f: 400, gain: 0.2, filter: 'lowpass' }); },
    chestOpen: function () { noise({ dur: 0.12, f: 700, f2: 300, gain: 0.25, filter: 'lowpass' }); chord('square', [784, 988, 1175, 1568], 0.06, 0.16, 0.07, 0.2); },
    door: function () { noise({ dur: 0.35, f: 260, f2: 90, gain: 0.35, filter: 'lowpass' }); tone({ type: 'square', f: 82, f2: 62, dur: 0.3, gain: 0.12 }); tone({ type: 'triangle', f: 1200, dur: 0.05, gain: 0.08, at: 0.3 }); },
    alert: function () { tone({ type: 'square', f: 880, dur: 0.07, gain: 0.12 }); tone({ type: 'square', f: 1320, dur: 0.12, gain: 0.12, at: 0.08 }); },
    stairs: function () { [392, 330, 262, 196].forEach(function (f, i) { noise({ dur: 0.08, f: 300, gain: 0.22, filter: 'lowpass', at: i * 0.11 }); tone({ type: 'triangle', f: f, dur: 0.1, gain: 0.12, at: i * 0.11 }); }); },
    spring: function () { chord('sine', [523, 659, 784, 1047, 1319], 0.08, 0.5, 0.12, 0.5); noise({ dur: 0.5, f: 3000, f2: 6000, q: 2, gain: 0.06 }); },
    gate: function () { for (let i = 0; i < 6; i++) tone({ type: 'square', f: 140 + (i % 2) * 20, dur: 0.05, gain: 0.08, at: i * 0.07 }); noise({ dur: 0.5, f: 200, f2: 80, gain: 0.3, filter: 'lowpass', at: 0.1 }); },
    encounter: function () {
      // 敵に触れた瞬間: 鋭い上昇音 + 低い一撃 (戦闘へ切り替わる合図)
      tone({ type: 'sawtooth', f: 220, f2: 1760, dur: 0.22, gain: 0.12 });
      noise({ dur: 0.25, f: 800, f2: 6000, q: 1.5, gain: 0.22 });
      tone({ type: 'sine', f: 110, f2: 40, dur: 0.4, gain: 0.4, at: 0.2, rev: 0.4 });
    },
    slide: function () { noise({ dur: 0.18, f: 5000, f2: 2500, q: 3, gain: 0.12 }); },
    // --- 弱点・ブレイク・コンボ・乱舞 ---
    weak: function () {
      noise({ dur: 0.04, f: 5000, q: 0.5, gain: 0.45 });
      tone({ type: 'square', f: 1320, f2: 1760, dur: 0.09, gain: 0.1 });
      tone({ type: 'square', f: 1760, f2: 2349, dur: 0.12, gain: 0.08, at: 0.06, rev: 0.25 });
    },
    resist: function () { tone({ type: 'triangle', f: 330, f2: 300, dur: 0.12, gain: 0.18 }); noise({ dur: 0.08, f: 1400, q: 5, gain: 0.18 }); },
    shieldCrack: function () { noise({ dur: 0.12, f: 6000, f2: 2500, q: 4, gain: 0.32 }); tone({ type: 'square', f: 2093, f2: 1046, dur: 0.08, gain: 0.08 }); },
    break: function () {
      noise({ dur: 0.05, f: 6000, q: 0.4, gain: 0.6 });
      noise({ dur: 0.45, f: 7000, f2: 900, q: 1.2, gain: 0.4, rev: 0.5 });
      tone({ type: 'sine', f: 160, f2: 36, dur: 0.6, gain: 0.55, rev: 0.4 });
      chord('square', [523, 659, 784], 0.035, 0.18, 0.07, 0.35);
    },
    oneMore: function () { chord('square', [659, 880, 1175, 1568], 0.055, 0.14, 0.09, 0.35); tone({ type: 'triangle', f: 440, f2: 1760, dur: 0.24, gain: 0.12 }); },
    comboTick: function (n) {
      // コンボが積み上がるほど高く (半音ずつ、上限あり)
      const k = Math.min(Number(n) || 1, 24), f = 523 * Math.pow(2, k / 12);
      tone({ type: 'square', f: f, dur: 0.06, gain: 0.07 });
      tone({ type: 'triangle', f: f * 2, dur: 0.05, gain: 0.05, at: 0.02 });
    },
    reveal: function () { chord('sine', [1175, 1568], 0.05, 0.18, 0.12, 0.3); },
    recover: function () { tone({ type: 'triangle', f: 196, f2: 392, dur: 0.24, gain: 0.14 }); noise({ dur: 0.12, f: 2000, gain: 0.1 }); },
    alloutCharge: function () {
      tone({ type: 'sawtooth', f: 82, f2: 660, dur: 0.7, gain: 0.12 });
      noise({ dur: 0.7, f: 200, f2: 4000, q: 2, gain: 0.2 });
      for (let i = 0; i < 4; i++) noise({ dur: 0.05, f: 3000, q: 1, gain: 0.15, at: 0.45 + i * 0.06 });
    },
    allout: function () {
      noise({ dur: 0.06, f: 5000, q: 0.4, gain: 0.6 });
      tone({ type: 'sine', f: 130, f2: 26, dur: 1.0, gain: 0.6, rev: 0.5 });
      noise({ dur: 1.0, f: 900, f2: 40, gain: 0.55, filter: 'lowpass', rev: 0.4 });
      chord('sawtooth', [262, 330, 392, 523], 0.04, 0.5, 0.06, 0.5);
    },
    slash: function () { noise({ dur: 0.09, f: 2500, f2: 7000, q: 1.2, gain: 0.3 }); },
    defeat: function () { chord('sawtooth', [220, 196, 165, 110], 0.24, 0.7, 0.1); noise({ dur: 1.2, f: 300, f2: 50, gain: 0.2, filter: 'lowpass' }); }
  };
  const PLAY_BY_EL = { fire: 'playFire', ice: 'playIce', storm: 'playStorm', shadow: 'playShadow', n: 'playN' };

  const Sfx = G.Sfx = {
    supported: !!AC,
    /** 効果音を鳴らす。未知の名前・無音環境では何もしない */
    play: function (name, arg) {
      const fn = SOUNDS[name];
      if (!fn || muted || volume <= 0 || !ensure() || ctx.state !== 'running') return;
      const now = ctx.currentTime * 1000, pr = PRIORITY[name] || 1;
      if (lastAt[name] && now - lastAt[name] < MIN_GAP_MS) return;
      if (pr === 1 && now < duckUntil) return;
      if (pr >= 3) duckUntil = now + DUCK_MS;
      lastAt[name] = now;
      try { fn(arg); } catch (e) { /* 発音失敗はゲーム進行に影響させない (音だけ欠ける) */ }
    },
    /** カード使用音 (属性ごとに音色が違う) */
    playCard: function (el) { Sfx.play(PLAY_BY_EL[el] || 'playN'); },
    setVolume: function (v) {
      volume = Math.min(1, Math.max(0, Number(v) || 0));
      if (master) master.gain.value = muted ? 0 : volume * MASTER_SCALE;
    },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : volume * MASTER_SCALE;
    },
    /** 最初のユーザー操作で呼ぶ (自動再生制限の解除) */
    unlock: function () {
      // iOS: マナーモード(消音スイッチ)でも効果音を鳴らす。Safari 17+ は audioSession、古い端末は無音<audio>の再生で同じ効果
      try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }
      if (!ensure()) return;
      if (!silentTried && !(navigator.audioSession)) playSilentTag();
      if (ctx.state !== 'running') ctx.resume().catch(function () { /* 次の操作で再挑戦 */ });
      // 無音でも空バッファを1つ鳴らすと iOS の古い WebKit で出力が開く
      try { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(ctx.destination); b.start(0); } catch (e) { /* 無視 */ }
    },
    /** 状態確認用 (設定画面・テスト) */
    state: function () { return ctx ? ctx.state : (AC ? 'uninit' : 'unsupported'); },
    names: function () { return Object.keys(SOUNDS); }
  };
})(globalThis.G);
