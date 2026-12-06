/* load.js — Node でゲームのエンジン部分 (DOM を使わないファイル) を index.html と同じ順に読み込む */
'use strict';
const path = require('path');
const FILES = ['core', 'cards', 'cards-v6', 'enemies', 'relics', 'combat', 'world', 'maps', 'data-rpg', 'rpg-rules', 'rpg', 'run', 'text', 'save'];
FILES.forEach(function (f) { require(path.join(__dirname, '..', 'js', f + '.js')); });
module.exports = globalThis.G;
