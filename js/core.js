/* core.js — 名前空間・決定論的RNG・ユーティリティ (ブラウザ/Node 共用) */
(function (G) {
  'use strict';

  // 文字列シード → 32bit 整数 (xmur3)
  G.hashSeed = function (str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  };

  // mulberry32。状態は {s:int} のプレーンオブジェクト (セーブ可能)
  G.rnd = function (r) {
    r.s = (r.s + 0x6D2B79F5) | 0;
    let t = r.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  G.rint = function (r, n) { return Math.floor(G.rnd(r) * n); };
  G.rrange = function (r, a, b) { return a + G.rint(r, b - a + 1); };
  G.pick = function (r, arr) { return arr[G.rint(r, arr.length)]; };
  G.shuffle = function (r, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = G.rint(r, i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  // 重み付き抽選: items と同じ長さの weights
  G.wpick = function (r, items, weights) {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) sum += weights[i];
    let x = G.rnd(r) * sum;
    for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; }
    return items[items.length - 1];
  };
  G.randomSeed = function () {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 8; i++) s += abc[Math.floor(Math.random() * abc.length)];
    return s;
  };
  G.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  G.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  G.VERSION = 6;
  G.ELEMENTS = {
    fire: { name: '火', color: '#ff6b3d' },
    ice: { name: '氷', color: '#5cc8ff' },
    storm: { name: '雷', color: '#f5d442' },
    shadow: { name: '影', color: '#b06cff' },
    n: { name: '無', color: '#b8b8c4' }
  };
})(globalThis.G = globalThis.G || {});
