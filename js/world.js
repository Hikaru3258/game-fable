/* world.js — 歩けるマップ (ダンジョン・将来は町/フィールド/ワールドマップも同じ形式)。
   1マス単位の移動。プレイヤーが1歩動くたびに敵シンボルも1歩動く (時間は歩数で進む)。
   これで「背後から当てて先制」「見つかって追われる」を決定的に扱え、リプレイ・bot と両立する。

   マップ定義 G.MAPS[id] = { name, act, theme, dark, rows:[文字列], ents:{文字:定義}, next }
   地形: # 壁  T 松明付きの壁  o 柱/岩  ~ 水・裂け目  . , 床  = 氷 (止まるまで滑る)
         + 鍵の扉 (鍵1つで隣接する + ごと開く)  G 仕掛けの門 (スイッチで開く)
         > 下り階段 (その階の主を倒すと通れる)  < 上り階段 (飾り)
   実体: ents の文字。t = start | mob | chest | sign | tip | npc | merchant | spring | anvil | altar | switch */
(function (G) {
  'use strict';
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  G.DX = DX; G.DY = DY;
  const SOLID = { '#': 1, 'T': 1, 'o': 1, '~': 1, '<': 1, 'H': 1 };
  const WP = {
    SIGHT: 4, SIGHT_ELITE: 5,   // 何マス先まで見つけるか (前方のみ)
    LOSE_STEPS: 6,              // 見失ってから追跡をやめるまでの歩数
    CHASE_REST: 3,              // 追跡中、この歩数ごとに1回休む (逃げ切れる余地を残す)
    WANDER_R: 3,                // うろつく範囲 (初期位置から)
    SAFE_STEPS: 4               // 戦闘直後、敵から接触されない歩数
  };
  G.WORLD_PARAMS = WP;
  G.MAPS = G.MAPS || {};
  const WFX = G.worldFx = [];
  function wev(o) { if (G.logFx) WFX.push(o); }

  // ---------------- マップ解析 (キャッシュ) ----------------
  const cache = {};
  G.mapInfo = function (id) {
    if (cache[id]) return cache[id];
    const M = G.MAPS[id];
    if (!M) throw new Error('unknown map ' + id);
    const h = M.rows.length, w = M.rows[0].length, tiles = [], ents = [];
    let start = null;
    for (let y = 0; y < h; y++) {
      if (M.rows[y].length !== w) throw new Error(id + ': row ' + y + ' width ' + M.rows[y].length + ' != ' + w);
      let row = '';
      for (let x = 0; x < w; x++) {
        const ch = M.rows[y][x];
        const def = M.ents[ch];
        if (def) {
          row += def.floor || '.';
          if (def.t === 'start') start = { x: x, y: y };
          else ents.push({ key: x + ',' + y, ch: ch, x: x, y: y, def: def });
        } else row += ch;
      }
      tiles.push(row);
    }
    if (!start) throw new Error(id + ': no start');
    const byPos = {};
    ents.forEach(function (e) { byPos[e.key] = e; });
    return (cache[id] = { id: id, def: M, w: w, h: h, tiles: tiles, ents: ents, byPos: byPos, start: start });
  };
  function tileAt(mi, x, y) { return (x < 0 || y < 0 || x >= mi.w || y >= mi.h) ? '#' : mi.tiles[y][x]; }
  G.tileAt = function (run, x, y) { return tileAt(G.mapInfo(run.world.map), x, y); };

  function ms(run) { return run.world.maps[run.world.map]; }
  function flag(run, k) { return !!run.world.flags[k]; }

  /** 地形として通れるか (実体・敵は見ない) */
  /** この階に上ってこられる階 (next がこの階を指すマップ) */
  function prevMap(id) {
    if (G.MAPS[id] && G.MAPS[id].prev) return G.MAPS[id].prev;
    for (const k in G.MAPS) if (G.MAPS[k].next === id) return k;
    return null;
  }
  G.prevMap = prevMap;
  function tilePass(run, mi, x, y) {
    const t = tileAt(mi, x, y);
    if (t === '<') return !!prevMap(mi.id);
    if (SOLID[t]) return false;
    if (t === '+') return flag(run, mi.id + ':door:' + x + ',' + y);
    if (t === 'G') return flag(run, mi.id + ':gate');
    if (t === '>') return flag(run, mi.id + ':boss');
    if (t === '*') return flag(run, mi.id + ':hid:' + x + ',' + y);
    if (G.OBSTACLES && G.OBSTACLES[t]) return flag(run, mi.id + ':obs:' + x + ',' + y);
    return true;
  }
  G.tileOpen = function (run, mapId, ch, x, y) {
    if (ch === '*') return flag(run, mapId + ':hid:' + x + ',' + y);
    if (ch === '_') return flag(run, mapId + ':trap:' + x + ',' + y);
    return flag(run, mapId + ':obs:' + x + ',' + y);
  };
  /** 置物 (宝箱・看板など) があるか。tip は踏める */
  function staticBlock(mi, x, y) {
    const e = mi.byPos[x + ',' + y];
    return !!e && e.def.t !== 'mob' && e.def.t !== 'tip' && e.def.t !== 'exit';
  }
  function mobAt(run, x, y) {
    const S = ms(run);
    for (const k in S.mobs) { const m = S.mobs[k]; if (!S.gone[k] && m.x === x && m.y === y) return k; }
    return null;
  }
  G.mobAt = mobAt;
  function passable(run, mi, x, y) { return tilePass(run, mi, x, y) && !staticBlock(mi, x, y); }
  G.worldPassable = function (run, x, y) { return passable(run, G.mapInfo(run.world.map), x, y); };

  // ---------------- 入場 ----------------
  function rollEnc(run, pool, act) {
    const T = G.ENCOUNTERS[act], r = run.rng.map;
    if (pool === 'boss') return T.boss.slice();
    return G.pick(r, T[pool]).slice();
  }
  function initMap(run, id) {
    const S = { mobs: {}, gone: {}, used: {}, shops: {}, events: {}, loot: {}, ley: {} };
    spawnMobs(run, id, S);
    rollLoot(run, id, S);
    if (!G.MAPS[id].town) placeLey(run, id, S);
    run.world.maps[id] = S;
    return S;
  }
  // ---- 宝箱の中身はシードごとに決まる (鍵の箱だけは固定: 進行に必要なため) ----
  const LOOT_SMALL = [['gold', 40], ['card', 35], ['upgrade', 25]];
  const LOOT_BIG = [['relic', 35], ['rare', 30], ['element', 20], ['maxHp', 15]];
  function rollLoot(run, id, S) {
    const mi = G.mapInfo(id), r = run.rng.map, act = mi.def.act;
    mi.ents.forEach(function (e) {
      const it = e.def.item;
      if (e.def.t !== 'chest' || !it || it.key) return;
      const big = it.relic || it.maxHp || it.card === 'rare' || it.card === 'element';
      const T = big ? LOOT_BIG : LOOT_SMALL;
      const k = G.wpick(r, T.map(function (x) { return x[0]; }), T.map(function (x) { return x[1]; }));
      S.loot[e.key] = k === 'gold' ? { gold: G.rrange(r, 25, 50) + 15 * act } : k === 'card' ? { card: 'normal' } : k === 'upgrade' ? { upgrade: 1 }
        : k === 'relic' ? { relic: 1 } : k === 'maxHp' ? { maxHp: 6 + 2 * act } : { card: k };
    });
  }
  // ---- 地脈: 床のところどころに属性の力が湧く (シードごとに場所と属性が変わる)。その上で戦うと、その属性が強くなる ----
  const LEY_PATCHES = 3, LEY_ELS = ['fire', 'ice', 'storm', 'shadow'];
  function placeLey(run, id, S) {
    const mi = G.mapInfo(id), r = run.rng.map, cand = [];
    for (let y = 1; y < mi.h - 1; y++) for (let x = 1; x < mi.w - 1; x++) {
      if (mi.tiles[y][x] === '.' && !mi.byPos[x + ',' + y] && Math.abs(x - mi.start.x) + Math.abs(y - mi.start.y) > 3) cand.push([x, y]);
    }
    for (let i = 0; i < LEY_PATCHES && cand.length; i++) {
      const c = cand.splice(G.rint(r, cand.length), 1)[0], el = G.pick(r, LEY_ELS);
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        const x = c[0] + d[0], y = c[1] + d[1];
        if (mi.tiles[y][x] === '.' && !mi.byPos[x + ',' + y]) S.ley[x + ',' + y] = el;
      });
    }
  }
  /** いま立っているマスの地脈の属性 (なければ null) */
  G.leyAt = function (run, x, y) { const S = ms(run); return (S.ley && S.ley[x + ',' + y]) || null; };
  /** 敵シンボルを初期位置に置く。再入場では倒した敵も復活する (階の主は除く) */
  function spawnMobs(run, id, S) {
    const mi = G.mapInfo(id), act = mi.def.act;
    mi.ents.forEach(function (e) {
      if (e.def.t !== 'mob') return;
      const d = e.def;
      const enc = d.enc ? d.enc.slice() : rollEnc(run, d.pool, act);
      S.mobs[e.key] = { x: e.x, y: e.y, dir: d.dir || 0, ai: d.ai || 'guard', pool: d.pool, enc: enc, lead: enc[0],
        alert: 0, lost: 0, pi: 0, hx: e.x, hy: e.y, path: d.path || null };
      if (S.gone[e.key] && d.pool !== 'boss') delete S.gone[e.key];
    });
  }
  /** 上り階段で戻ったときに立つ場所: 下り階段の隣 */
  function upArrival(mi) {
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
      if (mi.tiles[y][x] !== '>') continue;
      for (const d of [2, 1, 3, 0]) {
        const nx = x + DX[d], ny = y + DY[d], t = tileAt(mi, nx, ny);
        if (t !== '>' && !SOLID[t] && !mi.byPos[nx + ',' + ny]) return { x: nx, y: ny, dir: d };
      }
    }
    return { x: mi.start.x, y: mi.start.y, dir: 2 };
  }
  /** マップに入る (階段・ゲーム開始)。初めての階はチェックポイントを作る。
   *  2回目以降は敵が復活する。fromBelow: 上り階段で戻ってきた */
  G.enterMap = function (run, id, fromBelow) {
    const mi = G.mapInfo(id), w = run.world;
    const first = !w.maps[id];
    if (first) initMap(run, id);
    else {
      spawnMobs(run, id, w.maps[id]); wev({ t: 'respawn', id: id });
      // 泉は出直すとまた湧いている
      mi.ents.forEach(function (e) { if (e.def.t === 'spring') delete w.maps[id].used[e.key]; });
    }
    const at = fromBelow ? upArrival(mi) : { x: mi.start.x, y: mi.start.y, dir: 2 };
    w.map = id; w.x = at.x; w.y = at.y; w.dir = at.dir; w.safe = WP.SAFE_STEPS;
    const town = !!G.MAPS[id].town;
    if (!first && !town) setMsg(run, '', ['魔物たちの気配が戻っている……。']);
    else if (first && !town && G.rollQuests) {
      G.rollQuests(run, id);
      const qs = run.quests.filter(function (q) { return q.map === id; });
      setMsg(run, '掲示板', ['この階の討伐依頼：'].concat(qs.map(function (q) { return '・' + G.questText(q) + '（報酬：' + G.questRewardText(q) + '）'; })));
    }
    run.act = mi.def.act;
    wev({ t: 'enterMap', id: id });
    if (first && G.CHAT && G.CHAT.enter[id] && G.chat) G.chat(run, G.CHAT.enter[id]);
  };
  G.newWorld = function () {
    return { map: null, x: 0, y: 0, dir: 2, flags: {}, keys: 0, maps: {}, safe: 0, steps: 0, msg: null, battle: null, ctx: null };
  };

  // ---------------- 敵シンボルの思考 ----------------
  function los(run, mi, x0, y0, x1, y1) {
    let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy, x = x0, y = y0;
    while (!(x === x1 && y === y1)) {
      const e2 = 2 * err;
      const px = x, py = y;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      // 斜めに進むときは、角の両側のどちらかが壁なら見えない (壁の角越しに見つからないように)
      if (x !== px && y !== py && (!sightOk(run, mi, x, py) || !sightOk(run, mi, px, y))) return false;
      if (x === x1 && y === y1) break;
      if (!sightOk(run, mi, x, y)) return false;
    }
    return true;
  }
  function sightOk(run, mi, x, y) { const t = tileAt(mi, x, y); return t !== '~' && t !== '^' && t !== '=' ? tilePass(run, mi, x, y) : true; }
  function canSee(run, mi, m) {
    if (G.mobIsWeak && G.mobIsWeak(run, m)) return false;   // 格下の魔物はこちらを避ける
    const w = run.world, dx = w.x - m.x, dy = w.y - m.y, dist = Math.abs(dx) + Math.abs(dy);
    const range = m.pool === 'elite' ? WP.SIGHT_ELITE : WP.SIGHT;
    if (dist > range) return false;
    if (dist > 1 && dx * DX[m.dir] + dy * DY[m.dir] <= 0) return false;   // 背後と真横は見えない
    return los(run, mi, m.x, m.y, w.x, w.y);
  }
  G.mobCanSee = function (run, key) { const m = ms(run).mobs[key]; return canSee(run, G.mapInfo(run.world.map), m); };

  /** (x,y) から目標へ向かう最初の一歩の向き (幅優先探索)。たどり着けなければ -1 */
  function stepToward(run, mi, x, y, tx, ty, selfKey, limit) {
    if (x === tx && y === ty) return -1;
    const W = mi.w, seen = new Uint8Array(W * mi.h), q = [x + y * W], first = new Int8Array(W * mi.h).fill(-1);
    seen[x + y * W] = 1;
    for (let qi = 0; qi < q.length && qi < (limit || 4000); qi++) {
      const cur = q[qi], cx = cur % W, cy = (cur - cx) / W;
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d], ni = nx + ny * W;
        if (nx < 0 || ny < 0 || nx >= W || ny >= mi.h || seen[ni]) continue;
        const goal = nx === tx && ny === ty;
        if (!goal) {
          if (!passable(run, mi, nx, ny) || tileAt(mi, nx, ny) === '=' || tileAt(mi, nx, ny) === '<') continue;
          const o = mobAt(run, nx, ny); if (o && o !== selfKey) continue;
        }
        seen[ni] = 1;
        first[ni] = first[cur] < 0 ? d : first[cur];
        if (goal) return first[ni];
        q.push(ni);
      }
    }
    return -1;
  }

  function mobTryMove(run, mi, k, m, d) {
    const w = run.world, nx = m.x + DX[d], ny = m.y + DY[d];
    m.dir = d;
    if (nx === w.x && ny === w.y) {
      if (w.safe > 0 || !m.alert) return null;   // 気づいていない敵は、こちらにぶつかってこない
      // 敵から接触: プレイヤーが同じ方向を向いている (=背後を取られた) なら不意打ち
      return { key: k, side: w.dir === d ? 'ambush' : 'normal', by: 'mob' };
    }
    if (!passable(run, mi, nx, ny) || tileAt(mi, nx, ny) === '=' || tileAt(mi, nx, ny) === '<' || mobAt(run, nx, ny)) return null;
    m.x = nx; m.y = ny;
    return null;
  }

  function mobsStep(run) {
    const w = run.world, mi = G.mapInfo(w.map), S = ms(run), r = run.rng.map;
    const keys = Object.keys(S.mobs).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i], m = S.mobs[k];
      if (S.gone[k] || m.ai === 'guard' || m.ai === 'sleep') continue;
      if (m.pool === 'boss') continue;
      if (canSee(run, mi, m)) {
        if (!m.alert) wev({ t: 'alert', key: k });
        m.alert = 1; m.lost = 0; m.lx = w.x; m.ly = w.y;
      } else if (m.alert && ++m.lost >= WP.LOSE_STEPS) { m.alert = 0; wev({ t: 'lost', key: k }); }
      let d = -1;
      if (m.alert) {
        if (w.steps % WP.CHASE_REST === WP.CHASE_REST - 1) continue;
        // 見えている間はこちらへ。見失ったら最後に見た場所へ向かう (壁の向こうを見通して追ってこない)
        const tx = m.lost ? (m.lx == null ? m.x : m.lx) : w.x, ty = m.lost ? (m.ly == null ? m.y : m.ly) : w.y;
        if (m.lost && m.x === tx && m.y === ty) continue;
        d = stepToward(run, mi, m.x, m.y, tx, ty, k, 600);
      } else if (m.ai === 'patrol' && m.path) {
        let wp = m.path[m.pi % m.path.length];
        if (m.x === wp[0] && m.y === wp[1]) { m.pi++; wp = m.path[m.pi % m.path.length]; }
        d = stepToward(run, mi, m.x, m.y, wp[0], wp[1], k, 600);
      } else if (m.ai === 'wander') {
        if (w.steps % 2) continue;
        const c = G.rint(r, 6);
        if (c >= 4) continue;                      // 立ち止まる
        const nx = m.x + DX[c], ny = m.y + DY[c];
        if (Math.abs(nx - m.hx) + Math.abs(ny - m.hy) > WP.WANDER_R) { m.dir = c; continue; }
        d = c;
      }
      if (d < 0) continue;
      const hitP = mobTryMove(run, mi, k, m, d);
      if (hitP) return hitP;
    }
    return null;
  }

  // ---------------- プレイヤーの行動 ----------------
  function setMsg(run, who, lines) { run.world.msg = { who: who || '', lines: lines }; }

  function encounterFromPlayer(run, k, d) {
    const m = ms(run).mobs[k];
    const pre = m.pool !== 'boss' && (m.ai === 'sleep' || (m.dir === d && !m.alert));
    return { key: k, side: pre ? 'pre' : 'normal', by: 'player' };
  }

  function arriveAt(run, mi) {
    const w = run.world, e = mi.byPos[w.x + ',' + w.y], S = ms(run);
    const tk = e && e.def.t === 'tip' ? (e.def.id ? 'tip:' + e.def.id : e.key) : null;
    if (tk && !S.used[tk]) { S.used[tk] = 1; setMsg(run, e.def.who, e.def.text); }
    if (e && e.def.t === 'exit') { wev({ t: 'exit' }); return 'exit'; }
    if (tileAt(mi, w.x, w.y) === '_' && !flag(run, mi.id + ':trap:' + w.x + ',' + w.y)) {
      w.flags[mi.id + ':trap:' + w.x + ',' + w.y] = 1;
      const dmg = Math.min(run.hp - 1, Math.max(2, Math.round(run.maxHp * 0.06)));
      run.hp -= Math.max(0, dmg);
      wev({ t: 'trap', x: w.x, y: w.y, n: dmg });
      setMsg(run, '', ['足元の罠が作動した！　HPを' + Math.max(0, dmg) + '失った。']);
    }
    if (tileAt(mi, w.x, w.y) === '>' && mi.def.next) {
      wev({ t: 'stairs', to: mi.def.next });
      G.enterMap(run, mi.def.next);
      return 'stairs';
    }
    return null;
  }

  /** 1歩動く (氷なら止まるまで滑る)。戦闘が始まるなら {key, side} を返す */
  G.worldMove = function (run, d) {
    const w = run.world, mi = G.mapInfo(w.map);
    w.msg = null;
    let nx = w.x + DX[d], ny = w.y + DY[d];
    const k0 = mobAt(run, nx, ny);
    // 隣の魔物へ: まだそちらを向いていなければ向くだけ (向いてから「調べる」で先に殴れる)
    if (k0 && w.dir !== d) { w.dir = d; return { moved: false }; }
    w.dir = d;
    if (k0) return { enc: encounterFromPlayer(run, k0, d) };
    if (tileAt(mi, nx, ny) === '<' && prevMap(mi.id) === '@world') { w.dir = d; return { moved: false, exit: true }; }
    if (tileAt(mi, nx, ny) === '<' && prevMap(mi.id)) {
      wev({ t: 'stairs', to: prevMap(mi.id), up: true });
      G.enterMap(run, prevMap(mi.id), true);
      return { moved: true, stairs: true };
    }
    if (!passable(run, mi, nx, ny)) {
      const t = tileAt(mi, nx, ny);
      if (t === '+') setMsg(run, '', w.keys > 0 ? ['鍵のかかった扉だ。調べれば開けられる。'] : ['鍵のかかった扉だ。鍵がいる。']);
      else if (t === 'G') setMsg(run, '', ['固く閉ざされた門だ。どこかに仕掛けがあるらしい。']);
      else if (t === '>') setMsg(run, '', ['階段の前に強い気配が立ちふさがっている。']);
      else if (G.OBSTACLES[t]) setMsg(run, '', [G.OBSTACLES[t].need, '（向いて調べる）']);
      return { moved: false };
    }
    w.x = nx; w.y = ny;
    // 氷: 次のマスへ進めるかぎり滑り続ける
    while (tileAt(mi, w.x, w.y) === '=') {
      const sx = w.x + DX[d], sy = w.y + DY[d];
      const k = mobAt(run, sx, sy);
      if (k) return { enc: encounterFromPlayer(run, k, d), moved: true };
      if (!passable(run, mi, sx, sy)) break;
      w.x = sx; w.y = sy;
      wev({ t: 'slide' });
    }
    w.steps++;
    const arr = arriveAt(run, mi);
    if (arr === 'stairs') return { moved: true, stairs: true };
    if (arr === 'exit') return { moved: true, exit: true };
    const hit = mobsStep(run);
    if (w.safe > 0) w.safe--;
    return { moved: true, enc: hit || null };
  };

  /** 向いているマスを調べる。結果: {k:'chest'|'sign'|..., ent} または null */
  G.facing = function (run) {
    const w = run.world, mi = G.mapInfo(w.map), x = w.x + DX[w.dir], y = w.y + DY[w.dir];
    const mk = mobAt(run, x, y);
    if (mk) return { k: 'mob', key: mk, x: x, y: y };
    const e = mi.byPos[x + ',' + y];
    if (e && e.def.t !== 'mob' && e.def.t !== 'tip') return { k: e.def.t, ent: e, x: x, y: y };
    const t = tileAt(mi, x, y);
    if (t === '+' && !flag(run, mi.id + ':door:' + x + ',' + y)) return { k: 'door', x: x, y: y };
    if (t === '*' && !flag(run, mi.id + ':hid:' + x + ',' + y)) return { k: 'crack', x: x, y: y };
    if (G.OBSTACLES[t] && !flag(run, mi.id + ':obs:' + x + ',' + y)) return { k: 'obstacle', ch: t, x: x, y: y };
    return null;
  };

  function openDoors(run, mi, x, y) {
    const st = [[x, y]];
    while (st.length) {
      const p = st.pop(), k = mi.id + ':door:' + p[0] + ',' + p[1];
      if (tileAt(mi, p[0], p[1]) !== '+' || run.world.flags[k]) continue;
      run.world.flags[k] = 1;
      for (let d = 0; d < 4; d++) st.push([p[0] + DX[d], p[1] + DY[d]]);
    }
  }

  /** 調べる。run.js から呼ばれ、必要なら run.phase を切り替える。行動として成立したら true */
  G.worldAct = function (run, h) {
    const w = run.world, mi = G.mapInfo(w.map), S = ms(run);
    w.msg = null;
    const f = G.facing(run);
    if (!f) return false;
    const e = f.ent, d = e ? e.def : null;
    switch (f.k) {
      case 'door':
        if (w.keys <= 0) { setMsg(run, '', ['鍵がかかっている。']); return true; }
        w.keys--; openDoors(run, mi, f.x, f.y);
        wev({ t: 'door', x: f.x, y: f.y });
        setMsg(run, '', ['鍵を使って扉を開けた。']);
        return true;
      case 'sign':
        setMsg(run, d.who || '', d.text);
        return true;
      case 'npc':
        if (d.svc && h.svc) return h.svc(d, e);
        setMsg(run, d.name, d.text);
        return true;
      case 'crack':
        w.flags[mi.id + ':hid:' + f.x + ',' + f.y] = 1;
        run.found = run.found || {}; run.found[mi.id + ':' + f.x + ',' + f.y] = 1;
        wev({ t: 'door', x: f.x, y: f.y });
        setMsg(run, '', ['壁にひびが入っている……押してみると、崩れて道が開いた！', '隠し部屋だ。']);
        return true;
      case 'obstacle': {
        const O = G.OBSTACLES[f.ch];
        if (!G.hasFieldSkill(run, O.el)) { setMsg(run, '', [O.need, '（デッキに' + G.ELEMENTS[O.el].name + 'のカードが' + G.FIELD_SKILL_CARDS + '枚以上あれば使える）']); return true; }
        w.flags[mi.id + ':obs:' + f.x + ',' + f.y] = 1;
        wev({ t: 'fieldSkill', el: O.el, x: f.x, y: f.y });
        setMsg(run, '', [O.open]);
        return true;
      }
      case 'item':
        if (S.used[e.key]) { setMsg(run, '', ['もう何もない。']); return true; }
        S.used[e.key] = 1; w.flags['item:' + d.id] = 1;
        wev({ t: 'chest', x: e.x, y: e.y });
        setMsg(run, '', d.text);
        return true;
      case 'chest':
        if (S.used[e.key]) { setMsg(run, '', ['空っぽだ。']); return true; }
        S.used[e.key] = 1;
        wev({ t: 'chest', x: e.x, y: e.y });
        h.chest((S.loot && S.loot[e.key]) || d.item, e);
        return true;
      case 'switch':
        if (flag(run, mi.id + ':gate')) { setMsg(run, '', ['仕掛けはもう動いている。']); return true; }
        w.flags[mi.id + ':gate'] = 1;
        wev({ t: 'gate' });
        setMsg(run, '', d.text || ['ゴゴゴ……どこかで門が開く音がした。']);
        return true;
      case 'spring':
        h.spring(d, e, !!S.used[e.key]);
        S.used[e.key] = 1;
        return true;
      case 'anvil':
        if (S.used[e.key]) { setMsg(run, '', ['鍛冶台の火は消えている。']); return true; }
        if (!h.anvil(e)) { setMsg(run, '', ['強化できるカードがない。']); return true; }
        S.used[e.key] = 1;
        return true;
      case 'altar':
        if (S.used[e.key]) { setMsg(run, '', ['祭壇は沈黙している。']); return true; }
        S.used[e.key] = 1;
        h.altar(e);
        return true;
      case 'merchant':
        h.merchant(e);
        return true;
      case 'mob': {
        // フィールドで先に殴る: 気づかれていなければ先制。気づかれている敵・階の主は普通の戦闘
        const m = S.mobs[f.key];
        wev({ t: 'strike', key: f.key });
        h.mob({ key: f.key, side: m.pool === 'boss' || m.alert ? 'normal' : 'pre', by: 'strike' });
        return true;
      }
      default: return false;
    }
  };

  /** 敵シンボルを倒した */
  G.worldMobDefeated = function (run, key) {
    const S = ms(run);
    S.gone[key] = 1;
    run.world.safe = WP.SAFE_STEPS;
    if (S.mobs[key] && S.mobs[key].pool === 'boss') run.world.flags[run.world.map + ':boss'] = 1;
  };
  G.worldMob = function (run, key) { return ms(run).mobs[key]; };
  G.worldState = ms;
})(globalThis.G);
