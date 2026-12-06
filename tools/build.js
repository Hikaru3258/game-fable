#!/usr/bin/env node
/* build.js — index.html と css/js を1つの HTML に埋め込む (スマホに送る・ホスティング用)。
   実行: node tools/build.js  → dist/element-depths.html */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, function (_, f) {
  return '<style>\n' + fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n</style>';
});
html = html.replace(/<script src="([^"]+)"><\/script>/g, function (_, f) {
  const js = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>\n' + js + '\n</script>';
});
if (/<link rel="stylesheet"|<script src=/.test(html)) throw new Error('未展開の参照が残っています');
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist', 'element-depths.html');
fs.writeFileSync(out, html);
process.stdout.write(out + ' ' + (html.length / 1024).toFixed(0) + 'KB\n');
