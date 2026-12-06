/* bgm.js — WebAudio で鳴らす自作チップチューン BGM (音声ファイルなし・file:// でも動く)。
   曲はトラッカー風の小さなデータ (コード進行・旋律文字列・伴奏パターン) で持ち、
   AudioContext.currentTime を基準にした先読みスケジューラで1音ずつオシレーターを作って鳴らす。
   公開: G.Bgm.play(name) / stop(fadeMs) / setVolume(0..1) / setMuted(bool) / unlock() / current() / tracks()
   検証用: G.Bgm._compile(name) / _info(name) / _renderOffline(name, seconds)
   すべて自作曲。全曲で共有する主題 (5-1-2-3…5 | 4-3-2-♭7-1) をタイトル・地下1階・戦闘で編曲して使う。 */
(function (G) {
  'use strict';
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext || null;
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext || null;

  // ---- 定数 ----
  const TICK_MS = 25;          // スケジューラの起床間隔
  const AHEAD = 0.15;          // 何秒先まで予約するか
  const FADE = 0.4;            // 曲の切り替え (クロスフェード) 秒
  const MASTER_SCALE = 0.2;    // 全体の頭打ち (既定音量0.5で効果音よりはっきり小さく。上げると全曲が大きくなる)
  const NOTE_RE = /^([A-G])([#b]?)(-?\d)$/;
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // コードの種類 → 根音からの半音 (長い名前を先に照合する)
  const QUAL = [
    ['maj7', [0, 4, 7, 11]], ['m7b5', [0, 3, 6, 10]], ['madd9', [0, 3, 7, 14]], ['7sus4', [0, 5, 7, 10]],
    ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['add9', [0, 4, 7, 14]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]],
    ['m9', [0, 3, 7, 10, 14]], ['m7', [0, 3, 7, 10]], ['m6', [0, 3, 7, 9]], ['6', [0, 4, 7, 9]],
    ['7', [0, 4, 7, 10]], ['m', [0, 3, 7]], ['', [0, 4, 7]]
  ];

  // ---- 音色 (エンベロープ: a=立ち上がり d=減衰 s=持続レベル(比) r=余韻, per=打楽器的に減衰しきる) ----
  const PRESETS = {
    lead: { w: 'p25', a: 0.008, d: 0.14, s: 0.62, r: 0.07, vib: 14, echo: true },
    sq: { w: 'p50', a: 0.006, d: 0.12, s: 0.55, r: 0.06, vib: 10, echo: true },
    soft: { w: 'triangle', a: 0.03, d: 0.3, s: 0.75, r: 0.18, vib: 9, echo: true },
    arp: { w: 'p12', a: 0.003, d: 0.11, s: 0.18, r: 0.04 },
    bell: { bell: true, a: 0.004, d: 1.1, echo: true },
    bass: { w: 'triangle', a: 0.006, d: 0.12, s: 0.85, r: 0.05 },
    saw: { w: 'sawtooth', lp: 620, a: 0.005, d: 0.09, s: 0.5, r: 0.04 }
  };

  // ======================= 曲データ =======================
  // chords: 小節を | で区切る。1小節に複数書くと等分。 lead: 「音名オクターブ:16分音符の数」(r=休符、長さ省略で直前と同じ)
  // 伴奏パターン (1文字=16分音符): bass … R=根音 3/5/7=コードの3度/5度/7度 8=1オクターブ上 .=伸ばす -=休み
  //                                 arp  … 数字=窓の中に並べたコード構成音の番号 (超えると上のオクターブ)
  // drums: k=キック s=スネア h=ハット o=オープンハット t=タム c=シンバル (x=通常 X=強)
  // sec: 小節範囲ごとの上書き。fill は「ループ先頭から数えて8小節ごとの最後の小節」で使うおかず。
  const TRACKS = {
    // タイトル: ニ長調 84BPM。主題を長調で歌う穏やかな序曲。鐘のアルペジオ + 弦パッド
    title: {
      bpm: 84, spb: 16, key: 'D major', loop: 0, echo: 0.26,
      chords: 'D | Bm | Gmaj7 | A | D | Bm7 | Em7 | A | G | A7 | F#m | Bm | G | Em | Gmaj7 | A7',
      lead: 'A4:2 D5:2 E5:2 F#5:6 A5:4 | G5:2 F#5:2 E5:2 C#5:2 D5:8 | B4:2 D5:2 G5:4 F#5:2 E5:2 D5:4 | E5:6 C#5:2 A4:8 |' +
        'A4:2 D5:2 E5:2 F#5:6 B5:4 | A5:4 F#5:2 D5:2 B4:8 | G5:4 F#5:2 E5:2 D5:4 E5:4 | C#5:4 E5:4 A5:8 |' +
        'B5:6 A5:2 G5:4 D5:4 | E5:6 F#5:2 G5:4 A5:4 | F#5:6 E5:2 C#5:4 A4:4 | B4:4 D5:4 F#5:8 |' +
        'G5:6 F#5:2 E5:4 D5:4 | E5:2 F#5:2 G5:4 B5:8 | G5:4 F#5:4 E5:4 D5:4 | C#5:4 E5:4 A4:8',
      v: { lead: ['soft', 0.17], arp: ['bell', 0.035], bass: ['bass', 0.2], pad: 0.05 },
      bass: 'R.......5.......', arp: '0121312101213121', arpLow: 62, padLow: 54,
      sec: [{ from: 0, to: 1, arp: '0-------2-------' }]
    },
    // 地下1階: イ短調 112BPM。松明の石回廊。主題そのまま + ドリア風 D/F# で冒険感、E7 で謎めかせる
    b1: {
      bpm: 112, spb: 16, key: 'A minor (dorian color)', loop: 0, echo: 0.2,
      chords: 'Am | G | D/F# | Fadd9 | Am | G | F | E | F | G | Em | Am | Dm | F | Esus4 | E7',
      lead: 'E4:2 A4:2 B4:2 C5:6 E5:4 | D5:2 C5:2 B4:4 G4:8 | A4:2 D5:2 E5:2 F#5:6 A5:4 | G5:2 F5:2 E5:2 C5:2 A4:8 |' +
        'A5:4 G5:2 E5:2 C5:4 E5:4 | D5:6 B4:2 G4:4 B4:4 | C5:2 D5:2 E5:4 F5:4 A5:4 | G#5:4 B4:4 E5:8 |' +
        'A5:6 G5:2 F5:4 C5:4 | B4:6 D5:2 G5:8 | G5:4 E5:4 B4:4 E5:4 | A5:8 E5:4 C5:4 |' +
        'D5:2 E5:2 F5:4 A5:4 F5:4 | C6:6 A5:2 F5:4 A5:4 | A5:6 E5:2 B4:8 | G#4:4 B4:4 D5:4 E5:4',
      v: { lead: ['lead', 0.12], arp: ['arp', 0.05], bass: ['bass', 0.22], pad: 0.035, drum: 0.5 },
      bass: 'R...R.5.8...5.R.', arp: '0.1.2.1.3.2.1.2.', arpLow: 64, padLow: 52,
      drums: { k: 'x.......x.x.....', s: '....x.......x...', h: '..x...x...x...x.' },
      fill: { k: 'x.......x.x.....', s: '....x.......x.xx', h: '..x...x...x.....' }
    },
    // 凍った水路: ホ短調 3/4拍子 80BPM。鐘の旋律と澄んだ和音 (add9・maj7)。打楽器なし
    b2: {
      bpm: 80, spb: 12, key: 'E minor (3/4)', loop: 0, echo: 0.36,
      chords: 'Emadd9 | Cmaj7 | Am7 | B7 | Em | Cmaj7 | G | D | Cmaj7 | Bm7 | Am7 | Em | Cmaj7 | Am7 | Bsus4 | B',
      lead: 'B4:4 E5:4 F#5:4 | G5:8 B5:4 | A5:6 G5:2 E5:4 | F#5:8 D#5:4 |' +
        'E5:4 G5:4 B5:4 | B5:8 A5:2 G5:2 | G5:6 A5:2 B5:4 | A5:12 |' +
        'E6:6 D6:2 B5:4 | D6:8 A5:4 | C6:6 B5:2 A5:4 | G5:8 E5:4 |' +
        'E5:4 G5:4 B5:4 | A5:4 C6:4 E6:4 | E6:6 B5:6 | D#6:8 B5:4',
      v: { lead: ['bell', 0.16], arp: ['bell', 0.03], bass: ['bass', 0.2], pad: 0.05 },
      bass: 'R.....5.....', arp: '0.1.2.3.4.2.', arpLow: 64, padLow: 55
    },
    // 深淵: ハ短調 (フリギア風の D♭) 72BPM。心音のキック、低いのこぎり波の刻み、まばらな旋律
    b3: {
      bpm: 72, spb: 16, key: 'C minor (phrygian bII)', loop: 0, echo: 0.32,
      chords: 'Cm | Db | Cm | G | Abmaj7 | Db | Fm | G | Cm | Db | Bbm | Cm | Ab | Fm | Db | G',
      lead: 'r:8 G4:8 | Ab4:12 G4:4 | r:4 C5:4 Eb5:8 | D5:12 B4:4 |' +
        'C5:8 G4:8 | F4:8 Ab4:8 | Ab4:8 C5:8 | B4:16 |' +
        'r:8 G5:8 | Ab5:8 F5:8 | F5:12 Db5:4 | Eb5:8 C5:8 |' +
        'C5:8 Eb5:8 | Ab4:8 F4:8 | F4:4 Ab4:4 Db5:8 | D5:8 B4:8',
      v: { lead: ['soft', 0.15], arp: ['bell', 0.03], bass: ['saw', 0.1], pad: 0.045, drum: 0.45 },
      bass: 'R.-.R.-.R.-.R.-.', arp: '--------4-----3-', arpLow: 67, padLow: 48, bassLow: 36,
      drums: { k: 'x..x............' }
    },
    // 戦闘: ホ短調 158BPM。2小節の前奏のあとループ。主題を8分・16分で刻んで疾走させる
    battle: {
      bpm: 158, spb: 16, key: 'E minor', loop: 2, echo: 0.1,
      chords: 'Em | B7 | Em | Am7 | D | Em | Em | C | Am | B | Cmaj7 | D7 | Bm | Em | Am | Cmaj7 | D7 | B7',
      lead: 'r:16 | r:8 B4:2 D#5:2 F#5:2 A5:2 |' +
        'B4:2 E5:2 F#5:2 G5:4 B5:2 r:2 B5:2 | A5:2 G5:2 F#5:2 D5:2 E5:6 r:2 | A4:2 D5:2 E5:2 F#5:4 A5:2 r:2 A5:2 | G5:2 F#5:2 E5:2 B4:2 E5:8 |' +
        'G5:3 F#5:3 E5:2 G5:3 A5:3 B5:2 | C6:4 B5:2 G5:2 E5:4 G5:4 | A5:3 G5:3 E5:2 C5:4 E5:4 | D#5:4 F#5:4 B5:6 r:2 |' +
        'E5:2 G5:2 C6:4 B5:2 G5:2 E5:4 | F#5:2 A5:2 D6:4 C6:2 A5:2 F#5:4 | D6:6 B5:2 F#5:4 D5:4 | E5:2 F#5:2 G5:2 B5:2 E6:8 |' +
        'E6:3 D6:3 C6:2 A5:4 C6:4 | B5:3 A5:3 G5:2 E5:4 G5:4 | F#5:4 A5:4 C6:4 D6:4 | D#6:4 B5:4 A5:4 F#5:4',
      v: { lead: ['lead', 0.11], lead2: ['sq', 0.045, -12], arp: ['arp', 0.04], bass: ['bass', 0.24], pad: 0.03, drum: 0.6 },
      bass: 'R.8.R.8.R.8.5.8.', arp: '0121012101210121', arpLow: 60, padLow: 52,
      drums: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      fill: { k: 'x.....x.x.......', s: '....x...x.x.XxXX', h: 'x.x.x.x.........' },
      sec: [
        { from: 0, to: 0, arp: '----------------', drums: { k: 'x...x...x...x...', s: '................', h: '..x...x...x...x.' } },
        { from: 1, to: 1, drums: { k: 'x...x...x...x...', s: '........x.x.XXXX', h: '................' } },
        { from: 2, to: 2, drums: { c: 'X...............' } },
        { from: 10, to: 10, drums: { c: 'x...............' } }
      ]
    },
    // ボス: ニ短調 168BPM。のこぎり波の16分刻みと、♭II (E♭) で劇的に高まる
    boss: {
      bpm: 168, spb: 16, key: 'D minor', loop: 2, echo: 0.08,
      chords: 'Dm | A | Dm | Bb6 | C | Dm | Dm | Bb | Gm | A | Bb | C | Am | Dm | Gm | Eb | A | A7',
      lead: 'r:16 | r:12 A4:2 C#5:2 |' +
        'D5:6 A4:2 D5:2 E5:2 F5:4 | G5:6 F5:2 D5:4 Bb4:4 | C5:6 E5:2 G5:4 C6:4 | A5:12 r:4 |' +
        'D6:4 C6:2 A5:2 F5:4 A5:4 | Bb5:6 A5:2 F5:4 D5:4 | G5:4 Bb5:4 D6:4 C6:2 Bb5:2 | A5:4 C#6:4 E6:8 |' +
        'F5:4 D5:2 F5:2 Bb5:8 | G5:4 E5:2 G5:2 C6:8 | C6:4 B5:2 A5:2 E5:8 | F5:4 E5:2 D5:2 A5:8 |' +
        'Bb5:6 A5:2 G5:4 D5:4 | G5:6 Bb5:2 Eb6:8 | C#6:6 B5:2 A5:4 E5:4 | G5:4 E5:4 C#5:4 A4:4',
      v: { lead: ['sq', 0.1], lead2: ['lead', 0.04, -12], arp: ['arp', 0.035], bass: ['bass', 0.2], bass2: ['saw', 0.07], pad: 0.035, drum: 0.65 },
      bass: 'R.......R.......', bass2: 'R.RRR.RRR.RRR.R8', arp: '0.1.2.1.0.1.2.1.', arpLow: 62, padLow: 50,
      drums: { k: 'x.x...x.x.x...x.', s: '....x.......x..x', h: 'x.xxx.xxx.xxx.xx' },
      fill: { k: 'x.x...x.........', s: '....x.......XXXX', t: '........x.x.....', h: 'x.xxx.xx........' },
      sec: [
        { from: 0, to: 0, arp: '----------------', drums: { k: 'x...x...x...x...', s: '................', h: 'x.x.x.x.x.x.x.x.' } },
        { from: 1, to: 1, drums: { k: 'x...x...x...x...', s: '................', t: 'x...x...x.x.XxXx', h: '................' } },
        { from: 2, to: 2, drums: { c: 'X...............' } },
        { from: 10, to: 10, drums: { c: 'x...............' } }
      ]
    },
    // 勝利: ハ長調 128BPM。3小節のファンファーレは1回だけ、その後は穏やかな結果画面の曲をループ
    victory: {
      bpm: 128, spb: 16, key: 'C major', loop: 3, echo: 0.16,
      chords: 'C | F | G C | C | Am | Fmaj7 | G | C | Em | F | G7 | Am | Em | F | C | Dm7 | Em7 | F | G7',
      lead: 'G4:2 C5:2 E5:2 G5:4 E5:2 G5:4 | A5:4 F5:2 A5:2 C6:8 | B5:2 G5:2 D6:4 C6:8 |' +
        'E5:8 D5:4 C5:4 | A4:8 C5:4 E5:4 | F5:8 E5:4 C5:4 | D5:12 r:4 |' +
        'E5:8 G5:4 E5:4 | G5:4 E5:4 B4:8 | C5:4 A4:4 F5:4 A5:4 | G5:8 F5:4 D5:4 |' +
        'C5:4 E5:4 A5:8 | G5:4 B5:4 E5:8 | A5:6 G5:2 F5:4 C5:4 | E5:8 G5:4 C6:4 |' +
        'C6:4 A5:4 F5:4 D5:4 | B4:4 D5:4 G5:8 | A5:6 G5:2 F5:4 A5:4 | G5:4 B4:4 D5:4 F5:4',
      v: { lead: ['soft', 0.15], arp: ['bell', 0.03], bass: ['bass', 0.2], pad: 0.04, drum: 0.55 },
      bass: 'R.......5.......', arp: '0-1-2-1-0-1-2-3-', arpLow: 64, padLow: 55,
      sec: [{
        from: 0, to: 2, v: { lead: ['sq', 0.12], lead2: ['lead', 0.05, -12] }, bass: 'R.-.R.-.R.-.R.-.', arp: '0123012301230123',
        drums: { k: 'x.......x.......', s: '....x...x...xxxx', c: 'x...............' }
      }]
    },
    // 全滅: イ短調 66BPM。5小節の沈んだ一節で終わる (ループしない)
    gameover: {
      bpm: 66, spb: 16, key: 'A minor', loop: -1, echo: 0.3,
      chords: 'Am | Fmaj7 | Dm | Esus4 E | Am',
      lead: 'E5:6 D5:2 C5:8 | A4:4 C5:4 E5:8 | F5:6 E5:2 D5:8 | B4:8 G#4:8 | A4:16',
      v: { lead: ['soft', 0.16], bass: ['bass', 0.2], pad: 0.05 },
      bass: 'R...............', arp: '', padLow: 52
    }
  };

  // ======================= 曲データの変換 (純粋関数・Node でも動く) =======================
  function noteToMidi(s) {
    const m = NOTE_RE.exec(s);
    if (!m) return null;
    let pc = PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 12 * (Number(m[3]) + 1) + pc;
  }
  function pcOf(s) { const m = /^([A-G])([#b]?)/.exec(s); return m ? (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12 : null; }

  /** "F#m7/E" → {root, bass, iv:[半音...]} */
  function parseChord(sym) {
    const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym);
    if (!m) return null;
    const q = QUAL.find(function (e) { return e[0] === m[2]; });
    if (!q) return null;
    const root = pcOf(m[1]);
    return { sym: sym, root: root, bass: m[3] ? pcOf(m[3]) : root, iv: q[1] };
  }
  /** pc を [low, low+12) の範囲に置く */
  function place(pc, low) { return low + ((pc - low) % 12 + 12) % 12; }
  /** コード構成音を窓の中に並べる (転回で滑らかな声部進行になる)。5音以上なら5度を省く */
  function voicing(ch, low, max) {
    let iv = ch.iv;
    if (iv.length > max) iv = iv.filter(function (x) { return x !== 7; });
    return iv.map(function (x) { return place(ch.root + x, low); }).sort(function (a, b) { return a - b; });
  }

  function parseMelody(str, spb, errs, label) {
    const bars = str.split('|');
    let len = 2;
    return bars.map(function (bar, bi) {
      const notes = [];
      let pos = 0;
      bar.trim().split(/\s+/).filter(Boolean).forEach(function (tok) {
        const parts = tok.split(':');
        if (parts[1]) len = Number(parts[1]);
        const m = parts[0] === 'r' ? null : noteToMidi(parts[0]);
        if (parts[0] !== 'r' && m === null) errs.push(label + ' bar ' + bi + ': bad note ' + tok);
        if (m !== null) notes.push({ s: pos, m: m, d: len });
        pos += len;
      });
      if (pos !== spb) errs.push(label + ' bar ' + bi + ': ' + pos + '/' + spb + ' steps');
      return notes;
    });
  }

  /** パターン文字列 → [{s, c, d}] (.で伸ばす、-で止める) */
  function parsePattern(pat, spb) {
    const out = [];
    if (!pat) return out;
    for (let i = 0; i < spb; i++) {
      const c = pat[i];
      if (!c || c === '.' || c === '-') continue;
      let d = 1;
      while (i + d < spb && pat[i + d] === '.') d++;
      out.push({ s: i, c: c, d: d });
    }
    return out;
  }

  function settingsFor(tr, bar) {
    const s = { bass: tr.bass, bass2: tr.bass2, arp: tr.arp, drums: tr.drums || {}, v: tr.v, fill: tr.fill };
    (tr.sec || []).forEach(function (o) {
      if (bar < o.from || bar > o.to) return;
      ['bass', 'bass2', 'arp'].forEach(function (k) { if (o[k] !== undefined) s[k] = o[k]; });
      if (o.drums) s.drums = Object.assign({}, s.drums, o.drums);
      if (o.v) s.v = Object.assign({}, s.v, o.v);
      s.noFill = true;
    });
    return s;
  }

  const DRUM_ROWS = { k: 'kick', s: 'snare', h: 'hat', o: 'ohat', t: 'tom', c: 'crash' };
  const cache = {};

  /** 曲データ → 16分音符ごとのイベント列 (ライブ再生とオフライン描画で同じものを使う) */
  function compile(name) {
    if (cache[name]) return cache[name];
    const tr = TRACKS[name];
    if (!tr) return null;
    const spb = tr.spb, errs = [];
    const chordBars = tr.chords.split('|').map(function (b) { return b.trim().split(/\s+/); });
    const nBars = chordBars.length;
    const mel = parseMelody(tr.lead, spb, errs, name + '.lead');
    if (mel.length !== nBars) errs.push(name + ': lead has ' + mel.length + ' bars, chords ' + nBars);
    const ev = [];
    for (let i = 0; i < nBars * spb; i++) ev.push([]);
    const loopBar = tr.loop >= 0 ? tr.loop : -1;

    for (let b = 0; b < nBars; b++) {
      const st = settingsFor(tr, b), v = st.v, base = b * spb;
      const syms = chordBars[b], span = spb / syms.length;
      const chords = syms.map(function (sym) {
        const c = parseChord(sym);
        if (!c) errs.push(name + ' bar ' + b + ': bad chord ' + sym);
        return c || parseChord('C');
      });
      const chordAt = function (s) { return chords[Math.min(chords.length - 1, Math.floor(s / span))]; };
      // パッド (コードごと)
      if (v.pad) chords.forEach(function (c, i) {
        ev[base + i * span].push({ k: 'pad', m: voicing(c, tr.padLow || 52, 4), d: span, g: v.pad });
      });
      // ベース
      [['bass', st.bass], ['bass2', st.bass2]].forEach(function (pair) {
        const vc = v[pair[0]];
        if (!vc || !pair[1]) return;
        parsePattern(pair[1], spb).forEach(function (n) {
          const c = chordAt(n.s), r = place(c.bass, tr.bassLow || 36);
          const iv = { R: 0, 8: 12, 3: c.iv[1], 5: c.iv[2], 7: c.iv[3] || 10 }[n.c];
          if (iv === undefined) { errs.push(name + ' bar ' + b + ': bad bass char ' + n.c); return; }
          const off = n.c === 'R' || n.c === '8' ? iv : ((c.root + iv - c.bass) % 12 + 12) % 12;
          ev[base + n.s].push({ k: 'tone', p: vc[0], m: r + off, d: n.d, g: vc[1] });
        });
      });
      // アルペジオ
      if (v.arp && st.arp) parsePattern(st.arp, spb).forEach(function (n) {
        const tones = voicing(chordAt(n.s), tr.arpLow || 64, 4), i = Number(n.c);
        if (isNaN(i)) { errs.push(name + ' bar ' + b + ': bad arp char ' + n.c); return; }
        const m = tones[i % tones.length] + 12 * Math.floor(i / tones.length);
        ev[base + n.s].push({ k: 'tone', p: v.arp[0], m: m, d: n.d, g: v.arp[1] });
      });
      // 旋律 (+ 1オクターブ下の重ね)
      (mel[b] || []).forEach(function (n) {
        ev[base + n.s].push({ k: 'tone', p: v.lead[0], m: n.m, d: n.d, g: v.lead[1] });
        if (v.lead2) ev[base + n.s].push({ k: 'tone', p: v.lead2[0], m: n.m + (v.lead2[2] || 0), d: n.d, g: v.lead2[1], det: 6 });
      });
      // ドラム (ループ先頭から数えて8小節目ごとにおかず)
      const rel = b - Math.max(0, loopBar);
      const useFill = st.fill && !st.noFill && rel >= 0 && (rel + 1) % 8 === 0;
      const rows = useFill ? st.fill : st.drums;
      Object.keys(rows || {}).forEach(function (row) {
        const kind = DRUM_ROWS[row], pat = rows[row];
        if (!kind) { errs.push(name + ': bad drum row ' + row); return; }
        for (let s = 0; s < spb; s++) {
          if (pat[s] === 'x' || pat[s] === 'X') ev[base + s].push({ k: kind, g: (v.drum || 0.5) * (pat[s] === 'X' ? 1.3 : 1) });
        }
      });
    }
    const out = {
      name: name, bpm: tr.bpm, spb: spb, key: tr.key, bars: nBars, loopBar: loopBar,
      stepDur: 60 / tr.bpm / 4, total: nBars * spb, loopStep: loopBar >= 0 ? loopBar * spb : -1,
      echo: tr.echo || 0, events: ev, errors: errs, chords: tr.chords
    };
    cache[name] = out;
    return out;
  }

  // ======================= 音作り =======================
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /** パルス波 (デューティ比 d) を倍音の和で作る */
  function pulseWave(ctx, duty) {
    const n = 40, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return ctx.createPeriodicWave(re, im);
  }

  function buildMixer(ctx, level) {
    const mix = { ctx: ctx };
    mix.master = ctx.createGain();
    mix.master.gain.value = level;
    mix.comp = ctx.createDynamicsCompressor();
    mix.comp.threshold.value = -16; mix.comp.knee.value = 8; mix.comp.ratio.value = 5;
    mix.comp.attack.value = 0.004; mix.comp.release.value = 0.25;
    mix.comp.connect(mix.master); mix.master.connect(ctx.destination);
    mix.waves = { p12: pulseWave(ctx, 0.125), p25: pulseWave(ctx, 0.25), p50: pulseWave(ctx, 0.5) };
    const len = ctx.sampleRate;
    mix.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = mix.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return mix;
  }

  /** 音量エンベロープ (クリックが出ないよう 0 から始めて 0 で終える)。戻り値は停止時刻 */
  function envelope(prm, t, dur, peak, P) {
    prm.setValueAtTime(0, t);
    prm.linearRampToValueAtTime(peak, t + P.a);
    if (P.per) {
      prm.exponentialRampToValueAtTime(0.0001, t + P.a + P.d);
      prm.linearRampToValueAtTime(0, t + P.a + P.d + 0.01);
      return t + P.a + P.d + 0.03;
    }
    const end = t + Math.max(dur, P.a + 0.01), s = peak * P.s, dEnd = t + P.a + P.d;
    if (dEnd < end) { prm.linearRampToValueAtTime(s, dEnd); prm.linearRampToValueAtTime(s, end); }
    else prm.linearRampToValueAtTime(peak + (s - peak) * (end - t - P.a) / P.d, end);
    prm.linearRampToValueAtTime(0, end + P.r);
    return end + P.r + 0.02;
  }

  function cleanup(src, nodes) {
    src.onended = function () { nodes.forEach(function (n) { try { n.disconnect(); } catch (e) { /* 既に切断済み */ } }); };
  }

  function tone(p, e, t, dur) {
    const P = PRESETS[e.p] || PRESETS.lead, c = p.mix.ctx, f = mtof(e.m);
    const g = c.createGain();
    if (P.bell) return bell(p, f, t, e.g, g);
    const osc = c.createOscillator();
    if (p.mix.waves[P.w]) osc.setPeriodicWave(p.mix.waves[P.w]); else osc.type = P.w;
    osc.frequency.value = f;
    if (e.det) osc.detune.value = e.det;
    const stopAt = envelope(g.gain, t, dur, e.g, P);
    const nodes = [osc, g];
    let src = osc;
    if (P.lp) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = P.lp; lp.Q.value = 2; osc.connect(lp); src = lp; nodes.push(lp); }
    src.connect(g); g.connect(p.dry);
    if (P.echo && p.send) g.connect(p.send);
    if (P.vib && dur > 0.3) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 5.4;
      lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + 0.16);
      lg.gain.linearRampToValueAtTime(P.vib, t + Math.min(dur, 0.5));
      lfo.connect(lg); lg.connect(osc.detune);
      lfo.start(t); lfo.stop(stopAt); nodes.push(lfo, lg);
    }
    osc.start(t); osc.stop(stopAt);
    cleanup(osc, nodes);
  }

  /** 鐘: 正弦波の本体 + 4倍音の短い「チン」 */
  function bell(p, f, t, gain, g) {
    const c = p.mix.ctx, o1 = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain();
    o1.type = 'sine'; o2.type = 'sine';
    o1.frequency.value = f; o2.frequency.value = f * 4;
    const end = envelope(g.gain, t, 0, gain, { a: 0.004, d: 1.1, per: true });
    envelope(g2.gain, t, 0, gain * 0.35, { a: 0.002, d: 0.16, per: true });
    o1.connect(g); o2.connect(g2); g.connect(p.dry); g2.connect(p.dry);
    if (p.send) g.connect(p.send);
    o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
    cleanup(o1, [o1, o2, g, g2]);
  }

  /** パッド: のこぎり波2本を少しずらして重ね、ローパスで丸める */
  function pad(p, notes, t, dur, gain) {
    const c = p.mix.ctx, lp = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.4;
    const a = Math.min(0.3, dur * 0.4);
    const end = envelope(g.gain, t, dur, gain / notes.length, { a: a, d: 0.01, s: 1, r: 0.45 });
    const oscs = [];
    notes.forEach(function (m) {
      [-7, 7].forEach(function (cents) {
        const o = c.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = cents;
        o.connect(lp); o.start(t); o.stop(end); oscs.push(o);
      });
    });
    lp.connect(g); g.connect(p.dry);
    cleanup(oscs[0], oscs.concat([lp, g]));
  }

  function noiseHit(p, t, type, freq, q, dur, gain) {
    const c = p.mix.ctx, src = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    src.buffer = p.mix.noise;
    fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
    const end = envelope(g.gain, t, 0, gain, { a: 0.002, d: dur, per: true });
    src.connect(fl); fl.connect(g); g.connect(p.dry);
    src.start(t, Math.random() * 0.5); src.stop(end);
    cleanup(src, [src, fl, g]);
  }
  function pitchHit(p, t, f1, f2, dur, gain, type) {
    const c = p.mix.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const end = envelope(g.gain, t, 0, gain, { a: 0.002, d: dur, per: true });
    o.connect(g); g.connect(p.dry); o.start(t); o.stop(end);
    cleanup(o, [o, g]);
  }
  const DRUMS = {
    kick: function (p, t, g) { pitchHit(p, t, 150, 42, 0.2, g * 0.9); },
    snare: function (p, t, g) { noiseHit(p, t, 'bandpass', 1900, 0.7, 0.13, g * 0.55); pitchHit(p, t, 200, 140, 0.07, g * 0.25, 'triangle'); },
    hat: function (p, t, g) { noiseHit(p, t, 'highpass', 7500, 0.7, 0.035, g * 0.22); },
    ohat: function (p, t, g) { noiseHit(p, t, 'highpass', 7000, 0.7, 0.2, g * 0.2); },
    tom: function (p, t, g) { pitchHit(p, t, 190, 95, 0.18, g * 0.6); },
    crash: function (p, t, g) { noiseHit(p, t, 'highpass', 4200, 0.5, 1.1, g * 0.28); }
  };

  /** 1ステップ分のイベントを予約 */
  function scheduleStep(p, step, t) {
    const list = p.tr.events[step], sd = p.tr.stepDur;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.k === 'tone') tone(p, e, t, e.d * sd * 0.94);
      else if (e.k === 'pad') pad(p, e.m, t, e.d * sd, e.g);
      else if (DRUMS[e.k]) DRUMS[e.k](p, t, e.g);
    }
  }

  /** 1曲分の再生器 (出力ゲイン + エコー)。クロスフェードは出力ゲインで行う */
  function makePlayer(mix, name, startAt, fadeIn) {
    const tr = compile(name), c = mix.ctx;
    const p = { name: name, tr: tr, mix: mix, step: 0, time: startAt, done: false, dead: false };
    p.out = c.createGain();
    p.out.gain.setValueAtTime(fadeIn > 0 ? 0 : 1, startAt);
    if (fadeIn > 0) p.out.gain.linearRampToValueAtTime(1, startAt + fadeIn);
    p.out.connect(mix.comp);
    p.dry = c.createGain(); p.dry.connect(p.out);
    if (tr.echo > 0) {
      p.send = c.createGain(); p.send.gain.value = tr.echo;
      p.delay = c.createDelay(1); p.delay.delayTime.value = Math.min(0.9, tr.stepDur * 3);
      const fb = c.createGain(), lp = c.createBiquadFilter();
      fb.gain.value = 0.33; lp.type = 'lowpass'; lp.frequency.value = 2600;
      p.send.connect(p.delay); p.delay.connect(lp); lp.connect(fb); fb.connect(p.delay); lp.connect(p.out);
      p.fx = [p.send, p.delay, fb, lp];
    }
    return p;
  }

  /** 次のステップへ進める (ループ・終端) */
  function advance(p) {
    p.time += p.tr.stepDur;
    p.step++;
    if (p.step >= p.tr.total) {
      if (p.tr.loopStep >= 0) p.step = p.tr.loopStep;
      else p.done = true;
    }
  }

  function killPlayer(p) {
    p.dead = true;
    [p.out, p.dry].concat(p.fx || []).forEach(function (n) { try { n.disconnect(); } catch (e) { /* 無視 */ } });
  }

  // ======================= ライブ再生 =======================
  let ctx = null, mix = null, timer = null;
  let volume = 0.5, muted = false, wanted = null, hidden = false, pausedByUs = false;
  let players = [];   // 先頭が現在の曲。フェードアウト中の曲も killAt まで残る

  function level() { return muted ? 0 : volume * MASTER_SCALE; }

  function ensure() {
    if (ctx || !AC) return !!ctx;
    try {
      ctx = new AC();
      mix = buildMixer(ctx, level());
      ctx.onstatechange = function () { if (ctx.state === 'running') startTimer(); };
    } catch (e) { ctx = null; mix = null; }
    return !!ctx;
  }

  function tick() {
    try {
      if (!ctx) return;
      const now = ctx.currentTime, silent = muted || volume <= 0;
      players = players.filter(function (p) {
        if (p.killAt !== undefined && now >= p.killAt) { killPlayer(p); return false; }
        return true;
      });
      players.forEach(function (p) {
        if (p.done || p.killAt !== undefined) return;
        if (p.time < now) p.time = now + 0.02;   // タイマーが遅れた: 拍の格子をずらして詰め込みを防ぐ
        while (!p.done && p.time < now + AHEAD) {
          if (!silent) scheduleStep(p, p.step, p.time);
          advance(p);
        }
      });
      if (!players.length) stopTimer();
    } catch (e) { /* 再生の失敗はゲーム進行に影響させない */ }
  }
  function startTimer() { if (!timer && !hidden && players.length) timer = setInterval(tick, TICK_MS); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function fadeOut(p, sec) {
    const now = ctx.currentTime;
    if (p.killAt !== undefined) return;
    try {
      const g = p.out.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + Math.max(0.02, sec));
    } catch (e) { /* 無視 */ }
    p.killAt = now + Math.max(0.02, sec) + 0.1;
  }

  function startWanted() {
    if (!wanted || !ensure()) return;
    const cur = players[0];
    if (cur && cur.name === wanted && cur.killAt === undefined) return;
    const now = ctx.currentTime, crossing = cur && cur.killAt === undefined;
    players.forEach(function (p) { fadeOut(p, FADE); });
    const p = makePlayer(mix, wanted, now + 0.05, crossing ? FADE * 0.6 : 0.01);
    players.unshift(p);
    tick();
    startTimer();
  }

  function onVisibility() {
    try {
      hidden = !!document.hidden;
      if (hidden) {
        stopTimer();
        if (ctx && ctx.state === 'running') { pausedByUs = true; ctx.suspend().catch(function () { /* 無視 */ }); }
      } else {
        if (ctx && pausedByUs) { pausedByUs = false; ctx.resume().catch(function () { /* 次の操作で unlock が再挑戦 */ }); }
        startTimer();
      }
    } catch (e) { /* 無視 */ }
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', onVisibility);

  const Bgm = G.Bgm = {
    supported: !!AC,
    /** 曲を鳴らす。同じ曲なら何もしない。別の曲ならクロスフェード。未知の名前なら止める */
    play: function (name) {
      try {
        if (!TRACKS[name]) { Bgm.stop(); return; }
        if (wanted === name && (!ctx || (players[0] && players[0].name === name && players[0].killAt === undefined))) return;
        wanted = name;
        if (ctx) startWanted();   // AudioContext は unlock (ユーザー操作) でだけ作る
      } catch (e) { /* 無視 */ }
    },
    stop: function (fadeMs) {
      try {
        wanted = null;
        if (!ctx) return;
        const sec = (fadeMs == null ? 400 : Math.max(0, Number(fadeMs) || 0)) / 1000;
        players.forEach(function (p) { fadeOut(p, sec); });
      } catch (e) { /* 無視 */ }
    },
    setVolume: function (v) {
      volume = Math.min(1, Math.max(0, Number(v) || 0));
      try { if (mix) mix.master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05); } catch (e) { /* 無視 */ }
    },
    setMuted: function (m) {
      muted = !!m;
      try { if (mix) mix.master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03); } catch (e) { /* 無視 */ }
    },
    /** ユーザー操作のたびに呼ぶ (自動再生制限の解除・iOS の中断からの復帰) */
    unlock: function () {
      try {
        try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }
        if (!ensure()) return;
        if (ctx.state !== 'running' && !(typeof document !== 'undefined' && document.hidden)) {
          ctx.resume().then(startTimer).catch(function () { /* 次の操作で再挑戦 */ });
        }
        try { const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, 22050); b.connect(ctx.destination); b.start(0); } catch (e) { /* 無視 */ }
        startWanted();
        startTimer();
      } catch (e) { /* 無視 */ }
    },
    current: function () { return wanted; },
    tracks: function () { return Object.keys(TRACKS); },
    state: function () { return ctx ? ctx.state : (AC ? 'uninit' : 'unsupported'); },

    // ---- 検証用 ----
    _compile: compile,
    /** 曲の概要 (BPM・小節数・調・コード進行・1ループの秒数) */
    _info: function (name) {
      const t = compile(name);
      if (!t) return null;
      const loopBars = t.loopBar >= 0 ? t.bars - t.loopBar : 0;
      return {
        name: name, bpm: t.bpm, meter: t.spb === 12 ? '3/4' : '4/4', key: t.key, bars: t.bars,
        introBars: t.loopBar > 0 ? t.loopBar : 0, loops: t.loopBar >= 0, loopBars: loopBars,
        loopSec: +(loopBars * t.spb * t.stepDur).toFixed(2), totalSec: +(t.total * t.stepDur).toFixed(2),
        progression: t.chords.replace(/\s+/g, ' '), errors: t.errors
      };
    },
    /** OfflineAudioContext に同じイベント列を予約して描画する。Promise<AudioBuffer> */
    _renderOffline: function (name, seconds, vol) {
      if (!OAC || !TRACKS[name]) return Promise.resolve(null);
      const sr = 44100, oc = new OAC(2, Math.ceil(sr * seconds), sr);
      const m = buildMixer(oc, (vol == null ? 0.5 : vol) * MASTER_SCALE);
      const p = makePlayer(m, name, 0.01, 0);
      while (!p.done && p.time < seconds) { scheduleStep(p, p.step, p.time); advance(p); }
      return oc.startRendering();
    }
  };
})(globalThis.G);
