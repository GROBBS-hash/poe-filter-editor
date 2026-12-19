// Lodestone's trade helper (19 Dec 2026, TRADE_HELPER_PLAN.md). Put into every trade-site window before the page's own
// script (webtools.rs). It reads what the page itself fetches (no extra requests to GGG) and adds, in the site's own
// style (he picked look A):
//   - each listing's price in exalted / divine (chaos in PoE 1), from Lodestone's hourly poe.ninja file;
//   - for uniques poe.ninja prices, the market price and cheap / pricey;
//   - the mods you searched for, lit up;
//   - each mod's tier and how high it rolled;
//   - each listing against the gear you wear (or your build's), and a gold edge when it meets a wishlist item;
//   - buttons on each listing (pin, + wishlist, copy for Path of Building, ignore the seller, wiki, PoEDB), + and −
//     on each mod to search again with it or without it, one seller's copies of the same item folded into one row,
//     and a "new" badge on listings under 5 minutes old;
//   - every search and live search hit told to Lodestone (the side list's Recent and Live tabs), and "Save this search";
//   - live hits pop up over the game (Lodestone's Trades box); the site's rate-limit answers go to Lodestone, so
//     Ctrl+D counts what this page used;
//   - step 6, buying: the site's own Whisper and Travel to Hideout buttons are told to Lodestone (a two-minute timer
//     in the Trades box), listings say "Whispered · 1:23 left", "Didn't answer you", "You bought from them", and
//     "Next cheapest" scrolls to the next listing worth whispering.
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
    marks: { pins: [], ignored: [], sellers: {}, contacts: [] }, // kept by Lodestone (trade_marks.json; contacts: whispers now)
    events: [],            // what the buttons ask Lodestone to do: { t: 'pin' | 'unpin' | 'ignore' | 'unignore' | 'wish' | 'open', ... }
    query: null,           // the last search's body ({ query, sort }), for the mod buttons
    showIgnored: false,
    league: '',            // the league of the last search (from the site's own address for it)
    searchIds: null,       // the listing ids the last search found (a fetched id outside it is a live hit)
    liveOpen: false,       // a live search is running on this page (its websocket is open)
    liveIds: new Set(),    // ids the live search announced
    savedNow: '',          // the search saved from this page (its words), so the button says "Saved"
    limits: {},            // the site's newest rate-limit headers per kind ("search", "fetch"), handed over once
    unfolded: new Set(),   // folded groups he opened
    stats: { rows: 0, done: 0, errors: 0, last: '', answered: 0 },
    set(d) { this.data = d; if (d && d.marks) this.marks = d.marks; soon(); },
    setMarks(m) { this.marks = m && m.pins ? m : { pins: [], ignored: [], sellers: {}, contacts: [] }; soon(); },
    // For Lodestone: up to 20 listings ({ id, item }, the site's own item data) and what the buttons asked for.
    drain() {
      const out = [], events = this.takeEvents();
      for (const id of this.queue) {
        if (out.length >= 20) break;
        this.queue.delete(id);
        const r = this.items.get(id);
        if (!r) continue;
        this.asked.set(id, Date.now());
        out.push({ id, item: r.item });
      }
      return { items: out, events };
    },
    // A tab in the background: only what it has to tell (searches, live hits).
    drainEvents() { return this.takeEvents(); },
    takeEvents() {
      const e = this.events;
      this.events = [];
      for (const k of Object.keys(this.limits)) e.push(Object.assign({ t: 'limits', kind: k }, this.limits[k]));
      this.limits = {};
      return e;
    },
    // "Open in Lodestone" on a live hit: scroll to its listing and light it up. False while it isn't on the page yet.
    focus(id) {
      const row = document.querySelector('.resultset > div.row[data-id="' + String(id).replace(/["\\]/g, '') + '"]');
      if (!row) return false;
      row.classList.remove('ls-folded', 'ls-ignored');
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row.classList.add('ls-focus');
      setTimeout(() => row.classList.remove('ls-focus'), 4000);
      return true;
    },
    // "Next cheapest" after a seller didn't answer: the next listing down (the page is cheapest first) that isn't
    // theirs, an ignored seller's, one who doesn't answer, or one you've whispered already. Its id, or false.
    next(id, account) {
      const rows = [...document.querySelectorAll('.resultset > div.row[data-id]')];
      const from = rows.findIndex((r) => r.dataset.id === id);
      const ignored = new Set((this.marks.ignored || []).map((x) => x.account));
      const asked = new Set((this.marks.contacts || []).map((c) => c.account));
      const sellers = this.marks.sellers || {};
      for (const row of rows.slice(from + 1)) {
        const r = this.items.get(row.dataset.id);
        const who = r ? seller(r) : '';
        if (!r || who === account || ignored.has(who) || asked.has(who) || row.classList.contains('ls-folded')) continue;
        const s = sellers[who];
        if (s && (s.s || 0) > (s.a || 0) + (s.b || 0)) continue;
        this.focus(row.dataset.id);
        return row.dataset.id;
      }
      if (rows.length) flash('No more listings below on this page: scroll down or search again');
      return rows.length ? 'none' : false;
    },
    answer(m) {
      for (const id of Object.keys(m || {})) { this.answers.set(id, m[id]); this.asked.delete(id); this.stats.answered++; }
      soon();
    },
    // Your gear, build or wishlist changed: every listing on screen is asked again.
    resend() { this.answers.clear(); this.asked.clear(); soon(); },
  };
  const API = /\/api\/trade2?\/(search|fetch)\//;
  // The site's Whisper (direct whisper) and Travel to Hideout buttons both post a listing's token here.
  const WHISPER = /\/api\/trade2?\/whisper\b/;
  function noteWhisper(body, j) {
    let token = '';
    try { const b = typeof body === 'string' ? JSON.parse(body) : body; token = (b && b.token) || ''; } catch (e) { return; }
    // Not through: an error, "in demand: click again" (continue), or the site saying no.
    if (!token || !j || typeof j !== 'object' || j.error || j.continue || j.success === false) return;
    for (const r of L.items.values()) {
      const ls = r.listing || {};
      if (ls.whisper_token !== token && ls.hideout_token !== token) continue;
      L.events.push({ t: 'contact', how: ls.hideout_token === token ? 'travel' : 'whisper', raw: r, url: location.href });
      return;
    }
  }

  // ---- what the page fetches ----
  function noteQuery(body) {
    try {
      const b = typeof body === 'string' ? JSON.parse(body) : body;
      const q = b.query || {};
      if (b.query) L.query = { query: b.query, sort: b.sort };
      const ids = new Set();
      for (const g of q.stats || []) {
        if (g.disabled) continue;
        for (const f of g.filters || []) if (f && f.id && !f.disabled) ids.add(f.id);
      }
      L.searched = ids;
    } catch (e) { /* not a search body */ }
  }
  // "/api/trade2/search/poe2/Conquerors%20of%20Wraeclast" -> "Conquerors of Wraeclast".
  function leagueOf(url) {
    const m = /\/api\/trade2?\/search\/(?:poe2\/)?([^/?#]+)/.exec(url);
    try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; }
  }
  function liveHit(r) {
    const it = r.item || {};
    // raw: the site's whole listing, for the box over the game (its price, seller, whisper and Travel to Hideout).
    return { id: r.id, name: plain(it.name) || plain(it.typeLine), base: it.baseType || it.typeLine || '', art: it.icon || '',
      price: priceText(r.listing && r.listing.price), seller: seller(r), mods: modTexts(it).slice(0, 8), raw: r };
  }
  function noteAnswer(url, j) {
    if (!j || typeof j !== 'object') return;
    if (j.query) noteQuery({ query: j.query });
    // A search's answer: the ids it found (strings). Told to Lodestone for the Recent tab.
    if (/\/search\//.test(url) && Array.isArray(j.result) && j.id && (j.result.length === 0 || typeof j.result[0] === 'string')) {
      L.searchIds = new Set(j.result);
      L.league = leagueOf(url) || L.league;
      if (L.query) L.events.push({ t: 'search', league: L.league, body: L.query, total: typeof j.total === 'number' ? j.total : j.result.length });
      soon();
      return;
    }
    if (Array.isArray(j.result)) {
      let any = false;
      const hits = [];
      for (const r of j.result) if (r && r.id && r.item) {
        // A live search's new listing: announced by its websocket, or simply not among what the search found.
        if (L.liveOpen && (L.liveIds.has(r.id) || (L.searchIds && !L.searchIds.has(r.id)))) hits.push(liveHit(r));
        L.items.delete(r.id); L.items.set(r.id, r); any = true;
      }
      if (hits.length) L.events.push({ t: 'live', hits, body: L.query, url: location.href });
      // Keep the last 400 (a long session of searches shouldn't grow without end).
      while (L.items.size > 400) { const k = L.items.keys().next().value; L.items.delete(k); L.answers.delete(k); }
      if (any) soon();
    }
  }
  // The site's own count of requests (the same headers Lodestone's price checks read).
  function noteLimits(url, get) {
    const m = API.exec(url);
    if (!m) return;
    const rules = get('x-rate-limit-ip'), state = get('x-rate-limit-ip-state');
    const arules = get('x-rate-limit-account'), astate = get('x-rate-limit-account-state');
    if ((rules && state) || (arules && astate)) L.limits[m[1]] = { rules: rules || '', state: state || '', arules: arules || '', astate: astate || '' };
  }
  const ofetch = window.fetch;
  window.fetch = function (input, init) {
    const url = String((input && input.url) || input || '');
    const hit = API.test(url);
    if (hit && init && init.body) noteQuery(init.body);
    const p = ofetch.apply(this, arguments);
    if (WHISPER.test(url)) { const body = init && init.body; p.then((res) => res.clone().json().then((j) => noteWhisper(body, j)).catch(() => {})).catch(() => {}); }
    if (hit) p.then((res) => {
      try { noteLimits(url, (h) => res.headers.get(h)); } catch (e) { /* no headers */ }
      return res.clone().json().then((j) => noteAnswer(url, j)).catch(() => {});
    }).catch(() => {});
    return p;
  };
  // Live search: the site keeps a websocket open and fetches each new listing it announces.
  const OWS = window.WebSocket;
  if (OWS) {
    const WS = function (url, protocols) {
      const ws = protocols === undefined ? new OWS(url) : new OWS(url, protocols);
      if (/live/i.test(String(url))) {
        ws.addEventListener('open', () => { L.liveOpen = true; L.events.push({ t: 'live_on', body: L.query, url: location.href }); });
        ws.addEventListener('close', () => { L.liveOpen = false; L.events.push({ t: 'live_off' }); });
        ws.addEventListener('message', (e) => {
          try { const j = JSON.parse(e.data); for (const id of (j && j.new) || []) if (typeof id === 'string') L.liveIds.add(id); } catch (x) { /* another kind of message */ }
          while (L.liveIds.size > 300) L.liveIds.delete(L.liveIds.values().next().value);
        });
      }
      return ws;
    };
    WS.prototype = OWS.prototype;
    for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) WS[k] = OWS[k];
    window.WebSocket = WS;
  }
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__lsUrl = String(url || ''); return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (this.__lsUrl && WHISPER.test(this.__lsUrl)) {
      this.addEventListener('load', () => {
        try { noteWhisper(body, typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)); } catch (e) { /* not JSON */ }
      });
    }
    if (this.__lsUrl && API.test(this.__lsUrl)) {
      if (body) noteQuery(body);
      this.addEventListener('load', () => {
        try { noteLimits(this.__lsUrl, (h) => this.getResponseHeader(h)); } catch (e) { /* no headers */ }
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
.ls-acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.ls-btn{font:12px/18px Verdana,sans-serif;padding:1px 7px;color:#ddd;background:#222;border:1px solid #444;border-radius:2px;cursor:pointer;white-space:nowrap}
.ls-btn:hover{background:#090909;border-color:#252525}
.ls-btn.on{color:#e2c27a;border-color:#7a5a12}
.ls-stag{font:11px/18px Verdana,sans-serif;padding:1px 6px;border:1px solid;border-radius:2px;white-space:nowrap}
.ls-tag-now{color:#e2c27a;border-color:#7a5a12;background:#1c1609}
.ls-tag-bad{color:#e09a8a;border-color:#6b3f35;background:#241310}
.ls-tag-good{color:#8fd18f;border-color:#3f6b3f;background:#14240f}
.ls-modbtns{position:absolute;top:50%;right:40px;transform:translateY(-50%);display:none;gap:2px}
.ls-host:hover .ls-modbtns{display:inline-flex}
.ls-modbtns .ls-btn{padding:0 5px;font-size:11px;line-height:15px}
.ls-new{display:inline-block;margin-left:6px;padding:0 4px;font:10px/15px Verdana,sans-serif;color:#ffe9a8;background:#7a5a12;border-radius:2px;vertical-align:2px}
.ls-fold{margin-top:5px;font-size:12px;color:#a38d6d;font-family:Verdana,sans-serif}
.ls-fold .ls-two{color:#e0a060}
.ls-link{color:#c9a882;cursor:pointer;text-decoration:underline}
.ls-folded,.ls-ignored{display:none!important}
.ls-ignored-shown{opacity:.45}
.ls-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:6px 10px;margin:0 0 6px;border:1px solid #3a3326;background:#0d0b08;font:12px Verdana,sans-serif;color:#a38d6d}
.ls-pin{display:inline-flex;align-items:center;gap:5px;padding:1px 6px;border:1px solid #4d4230;background:#14110c;color:#e8dfe2;cursor:pointer}
.ls-pin img{width:20px;height:auto}
.ls-pin .ls-x{color:#8a8a8a;margin-left:2px}
.ls-pin .ls-x:hover{color:#e06a5a}
.resultset>div.row.ls-focus{outline:2px solid #e2c27a;outline-offset:-2px;box-shadow:0 0 18px rgba(226,194,122,.45);transition:box-shadow .3s}
.ls-flash{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;padding:6px 12px;background:#14110c;border:1px solid #7a5a12;color:#e8dfe2;font:13px Verdana,sans-serif}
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

  // ---- step 3: buttons on each listing ----
  const POE2 = /(^|\.)pathofexile2\.com$/.test(location.hostname) || location.pathname.startsWith('/trade2');
  const SHORT = { exalted: 'ex', divine: 'div', chaos: 'c' };
  function priceText(p) { return p && p.amount ? p.amount + ' ' + (SHORT[p.currency] || p.currency) : ''; }
  function modTexts(it) {
    const out = [];
    for (const k of ['implicitMods', 'fracturedMods', 'explicitMods', 'desecratedMods', 'craftedMods', 'runeMods', 'enchantMods'])
      for (const m of it[k] || []) { const t = typeof m === 'string' ? m : m && m.description; if (t) out.push(plain(t)); }
    return out;
  }
  function seller(r) { return (r.listing && r.listing.account && r.listing.account.name) || ''; }
  function isUnique(it) { return it.rarity === 'Unique' || it.frameType === 3; }
  function flash(text) {
    const f = el('div', 'ls-flash', text);
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 2200);
  }
  function btn(text, title, onClick, cls) {
    const b = el('button', 'ls-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button'; b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(b); });
    return b;
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(() => copyOld(text));
    copyOld(text); return Promise.resolve();
  }
  function copyOld(text) {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* nothing */ } t.remove();
  }
  function pinOf(r) {
    const it = r.item || {};
    return { id: r.id, name: plain(it.name) || plain(it.typeLine), base: it.baseType || it.typeLine || '', price: priceText(r.listing && r.listing.price),
      seller: seller(r), art: it.icon || '', url: location.href, mods: modTexts(it).slice(0, 16), at: Date.now() };
  }
  // The search without the parts the site fills in itself.
  function bare(q) { const c = JSON.parse(JSON.stringify(q || {})); delete c.status; return c; }
  function wishItem(r) {
    const it = r.item || {}, p = r.listing && r.listing.price, d = L.data;
    const base = it.baseType || it.typeLine || '';
    const worth = d && p && d.rates[p.currency] ? p.amount * d.rates[p.currency] : 0;
    const u = isUnique(it);
    const q = u ? { name: plain(it.name), type: base } : L.query && L.query.query ? bare(L.query.query) : { type: base };
    return { id: 'trade-' + String(r.id).slice(0, 12), icon: base, art: it.icon || undefined, name: u ? plain(it.name) : base + ': like ' + plain(it.name || base),
      kind: u ? 'unique' : String(it.rarity || 'rare').toLowerCase(), cost: priceText(p), div: d && d.divine ? Math.round((worth / d.divine) * 100) / 100 : 0,
      what: modTexts(it).slice(0, 8).join(' · '), buy: [{ label: u ? 'Buy' : 'Like this', q }] };
  }
  function pages(it) {
    const name = isUnique(it) ? plain(it.name) : (it.baseType || it.typeLine || '');
    const wiki = name.replace(/ /g, '_'), db = name.replace(/'/g, '').replace(/ /g, '_');
    return POE2 ? { wiki: 'https://www.poe2wiki.net/wiki/' + encodeURIComponent(wiki), db: 'https://poe2db.tw/us/' + encodeURIComponent(db) }
      : { wiki: 'https://www.poewiki.net/wiki/' + encodeURIComponent(wiki), db: 'https://poedb.tw/us/' + encodeURIComponent(db) };
  }

  // Step 6: what you've had to do with this listing or its seller: a whisper going on now (with its timer), else
  // the seller's record.
  function sellerTag(r) {
    const who = seller(r);
    const c = (L.marks.contacts || []).find((x) => x.id === r.id) || (L.marks.contacts || []).find((x) => who && x.account === who);
    if (c) {
      const words = { waiting: '✉ Whispered', answered: '💬 Answered you', afk: '✉ AFK (the game\'s auto-reply)', offline: '✉ Not online', met: '✓ In your area',
        visiting: '→ You went to them', silent: '⌛ No answer in 2 minutes', going: '→ Travelling', there: '→ At their shop', back: '→ Back from their shop',
        bought: '✓ Bought', not: 'Not bought' }[c.state] || '✉ Whispered';
      return { text: words, cls: c.state === 'silent' || c.state === 'offline' ? 'ls-tag-bad' : c.state === 'bought' ? 'ls-tag-good' : 'ls-tag-now',
        at: c.state === 'waiting' ? c.at : 0, wait: c.wait || 120 };
    }
    const s = (L.marks.sellers || {})[who];
    if (!s) return null;
    if (s.b) return { text: '✓ You bought from them' + (s.b > 1 ? ' (' + s.b + '×)' : ''), cls: 'ls-tag-good' };
    if ((s.s || 0) > (s.a || 0)) return { text: '⌛ Didn\'t answer you' + (s.s > 1 ? ' (' + s.s + '×)' : ''), cls: 'ls-tag-bad' };
    if (s.a) return { text: '💬 Answered you before', cls: 'ls-tag-now' };
    if (s.w && Date.now() / 1000 - (s.last || 0) < 3600) return { text: '✉ You whispered them', cls: 'ls-tag-now' };
    return null;
  }
  // "1:23 left" on a whisper's tag, ticking (cheap: only those few spans).
  function tick() {
    for (const t of document.querySelectorAll('.ls-timer[data-at]')) {
      const left = Math.max(0, Number(t.dataset.at) + Number(t.dataset.wait) - Math.floor(Date.now() / 1000));
      t.textContent = left > 0 ? ' · ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' left' : ' · no answer yet';
    }
  }
  setInterval(tick, 1000);

  function actions(row, r) {
    const id = r.id, it = r.item || {}, who = seller(r);
    const pinned = L.marks.pins.some((x) => x.id === id);
    const ignored = L.marks.ignored.some((x) => x.account === who);
    const box = row.querySelector('.ls-acts');
    const tag = sellerTag(r);
    const sig = (pinned ? 'p' : '') + (ignored ? 'i' : '') + (tag ? tag.text + tag.at : '');
    if (box && box.dataset.sig === sig) return;
    if (box) box.remove();
    const b = el('div', 'ls-acts'); b.dataset.sig = sig;
    if (tag) {
      const t = el('span', 'ls-stag ' + tag.cls, tag.text);
      t.title = 'Lodestone keeps track of the sellers you whisper (Trades box, side list › Ignored)';
      if (tag.at) { const tm = el('span', 'ls-timer', ''); tm.dataset.at = tag.at; tm.dataset.wait = tag.wait; t.appendChild(tm); }
      b.append(t);
    }
    b.append(btn(pinned ? '★ Pinned' : '☆ Pin', pinned ? 'Unpin it' : 'Keep it at the top of the trade page, whatever you search next', () => {
      if (pinned) { L.marks.pins = L.marks.pins.filter((x) => x.id !== id); L.events.push({ t: 'unpin', id }); }
      else { const p = pinOf(r); L.marks.pins = [p, ...L.marks.pins]; L.events.push({ t: 'pin', pin: p }); }
      soon();
    }, pinned ? 'on' : ''));
    b.append(btn('+ Wishlist', 'Add it to the wishlist shown beside the trade site', (x) => {
      L.events.push({ t: 'wish', item: wishItem(r) }); x.textContent = '✓ Added'; x.classList.add('on');
    }));
    b.append(btn('Copy for PoB', 'Copy the item, to paste into Path of Building (Items, Create custom, Ctrl+V)', (x) => {
      const a = L.answers.get(id);
      if (!a || !a.text) { flash('One moment: Lodestone is still reading this listing'); return; }
      copy(a.text).then(() => { x.textContent = '✓ Copied'; setTimeout(() => { x.textContent = 'Copy for PoB'; }, 1800); });
    }));
    if (who) b.append(btn(ignored ? 'Stop ignoring' : '⦸ Seller', ignored ? 'Show ' + who + "'s listings again" : 'Hide every listing from ' + who, () => {
      if (ignored) { L.marks.ignored = L.marks.ignored.filter((x) => x.account !== who); L.events.push({ t: 'unignore', account: who }); }
      else { L.marks.ignored = [{ account: who, at: Date.now() / 1000 }, ...L.marks.ignored]; L.events.push({ t: 'ignore', account: who }); flash('Hidden: listings from ' + who); }
      soon();
    }));
    const pg = pages(it);
    b.append(btn('Wiki', 'Open its wiki page in your browser', () => L.events.push({ t: 'open', url: pg.wiki })));
    b.append(btn('PoEDB', 'Open its PoEDB page in your browser', () => L.events.push({ t: 'open', url: pg.db })));
    (row.querySelector('.right') || row).appendChild(b);
  }

  // "Listed 3 minutes ago": a small "new" next to the price.
  function newBadge(row, r) {
    const t = Date.parse((r.listing && r.listing.indexed) || '');
    const box = row.querySelector('[data-field="price"]') || row.querySelector('.price');
    const old = box && box.querySelector('.ls-new');
    const fresh = isFinite(t) && Date.now() - t < 5 * 60 * 1000;
    if (old && !fresh) old.remove();
    if (!box || old || !fresh) return;
    const n = el('span', 'ls-new', 'new'); n.title = 'Listed in the last 5 minutes';
    const first = box.querySelector('br');
    if (first) box.insertBefore(n, first); else box.appendChild(n);
  }

  // + and − on each mod: search again with this mod (at least this roll), or without it.
  function value(text) {
    const n = numbers(text);
    // A minus mod ("-10% to Cold Resistance") has no sensible "at least".
    if (!n.length || n[0] < 0) return null;
    const v = n.map(Math.abs);
    return Math.floor(/\d+(?:\.\d+)? to [+-]?\d/.test(text) && v.length >= 2 ? (v[0] + v[1]) / 2 : v[0]);
  }
  async function unpack(state) {
    const b64 = state.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
    return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  async function pack(v) {
    const gz = new Blob([JSON.stringify(v)]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(gz).arrayBuffer());
    let bin = ''; for (const x of bytes) bin += String.fromCharCode(x);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // The new PoE 2 site keeps the search in its address: /trade/search/poe2/<league>/<packed query>.
  async function currentQuery() {
    if (L.query && L.query.query) return JSON.parse(JSON.stringify(L.query));
    const parts = location.pathname.split('/');
    if (/pathofexile2\.com$/.test(location.hostname) && parts[2] === 'search' && parts[5]) {
      try { return { query: await unpack(parts[5]) }; } catch (e) { return null; }
    }
    return null;
  }
  async function searchAgain(id, more, v) {
    const body = await currentQuery();
    if (!body || !body.query) { flash('Search once with the Search button first'); return; }
    const q = body.query;
    q.stats = q.stats || [];
    let and = q.stats.find((g) => (g.type || 'and') === 'and' && !g.disabled);
    const has = and && (and.filters || []).find((f) => f.id === id);
    if (more) {
      if (!and) { and = { type: 'and', filters: [] }; q.stats.unshift(and); }
      if (has) { has.value = Object.assign({}, has.value, v != null ? { min: v } : {}); has.disabled = false; }
      else and.filters.push(v != null ? { id, value: { min: v }, disabled: false } : { id, disabled: false });
    } else if (has) and.filters = and.filters.filter((f) => f.id !== id);
    else {
      let not = q.stats.find((g) => g.type === 'not' && !g.disabled);
      if (!not) { not = { type: 'not', filters: [] }; q.stats.push(not); }
      if (!not.filters.some((f) => f.id === id)) not.filters.push({ id });
    }
    const parts = location.pathname.split('/');
    let url = null;
    if (/pathofexile2\.com$/.test(location.hostname) && parts[2] === 'search' && parts[4]) url = '/trade/search/' + parts[3] + '/' + parts[4] + '/' + await pack(q);
    else if (parts[1] === 'trade2' && parts[4]) url = '/trade2/search/' + parts[3] + '/' + parts[4] + '?q=' + encodeURIComponent(JSON.stringify(body));
    else if (parts[1] === 'trade' && parts[3]) url = '/trade/search/' + parts[3] + '?q=' + encodeURIComponent(JSON.stringify(body));
    if (!url) { flash("Couldn't make that search here"); return; }
    location.href = url;
  }
  function modButtons(row) {
    for (const { line, id, text } of modLines(row)) {
      if (!id || line.querySelector('.ls-modbtns')) continue;
      const sid = id.replace(/^(fractured|desecrated)\./, 'explicit.');
      const v = value(text);
      line.classList.add('ls-host');
      const g = el('span', 'ls-modbtns');
      g.append(btn('+', v != null ? 'Search again for items with this, at least ' + v : 'Search again for items with this', () => searchAgain(sid, true, v)));
      g.append(btn('−', L.searched.has(sid) ? 'Search again without this mod' : 'Search again for items without this mod', () => searchAgain(sid, false, null)));
      line.appendChild(g);
    }
  }

  // One seller's copies of the same item: the first stays, the rest fold under it ("2 more at 5 ex, 6 ex").
  function sameItem(r) {
    const it = r.item || {};
    return seller(r) + '|' + (it.name || '') + '|' + (it.typeLine || '') + '|' + modTexts(it).join('|');
  }
  function fold(rows) {
    const groups = new Map();
    for (const { row, r } of rows) {
      const k = sameItem(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ row, r });
    }
    for (const [k, g] of groups) {
      const first = g[0].row;
      let note = first.querySelector('.ls-fold');
      const open = L.unfolded.has(k);
      g.forEach(({ row }, i) => row.classList.toggle('ls-folded', i > 0 && !open));
      const prices = g.slice(1).map(({ r }) => priceText(r.listing && r.listing.price)).filter(Boolean);
      const sig = g.length + '|' + open + '|' + prices.join(',');
      if (note && note.dataset.sig === sig) continue;
      if (note) note.remove();
      if (g.length < 2) continue;
      note = el('div', 'ls-fold'); note.dataset.sig = sig;
      const two = new Set([priceText(g[0].r.listing && g[0].r.listing.price), ...prices]).size > 1;
      note.append(el('span', two ? 'ls-two' : '', 'Same seller, same item: ' + (g.length - 1) + ' more' + (prices.length ? ' at ' + prices.join(', ') : '') + (two ? ' (two prices)' : '') + ' · '));
      const t = el('span', 'ls-link', open ? 'fold them' : 'show them');
      t.addEventListener('click', (e) => { e.stopPropagation(); if (open) L.unfolded.delete(k); else L.unfolded.add(k); soon(); });
      note.append(t);
      (first.querySelector('.right') || first).appendChild(note);
    }
  }

  // Above the results: what you pinned, and how many listings your ignore list hid.
  function topBar(hidden) {
    const rs = document.querySelector('.resultset');
    if (!rs || !rs.parentNode) return;
    let bar = rs.parentNode.querySelector(':scope > .ls-top');
    const pins = L.marks.pins || [];
    const qs = L.query && L.query.query ? JSON.stringify(L.query.query) : '';
    const sig = pins.map((p) => p.id).join(',') + '|' + hidden + '|' + L.showIgnored + '|' + L.marks.ignored.length + '|' + qs + '|' + L.savedNow;
    if (bar && bar.dataset.sig === sig && bar.nextSibling === rs) return;
    if (bar) bar.remove();
    if (!pins.length && !hidden && !L.showIgnored && !qs) return;
    bar = el('div', 'ls-top'); bar.dataset.sig = sig;
    if (qs) {
      const saved = L.savedNow === qs;
      bar.append(btn(saved ? '★ Saved' : '☆ Save this search', saved ? "It's in Favourites in Lodestone's side list" : "Keep this search in Favourites in Lodestone's side list", () => {
        if (saved) return;
        L.events.push({ t: 'save', league: L.league, body: L.query }); L.savedNow = qs; flash('Saved: it is in Favourites in the side list'); soon();
      }, saved ? 'on' : ''));
    }
    if (pins.length) {
      bar.append(el('span', null, '★ Pinned (' + pins.length + '):'));
      for (const p of pins.slice(0, 12)) {
        const c = el('span', 'ls-pin');
        c.title = [p.name + (p.base && p.base !== p.name ? ', ' + p.base : ''), ...(p.mods || []), p.seller ? 'Seller: ' + p.seller : '', 'Click: back to the search it came from'].filter(Boolean).join('\n');
        if (p.art) c.append(img(p.art));
        c.append(el('span', null, p.name + (p.price ? ' · ' + p.price : '')));
        const x = el('span', 'ls-x', '×'); x.title = 'Unpin';
        x.addEventListener('click', (e) => { e.stopPropagation(); L.marks.pins = L.marks.pins.filter((y) => y.id !== p.id); L.events.push({ t: 'unpin', id: p.id }); soon(); });
        c.append(x);
        c.addEventListener('click', () => { if (p.url && p.url !== location.href) location.href = p.url; });
        bar.append(c);
      }
    }
    if (hidden || L.showIgnored) {
      const h = el('span', null, L.showIgnored ? 'Showing sellers you ignore (dimmed) · ' : 'Hidden: ' + hidden + ' from sellers you ignore · ');
      const t = el('span', 'ls-link', L.showIgnored ? 'hide them' : 'show them');
      t.addEventListener('click', () => { L.showIgnored = !L.showIgnored; soon(); });
      h.append(t);
      h.style.marginLeft = 'auto';
      bar.append(h);
    }
    rs.parentNode.insertBefore(bar, rs);
  }

  function draw() {
    addStyle();
    const rows = document.querySelectorAll('.resultset > div.row[data-id]');
    L.stats.rows = rows.length;
    let done = 0, hidden = 0;
    const shown = [];
    const ignored = new Set((L.marks.ignored || []).map((x) => x.account));
    rows.forEach((row) => {
      if (row.classList.contains('exchange')) return;
      const r = L.items.get(row.getAttribute('data-id'));
      if (!r) return;
      try {
        const off = ignored.has(seller(r));
        row.classList.toggle('ls-ignored', off && !L.showIgnored);
        row.classList.toggle('ls-ignored-shown', off && L.showIgnored);
        if (off && !L.showIgnored) hidden++;
        if (!off) shown.push({ row, r });
        priceLine(row, r); mods(row, r); modButtons(row); actions(row, r); newBadge(row, r);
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
    try { fold(shown); topBar(hidden); } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    L.stats.done = done;
    L.stats.hidden = hidden;
  }
  // The site redraws its results (new pages, "load more", sorting): draw again after each change.
  const watch = () => new MutationObserver((ms) => { if (ms.some((m) => m.addedNodes.length)) soon(); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();
