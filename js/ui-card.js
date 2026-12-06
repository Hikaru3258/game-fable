/* ui-card.js — カード 1 枚の描画と、カード一覧 (デッキ・山札など) のモーダル。
   表示内容はすべて G.cardDef / G.cardText / G.cardName から引く。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, PXUI = G.PXUI;
  const NAME_LONG = 6, NAME_XLONG = 8, DESC_LONG = 42, DESC_XLONG = 64;
  const EL_ORDER = ['fire', 'ice', 'storm', 'shadow', 'n'];
  const Card = UI.Card = {};

  const kwRe = new RegExp('(' + Object.keys(G.KEYWORDS).sort(function (a, b) { return b.length - a.length; }).join('|') + ')', 'g');

  /** 説明文中のキーワードを強調した span を返す */
  function descNode(text) {
    const span = h('span');
    text.split(kwRe).forEach(function (part) {
      if (!part) return;
      span.appendChild(G.KEYWORDS[part] ? h('b', { class: 'kw', text: part }) : document.createTextNode(part));
    });
    return span;
  }

  /** 説明文に含まれるキーワード → [[語, 説明]] */
  Card.keywords = function (inst) {
    const text = G.cardText(inst), seen = {}, out = [];
    (text.match(kwRe) || []).forEach(function (k) { if (!seen[k]) { seen[k] = 1; out.push([k, G.KEYWORDS[k]]); } });
    return out;
  };

  Card.label = function (inst) {
    const d = G.cardDef(inst);
    return G.cardName(inst) + (d.ult ? '（奥義）' : '') + '、' + (d.unplayable ? '使用不可' : d.xcost ? 'コストX（残りエネルギーをすべて使う）' : 'コスト' + d.cost) + '、' + G.ELEMENTS[d.el].name + '属性の' + G.TYPE_NAME[d.type]
      + '、' + G.RARITY_NAME[d.rar] + (inst.up ? '、強化済み' : '') + '。' + G.cardText(inst);
  };

  /** カード要素を作る。o: {onClick?, disabled?, price?, short?, cls?, attrs?}
   *  onClick があれば button、なければ静的な div。 */
  Card.el = function (inst, o) {
    o = o || {};
    const d = G.cardDef(inst), name = G.cardName(inst), text = G.cardText(inst);
    const cls = ['card', 'el-' + d.el, 'rar-' + d.rar, 'type-' + d.type, d.ult ? 'is-ult' : '', inst.up ? 'is-up' : '', inst.up >= 2 ? 'is-up2' : '', d.comp ? 'is-comp' : '', o.disabled ? 'is-disabled' : '', o.cls || ''].join(' ');
    const attrs = Object.assign({ class: cls, 'data-uid': inst.uid, 'data-card': inst.id, 'aria-label': Card.label(inst) + (o.price != null ? ' 価格' + o.price + 'ゴールド' : '') }, o.attrs || {});
    if (o.onClick) { attrs.type = 'button'; attrs.onclick = o.onClick; if (o.disabled) attrs['aria-disabled'] = 'true'; }
    else attrs.role = 'img';
    const nameCls = 'card-name' + (name.length >= NAME_XLONG ? ' is-xlong' : name.length >= NAME_LONG ? ' is-long' : '');
    const descCls = 'card-desc' + (text.length >= DESC_XLONG ? ' is-xlong' : text.length >= DESC_LONG ? ' is-long' : '');
    return h(o.onClick ? 'button' : 'div', attrs,
      h('span', { class: 'card-body' }),
      h('span', { class: 'card-cost num' + (d.unplayable ? ' is-none' : '') + (d.xcost ? ' is-x' : '') + (o.cost != null && o.cost < d.cost ? ' is-cheap' : '') }, h('span', { text: d.unplayable ? '—' : d.xcost ? 'X' : String(o.cost != null ? o.cost : d.cost) })),
      inst.mx && G.canMaster(inst.id) ? h('span', { class: 'card-mx', title: '熟練 ' + inst.mx + '/' + G.masteryNeed(inst) + '（勝った戦闘で使うと上がり、たまると自動的に強化）', text: '熟' + inst.mx + '/' + G.masteryNeed(inst) }) : null,
      h('span', { class: nameCls }, h('span', { text: name })),
      h('span', { class: 'card-art' },
        h('span', { class: 'card-sigil' }, PXUI.icon('element', d.el, { size: 24 })),
        h('span', { class: 'card-glyph' }, PXUI.icon('cardType', d.type, { size: 14, color: '#e8e4d8' }))),
      d.ult ? h('span', { class: 'card-ult display', text: '奥義' }) : null,
      h('span', { class: 'card-type' }, h('span', { text: G.ELEMENTS[d.el].name + '・' + G.TYPE_NAME[d.type] })),
      h('span', { class: descCls }, descNode(text)),
      h('span', { class: 'card-rar' }),
      o.price != null ? h('span', { class: 'card-price num' + (o.short ? ' is-short' : ''), text: o.price + ' G' }) : null);
  };

  /** 属性 → 種別 → 名前順 (山札の順番を隠す用途にも使う) */
  Card.sorted = function (list) {
    return list.slice().sort(function (a, b) {
      const da = G.CARDS[a.id], db = G.CARDS[b.id];
      return EL_ORDER.indexOf(da.el) - EL_ORDER.indexOf(db.el) || da.type.localeCompare(db.type) || da.name.localeCompare(db.name, 'ja') || b.up - a.up || a.uid - b.uid;
    });
  };

  Card.grid = function (list, optsFor) {
    return h('div', { class: 'card-grid' }, list.map(function (inst) { return Card.el(inst, optsFor ? optsFor(inst) : null); }));
  };

  /** カード一覧モーダル。note は補足文 */
  Card.showList = function (title, list, note) {
    const body = h('div', null,
      note ? h('p', { class: 'screen-lead', style: { 'margin-bottom': '12px' }, text: note }) : null,
      list.length ? Card.grid(Card.sorted(list)) : h('p', { class: 'screen-lead', text: 'カードはありません。' }));
    UI.modal({ title: title + '（' + list.length + '枚）', body: body, wide: true });
  };
})(globalThis.G);
