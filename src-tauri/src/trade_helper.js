// Lodestone's trade helper (19 Dec 2026, TRADE_HELPER_PLAN.md). Put into every trade-site window before the page's own
// script (webtools.rs). It reads what the page itself fetches (no extra requests to GGG) and adds, in the site's own
// style (he picked look A):
//   - each listing's price in exalted / divine (chaos in PoE 1), from Lodestone's hourly poe.ninja file;
//   - for uniques poe.ninja prices, the market price and cheap / pricey;
//   - the mods you searched for, lit up;
//   - each mod's tier and how high it rolled;
//   - each listing against the gear you wear (or your build's), and a gold edge when it meets a wishlist item.
// Lodestone pushes its data in with window.__lodestone.set({...}) after each page load. For the comparisons it
// collects the listings with drain() (about once a second, while the tab is on screen) and answers with answer({...}).
(() => {
  if (window.__lodestone || !/(^|\.)pathofexile2?\.com$/.test(location.hostname)) return;
  const L = window.__lodestone = {
    data: null,            // { unit, unitShort, divine, rates: {currency id: value in unit}, icons: {unit, divine}, uniques: {"name|base": [value, high]} }
    items: new Map(),      // listing id -> the site's fetch answer for it
    searched: new Set(),   // stat ids ("explicit.stat_123") in the last search
    answers: new Map(),    // listing id -> { vs, wish } from Lodestone
    queue: new Set(),      // listings on screen still to be answered
    asked: new Map(),      // listing id -> when Lodestone took it (asked again after 15 s without an answer)
    stats: { rows: 0, done: 0, errors: 0, last: '', answered: 0 },
    set(d) { this.data = d; soon(); },
    // Up to 20 listings for Lodestone: { id, item } (the site's own item data).
    drain() {
      const out = [];
      for (const id of this.queue) {
        if (out.length >= 20) break;
        this.queue.delete(id);
        const r = this.items.get(id);
        if (!r) continue;
        this.asked.set(id, Date.now());
        out.push({ id, item: r.item });
      }
      return out;
    },
    answer(m) {
      for (const id of Object.keys(m || {})) { this.answers.set(id, m[id]); this.asked.delete(id); this.stats.answered++; }
      soon();
    },
    // Your gear, build or wishlist changed: every listing on screen is asked again.
    resend() { this.answers.clear(); this.asked.clear(); soon(); },
  };
  const API = /\/api\/trade2?\/(search|fetch)\//;

  // ---- what the page fetches ----
  function noteQuery(body) {
    try {
      const q = (typeof body === 'string' ? JSON.parse(body) : body).query || {};
      const ids = new Set();
      for (const g of q.stats || []) {
        if (g.disabled) continue;
        for (const f of g.filters || []) if (f && f.id && !f.disabled) ids.add(f.id);
      }
      L.searched = ids;
    } catch (e) { /* not a search body */ }
  }
  function noteAnswer(url, j) {
    if (!j || typeof j !== 'object') return;
    if (j.query) noteQuery({ query: j.query });
    if (Array.isArray(j.result)) {
      let any = false;
      for (const r of j.result) if (r && r.id && r.item) { L.items.delete(r.id); L.items.set(r.id, r); any = true; }
      // Keep the last 400 (a long session of searches shouldn't grow without end).
      while (L.items.size > 400) { const k = L.items.keys().next().value; L.items.delete(k); L.answers.delete(k); }
      if (any) soon();
    }
  }
  const ofetch = window.fetch;
  window.fetch = function (input, init) {
    const url = String((input && input.url) || input || '');
    const hit = API.test(url);
    if (hit && init && init.body) noteQuery(init.body);
    const p = ofetch.apply(this, arguments);
    if (hit) p.then((res) => res.clone().json().then((j) => noteAnswer(url, j)).catch(() => {})).catch(() => {});
    return p;
  };
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__lsUrl = String(url || ''); return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (this.__lsUrl && API.test(this.__lsUrl)) {
      if (body) noteQuery(body);
      this.addEventListener('load', () => {
        try { noteAnswer(this.__lsUrl, typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)); } catch (e) { /* not JSON */ }
      });
    }
    return XS.apply(this, arguments);
  };

  // ---- drawing ----
  let timer = 0;
  function soon() { clearTimeout(timer); timer = setTimeout(draw, 120); }
  const CSS = `
.ls-eq{display:block;color:#a38d6d;font-size:.92em;margin-top:2px}
/* Better PathOfExile Trading's own price line says the same: one is enough while both are on. */
.ls-has-eq .bt-equivalent-pricings{display:none!important}
.ls-eq img{height:20px;width:auto;vertical-align:middle;margin:0 2px}
.ls-tag{display:table;font-size:11px;line-height:16px;padding:0 5px;margin-top:3px;border:1px solid;font-family:Verdana,sans-serif}
.ls-cheap{color:#8fd18f;border-color:#3f6b3f;background:#14240f}
.ls-fair{color:#a38d6d;border-color:#4d4230;background:#14110c}
.ls-pricey{color:#e09a8a;border-color:#6b3f35;background:#241310}
.ls-host{position:relative}
.ls-hl{background:#8a560959!important;color:#fff8e1!important}
.ls-tier,.ls-roll{position:absolute;top:50%;transform:translateY(-50%);font-family:Verdana,sans-serif;font-size:10px;line-height:15px;pointer-events:auto}
.ls-tier{left:6px;min-width:20px;text-align:center;border-radius:2px;padding:0 3px}
.ls-roll{right:6px;color:#8a8a8a}
.ls-t1{background:#7a5a12;color:#ffe9a8}.ls-t2{background:#4d4d4d;color:#eee}.ls-t3{background:#3a2c20;color:#c9a882}.ls-tn{background:#222;color:#999}
.ls-vs{margin:8px auto 2px;max-width:560px;border:1px solid #3a3326;background:#0d0b08;padding:6px 10px;font-family:FontinSmallCaps,serif;font-size:14px;line-height:1.45;text-align:left;color:#a38d6d}
.ls-vs-h{display:flex;gap:8px;align-items:center}
.ls-vs-h img{width:24px;height:auto;flex:none}
.ls-verdict{margin-left:auto;white-space:nowrap;font-size:13px}
.ls-vs .up{color:#8fd18f}.ls-vs .down{color:#e06a5a}
.ls-vs-c span{display:inline-block;margin-right:12px}
.ls-vs-c .ls-more{color:#8a8a8a;cursor:help}
.ls-vs-note{font-size:12px;color:#c9a882}
.ls-wish{box-shadow:inset 3px 0 0 #c8a24a;outline:1px solid #8a6a2a;outline-offset:-1px}
.ls-wishtag{display:flex;align-items:center;gap:5px;margin-top:5px;color:#e2c27a;font-size:13px}
.ls-wishtag img{width:22px;height:auto}
`;
  function addStyle() {
    if (document.getElementById('ls-style') || !document.head) return;
    const s = document.createElement('style'); s.id = 'ls-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function num(v) { return v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v >= 1 ? v.toFixed(2).replace(/0$/, '').replace(/\.0$/, '') : v.toFixed(2); }
  function img(src) { const i = document.createElement('img'); i.src = src; i.alt = ''; return i; }

  function priceLine(row, r) {
    const d = L.data, p = r.listing && r.listing.price;
    if (!d || !p || !(p.amount > 0)) return;
    const box = row.querySelector('[data-field="price"]') || row.querySelector('.price');
    if (!box || box.querySelector('.ls-eq')) return;
    const rate = d.rates[p.currency];
    if (!(rate > 0)) return;
    const worth = p.amount * rate; // in the file's unit
    const line = el('span', 'ls-eq');
    const inDivine = d.divine > 0 ? worth / d.divine : 0;
    if (p.currency === 'divine') { line.append('≈ ' + num(worth) + ' '); if (d.icons.unit) line.append(img(d.icons.unit)); line.append(' ' + d.unitShort); }
    else if (inDivine >= 0.1) { line.append('≈ ' + num(inDivine) + ' '); if (d.icons.divine) line.append(img(d.icons.divine)); line.append(' div'); if (p.currency !== d.unit) line.append(' (' + num(worth) + ' ' + d.unitShort + ')'); }
    else if (p.currency !== d.unit) { line.append('≈ ' + num(worth) + ' '); if (d.icons.unit) line.append(img(d.icons.unit)); line.append(' ' + d.unitShort); }
    else return;
    // Uniques poe.ninja prices: the market price, and whether this one is cheap.
    const it = r.item || {};
    if (it.rarity === 'Unique' || it.frameType === 3) {
      const m = d.uniques[(it.name || '') + '|' + (it.typeLine || it.baseType || '')] || d.uniques[(it.name || '') + '|'];
      if (m) {
        const [v, high] = m;
        const ratio = worth / v;
        const words = high ? 'market ' + num(v) + '–' + num(high) + ' ' + d.unitShort : 'market ≈ ' + num(v) + ' ' + d.unitShort;
        const kind = high ? 'fair' : ratio < 0.6 ? 'cheap' : ratio > 1.6 ? 'pricey' : 'fair';
        const t = el('span', 'ls-tag ls-' + kind, kind === 'fair' ? words : kind + ' · ' + words);
        t.title = 'poe.ninja, this hour (Lodestone)';
        line.append(t);
      }
    }
    box.appendChild(line);
    row.classList.add('ls-has-eq');
  }

  // Every mod line of one kind, with the stat id it shows (data-field="stat.explicit.stat_123").
  const KINDS = [['explicit', '.item-mod--explicit, .explicitMod'], ['fractured', '.item-mod--fractured, .fracturedMod'], ['desecrated', '.item-mod--desecrated']];
  function modLines(row) {
    const out = [];
    for (const [kind, sel] of KINDS) {
      row.querySelectorAll(sel).forEach((line) => {
        const f = line.querySelector('[data-field^="stat."]') || (line.matches('[data-field^="stat."]') ? line : null);
        // The mod's own words: without the site's "P2 [20—24]" tier labels (an option on the site) or our badges.
        const text = ((f || line).textContent || '').replace(/\[[^\]]*\]/g, ' ').replace(/\b[PSR]\d+\b/g, ' ');
        out.push({ kind, line, text, id: f ? f.getAttribute('data-field').slice(5) : '' });
      });
    }
    return out;
  }
  function numbers(text) { return (text.match(/[+-]?\d+(?:\.\d+)?/g) || []).map(Number); }

  // One mod's tier and roll range, from the site's own answer. PoE 2 (trade2 and pathofexile2.com, checked 19 Dec):
  // each line in item.explicitMods (fracturedMods...) is { description, hash: "stat.explicit.stat_123", mods: [{ name,
  // tier: "P3", level, magnitudes: [{ min: "60", max: "79" }] }] }. PoE 1: extended.mods[kind] + extended.hashes.
  function modInfo(r, kind, id) {
    const it = r.item || {};
    const full = 'stat.' + id;
    for (const k of Object.keys(it)) {
      const arr = it[k];
      if (!/Mods$/.test(k) || !Array.isArray(arr)) continue;
      for (const m of arr) {
        if (!m || typeof m !== 'object' || m.hash !== full || !m.mods || !m.mods.length) continue;
        const mod = m.mods[0];
        return { tier: mod.tier, name: mod.name, level: mod.level, text: m.description,
          ranges: (mod.magnitudes || []).map((x) => [Number(x.min), Number(x.max)]) };
      }
    }
    const ext = it.extended || {};
    const pair = ((ext.hashes || {})[kind] || []).find((h) => h[0] === id);
    const mod = pair && pair[1] && pair[1].length ? ((ext.mods || {})[kind] || [])[pair[1][0]] : null;
    if (!mod) return null;
    return { tier: mod.tier, name: mod.name, level: mod.level,
      ranges: (mod.magnitudes || []).filter((x) => x.hash === id).map((x) => [Number(x.min), Number(x.max)]) };
  }
  // "[Resistances|Fire Resistance]" reads as "Fire Resistance".
  function plain(t) { return String(t || '').replace(/\[(?:[^|\]]*\|)?([^\]]*)\]/g, '$1'); }

  function mods(row, r) {
    for (const { kind, line, id, text } of modLines(row)) {
      if (!id) continue;
      if (L.searched.has(id) || L.searched.has(id.replace(/^(fractured|desecrated)\./, 'explicit.'))) line.classList.add('ls-hl');
      if (line.querySelector('.ls-tier, .ls-roll')) continue;
      const mod = modInfo(r, kind, id);
      if (!mod) continue;
      line.classList.add('ls-host');
      const tier = /(\d+)/.exec(mod.tier || '');
      if (tier) {
        const n = +tier[1];
        const b = el('span', 'ls-tier ' + (n === 1 ? 'ls-t1' : n === 2 ? 'ls-t2' : n === 3 ? 'ls-t3' : 'ls-tn'), 'T' + n);
        b.title = (mod.tier[0] === 'P' ? 'Prefix' : mod.tier[0] === 'S' ? 'Suffix' : 'Mod') + ' "' + (mod.name || '') + '", tier ' + n + ' (1 is the best)' + (mod.level ? ', item level ' + mod.level + '+' : '');
        line.appendChild(b);
      }
      // How high it rolled in its tier's range ("Adds 10 to 20": the average of both against both ranges).
      const ranges = mod.ranges.filter((x) => isFinite(x[0]) && isFinite(x[1]));
      const vals = numbers(mod.text ? plain(mod.text) : text).map(Math.abs);
      if (!ranges.length || !vals.length || ranges.every((x) => x[0] === x[1])) continue;
      const n = Math.min(ranges.length, vals.length);
      const avg = (a) => a.slice(0, n).reduce((s, x) => s + x, 0) / n;
      const lo = avg(ranges.map((x) => Math.min(Math.abs(x[0]), Math.abs(x[1])))), hi = avg(ranges.map((x) => Math.max(Math.abs(x[0]), Math.abs(x[1]))));
      if (!(hi > lo)) continue;
      const pct = Math.max(0, Math.min(100, Math.round(((avg(vals) - lo) / (hi - lo)) * 100)));
      const rr = el('span', 'ls-roll', pct >= 99 ? 'max' : pct + '%');
      rr.title = 'Rolled ' + pct + '% of its tier: ' + ranges.map((x) => x[0] + '–' + x[1]).join(' to ');
      line.appendChild(rr);
    }
  }

  // "Body Armour" -> "body armour", "Weapon 2" -> "off hand".
  function slotWord(s) { return s === 'Weapon 1' ? 'weapon' : s === 'Weapon 2' ? 'off hand' : String(s || '').toLowerCase(); }

  function versus(row, a) {
    const mid = row.querySelector('.middle') || row;
    let box = mid.querySelector(':scope > .ls-vs');
    const v = a && a.vs;
    const sig = v ? JSON.stringify(v) : '';
    if (box && box.dataset.sig === sig) return;
    if (box) box.remove();
    if (!v) return;
    box = el('div', 'ls-vs'); box.dataset.sig = sig;
    box.title = [v.who, ...(v.resists && v.resists.length ? ['All your gear (no tree, jewels or auras): ' + v.resists.join(', ')] : [])].filter(Boolean).join('\n');
    const h = el('div', 'ls-vs-h');
    if (v.icon) h.append(img(v.icon));
    h.append(el('span', null, 'Better than ' + v.whose + ' ' + slotWord(v.slot) + ' (' + v.current + ')?'));
    const words = (v.up ? v.up + ' better' : '') + (v.up && v.down ? ' · ' : '') + (v.down ? v.down + ' worse' : '') + (!v.up && !v.down ? 'same stats' : '');
    h.append(el('span', 'ls-verdict ' + (v.up > v.down ? 'up' : v.down > v.up ? 'down' : ''), words));
    box.append(h);
    const c = el('div', 'ls-vs-c');
    for (const r of v.rows || []) { const s = el('span', r.up ? 'up' : 'down', r.t); s.title = 'yours ' + r.now + ', this ' + r.this; c.append(s); }
    const more = (list, cls, words) => { if (!list || !list.length) return; const s = el('span', 'ls-more ' + cls, words(list.length)); s.title = list.join('\n'); c.append(s); };
    more(v.gain, '', (n) => '+' + n + ' other mod' + (n > 1 ? 's' : ''));
    more(v.lose, 'down', (n) => 'you\'d lose ' + n + ' mod' + (n > 1 ? 's' : ''));
    if (c.childNodes.length) box.append(c);
    if (v.note) box.append(el('div', 'ls-vs-note', v.note));
    mid.appendChild(box);
  }

  function wish(row, a) {
    const w = a && a.wish;
    row.classList.toggle('ls-wish', !!w);
    let tag = row.querySelector('.ls-wishtag');
    const sig = w ? w.name : '';
    if (tag && tag.dataset.sig === sig) return;
    if (tag) tag.remove();
    if (!w) return;
    tag = el('div', 'ls-wishtag'); tag.dataset.sig = sig;
    tag.title = 'Meets what your wishlist looks for (Lodestone)';
    if (w.art) tag.append(img(w.art));
    tag.append('★ On your wishlist: ' + w.name);
    const price = row.querySelector('[data-field="price"]') || row.querySelector('.price');
    if (price) price.insertAdjacentElement('afterend', tag); else (row.querySelector('.right') || row).appendChild(tag);
  }

  function draw() {
    addStyle();
    const rows = document.querySelectorAll('.resultset > div.row[data-id]');
    L.stats.rows = rows.length;
    let done = 0;
    rows.forEach((row) => {
      if (row.classList.contains('exchange')) return;
      const r = L.items.get(row.getAttribute('data-id'));
      if (!r) return;
      try {
        priceLine(row, r); mods(row, r);
        const id = row.getAttribute('data-id'), a = L.answers.get(id);
        if (a) { versus(row, a); wish(row, a); }
        else {
          versus(row, null); wish(row, null);
          const at = L.asked.get(id);
          if (!at || Date.now() - at > 15000) { L.asked.delete(id); L.queue.add(id); }
        }
        done++;
      } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    });
    L.stats.done = done;
  }
  // The site redraws its results (new pages, "load more", sorting): draw again after each change.
  const watch = () => new MutationObserver((ms) => { if (ms.some((m) => m.addedNodes.length)) soon(); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();
