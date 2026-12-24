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
//     "Next cheapest" scrolls to the next listing worth whispering;
//   - step 7, search helpers: Ctrl+V an item copied in game searches for it (the stats Ctrl+D would pick), tiers on
//     each stat filter's minimum (click it: T1, T2… fill in that tier's lowest roll), Quick filters above the results
//     (instant buyout, corrupted or not, quality, listed today, your own saved sets), typed shortcuts ("q;20 ilvl;86",
//     Enter), Shift+F (add a stat filter) and Shift+S (search), and "~" put in front of what you type in the site's
//     search boxes so partial words match.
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
    tierTables: {},        // step 7: page context key -> { "explicit|+# to maximum Life": [{ t, lvl, min, max }] }
    tierAsked: {},         // context key -> when Lodestone was last asked
    tierWhat: {},          // context key -> the item kind the tiers are for ("armour.chest", "Zodiac Leather")
    quickMore: (() => { try { return localStorage.getItem('lodestone-more') === 'on'; } catch (e) { return false; } })(),
    fuzzy: (() => { try { return localStorage.getItem('lodestone-fuzzy') !== 'off'; } catch (e) { return true; } })(),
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
      try { const a = JSON.parse(localStorage.getItem('ls-asked')) || []; if (a.length) { localStorage.removeItem('ls-asked'); for (const x of a) e.push(Object.assign({ t: 'asked' }, x)); } } catch (x) { /* none */ }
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
    // Step 7: Lodestone's answers. A search to go to (a pasted item), something to say, a stat filter's tiers.
    go(body, note, league) { go(body, note, league); },
    say(text) { flash(text, 4000); },
    setTiers(key, table, what) {
      this.tierTables[key] = Object.assign(this.tierTables[key] || {}, table || {});
      if (what) this.tierWhat[key] = what;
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
    const said = parseRules(rules, arules);
    if (said.length) keep('ls-rules', Object.assign(kept('ls-rules', {}), { [m[1]]: said }));
    if ((rules && state) || (arules && astate)) L.limits[m[1]] = { rules: rules || '', state: state || '', arules: arules || '', astate: astate || '' };
  }
  // ---- taking turns ---- (23 Dec 2026: two buy links opened together got him limited for a minute. The site takes 3
  // searches in 5 seconds per account and counted 4, all from these tabs.) A request that would go over waits its turn
  // instead of being sent; every trade tab shares the list, in the browser's own storage. Each search is also written
  // down (`asked`, for trade_asked.log), kept over a page change, to see which page asks twice.
  // turns:start (tools/night/turns.test.mjs runs this part)
  const TURNS = { search: [[3, 5]], fetch: [] }; // until the site's own answer says what its limits are
  /** When a request may go: `sent` are the times (ms) of those before it, `rules` [[how many, in seconds]...]. */
  function turnAt(sent, rules, now) {
    let at = now;
    for (const [max, secs] of rules) {
      // The short limits only: a full 5 minutes isn't waited for, the site says so itself.
      if (secs > 15 || max < 1) continue;
      const s = sent.filter((t) => t > now - secs * 1000 - 400).sort((a, b) => a - b);
      if (s.length >= max) at = Math.max(at, s[s.length - max] + secs * 1000 + 400);
    }
    return at;
  }
  // turns:end
  const kept = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) || or; } catch (e) { return or; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full, or private mode */ } };
  function parseRules(...all) { return all.filter(Boolean).flatMap((r) => r.split(',').map((x) => x.split(':').map(Number))).filter((x) => x[0] > 0 && x[1] > 0).map((x) => [x[0], x[1]]); }
  /** How long this request has to wait (ms), its place kept. */
  function takeTurn(url, body) {
    const m = API.exec(url), kind = m && m[1];
    if (!kind) return 0;
    const now = Date.now(), all = kept('ls-turns', {}), rules = kept('ls-rules', {})[kind] || TURNS[kind] || [];
    const sent = (all[kind] || []).filter((t) => t > now - 60000 && t < now + 60000);
    const at = Math.min(turnAt(sent, rules, now), now + 12000);
    all[kind] = [...sent, at].slice(-60);
    keep('ls-turns', all);
    if (kind === 'search') {
      let what = '';
      try { const q = JSON.parse(body).query || {}; what = [q.name, q.type, q.term].map((x) => (x && x.option) || x).filter((x) => typeof x === 'string').join(' '); } catch (e) { /* looked up by its id */ }
      const nav = performance.getEntriesByType('navigation')[0];
      keep('ls-asked', [...kept('ls-asked', []), { at: now, what: what.slice(0, 80), held: at - now, how: body ? 'new' : 'by id', id: idOf(url), page: (nav && nav.type) || '', since: Math.round(performance.now()) }].slice(-40));
    }
    if (at - now > 1500) { try { flash('Waiting ' + Math.ceil((at - now) / 1000) + ' seconds: the trade site only takes a few searches at once'); } catch (e) { /* the page isn't up yet */ } }
    return at - now;
  }
  /** The end of a lookup's address, shortened: what kind of id it is. */
  function idOf(url) { const s = url.split(/[?#]/)[0].split('/').pop() || ''; return s.slice(0, 14) + ' (' + s.length + ' long)'; }
  /** The site's answer to a search, beside it in the record: its status and its count after it. */
  function noteAsked(url, status, get) {
    const m = API.exec(url);
    if (!m || m[1] !== 'search') return;
    keep('ls-asked', [...kept('ls-asked', []), { at: Date.now(), got: status, id: idOf(url), count: [get('x-rate-limit-account-state'), get('x-rate-limit-ip-state')].filter(Boolean).join(' / ').slice(0, 80) }].slice(-40));
  }
  const hold = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const ofetch = window.fetch;
  window.fetch = function (input, init) {
    const url = String((input && input.url) || input || '');
    const hit = API.test(url);
    if (hit && init && init.body) noteQuery(init.body);
    const wait = hit ? takeTurn(url, init && init.body) : 0;
    const p = wait > 0 ? hold(wait).then(() => ofetch.apply(window, arguments)) : ofetch.apply(this, arguments);
    if (WHISPER.test(url)) { const body = init && init.body; p.then((res) => res.clone().json().then((j) => noteWhisper(body, j)).catch(() => {})).catch(() => {}); }
    if (hit) p.then((res) => {
      try { noteLimits(url, (h) => res.headers.get(h)); noteAsked(url, res.status, (h) => res.headers.get(h)); } catch (e) { /* no headers */ }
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
        try { noteLimits(this.__lsUrl, (h) => this.getResponseHeader(h)); noteAsked(this.__lsUrl, this.status, (h) => this.getResponseHeader(h)); } catch (e) { /* no headers */ }
        try { noteAnswer(this.__lsUrl, typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)); } catch (e) { /* not JSON */ }
      });
      const wait = takeTurn(this.__lsUrl, body);
      if (wait > 0) { hold(wait).then(() => { try { XS.call(this, body); } catch (e) { /* given up meanwhile */ } }); return undefined; }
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
.ls-eq img{height:20px!important;width:auto!important;vertical-align:middle;margin:0 1px!important;padding:0!important;position:static!important}
.ls-tag{display:table;font-size:13px;line-height:18px;padding:1px 6px;margin-top:4px;border:1px solid;font-family:Verdana,sans-serif}
.ls-cheap{color:#8fd18f;border-color:#3f6b3f;background:#14240f}
.ls-fair{color:#a38d6d;border-color:#4d4230;background:#14110c}
.ls-host{position:relative;padding-left:88px!important;padding-right:52px!important}
.ls-hl{background:#8a560959!important;color:#fff8e1!important}
.ls-tier,.ls-roll{position:absolute;top:50%;transform:translateY(-50%);font-family:Verdana,sans-serif;font-size:12px;line-height:17px;pointer-events:auto}
.ls-tier{left:6px;min-width:22px;text-align:center;border-radius:2px;padding:0 3px}
.ls-roll{right:6px;color:#b3aca0}
.ls-side{position:absolute;top:50%;transform:translateY(-50%);left:41px;font-family:Verdana,sans-serif;font-size:12px;line-height:17px}
.ls-pre{color:#8fb8e8!important}.ls-suf{color:#e0b070!important}
.ls-t1{background:#7a5a12;color:#ffe9a8}.ls-t2{background:#4d4d4d;color:#eee}.ls-t3{background:#3a2c20;color:#c9a882}.ls-tn{background:#2a2a2a;color:#c4c4c4}
.ls-vs{margin:8px auto 2px;max-width:560px;border:1px solid #3a3326;background:#0d0b08;padding:7px 11px;font-family:Verdana,sans-serif;font-size:13px;line-height:1.55;text-align:left;color:#a38d6d}
.ls-vs-h{display:flex;gap:8px;align-items:center}
.ls-vs-h img{width:24px;height:auto;flex:none}
.ls-verdict{margin-left:auto;white-space:nowrap}
.ls-vs .up{color:#8fd18f}.ls-vs .down{color:#e06a5a}
.ls-vs-c span{display:inline-block;margin-right:12px}
.ls-vs-c .ls-more{color:#b3aca0;cursor:help}
.ls-vs-note{font-size:13px;color:#c9a882}
.ls-sum{margin:8px auto 2px;max-width:820px;border-top:1px solid #3a3326;padding:7px 4px 0;font-family:Verdana,sans-serif;font-size:13px;line-height:1.65;text-align:center;color:#b8a27f}
.ls-sum span{display:inline-block;margin:0 8px}
.ls-twice{display:none!important}
.ls-sum .ls-asked,.ls-sum .ls-asked b{color:#ffd77a}
.ls-sum b{font-weight:400;font-size:14px;color:#fff8e1}
.ls-wish{box-shadow:inset 3px 0 0 #c8a24a;outline:1px solid #8a6a2a;outline-offset:-1px}
.ls-wishtag{display:flex;align-items:center;gap:5px;margin-top:6px;color:#e2c27a;font:13px/18px Verdana,sans-serif}
.ls-wishtag img{width:26px;height:auto}
.ls-acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.ls-btn{font:13px/20px Verdana,sans-serif;padding:1px 7px;color:#ddd;background:#222;border:1px solid #444;border-radius:2px;cursor:pointer;white-space:nowrap}
.ls-btn:hover{background:#090909;border-color:#252525}
.ls-btn.on{color:#e2c27a;border-color:#7a5a12}
.ls-stag{font:13px/18px Verdana,sans-serif;padding:1px 6px;border:1px solid;border-radius:2px;white-space:nowrap}
.ls-tag-now{color:#e2c27a;border-color:#7a5a12;background:#1c1609}
.ls-tag-bad{color:#e09a8a;border-color:#6b3f35;background:#241310}
.ls-tag-good{color:#8fd18f;border-color:#3f6b3f;background:#14240f}
.ls-modbtns{position:absolute;top:50%;right:50px;transform:translateY(-50%);display:none;gap:2px}
.ls-host:hover .ls-modbtns{display:inline-flex}
.ls-modbtns .ls-btn{padding:0 6px;font-size:13px;line-height:17px}
.ls-new{display:inline-block;margin-left:6px;padding:0 5px;font:12px/17px Verdana,sans-serif;color:#ffe9a8;background:#7a5a12;border-radius:2px;vertical-align:2px}
.ls-fold{margin-top:6px;font-size:13px;line-height:1.5;color:#a38d6d;font-family:Verdana,sans-serif}
.ls-fold .ls-two{color:#e0a060}
.ls-link{color:#c9a882;cursor:pointer;text-decoration:underline}
.ls-folded,.ls-ignored{display:none!important}
.ls-ignored-shown{opacity:.45}
.ls-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:6px 10px;margin:0 0 6px;border:1px solid #3a3326;background:#0d0b08;font:13px Verdana,sans-serif;color:#b8a27f}
.ls-pin{display:inline-flex;align-items:center;gap:5px;padding:1px 6px;border:1px solid #4d4230;background:#14110c;color:#e8dfe2;cursor:pointer}
.ls-pin img{width:20px;height:auto}
.ls-pin .ls-x{color:#b3aca0;margin-left:2px}
.ls-pin .ls-x:hover{color:#e06a5a}
.resultset>div.row.ls-focus{outline:2px solid #e2c27a;outline-offset:-2px;box-shadow:0 0 18px rgba(226,194,122,.45);transition:box-shadow .3s}
.ls-quickrow{flex-basis:100%;display:flex;flex-wrap:wrap;align-items:center;gap:5px 6px;padding-top:6px;border-top:1px solid #2a251c}
.ls-quick-h{color:#a38d6d}
.ls-set{color:#e2c27a}
.ls-quick{font:13px/20px Verdana,sans-serif;width:230px;padding:1px 6px;color:#e8dfe2;background:#000;border:1px solid #444;border-radius:2px}
.ls-quick:focus{outline:none;border-color:#7a5a12}
.ls-money{display:flex;align-items:center;gap:6px;padding:7px 10px;margin:6px 0;border:1px solid #3a3326;background:#0d0b08;font:13px Verdana,sans-serif;color:#a38d6d}
.ls-money b{color:#e2c27a;font-weight:normal;margin-right:4px}
.ls-money input{width:64px;box-sizing:border-box;padding:3px 6px;font:14px/20px Verdana,sans-serif;text-align:center;color:#fff8e1;background:#000;border:1px solid #4d4230;border-radius:2px}
.ls-money input:focus{outline:none;border-color:#c8a24a}
.ls-money input::placeholder{color:#8f8778}
.ls-common{flex-wrap:wrap;gap:7px 14px;margin-top:-7px}
.ls-common label{display:inline-flex;align-items:center;gap:6px;margin:0;font:inherit;color:#b8a27f;white-space:nowrap;cursor:text}
.ls-common label.on{color:#ffe9a8}
.ls-common input{width:56px}
.ls-common label.on input{border-color:#c8a24a}
.ls-orb{display:inline-flex;align-items:center;gap:5px;font:13px/20px Verdana,sans-serif;padding:2px 9px;color:#bbb;background:#14110c;border:1px solid #3a3326;border-radius:2px;cursor:pointer}
.ls-orb img{width:20px;height:20px}
.ls-orb:hover{border-color:#7a5a12}
.ls-orb.on{color:#ffe9a8;border-color:#c8a24a;background:#241c0c}
input.minmax.ls-has-tiers{box-shadow:inset 0 -2px 0 #7a5a12;cursor:pointer}
.ls-tiers{position:fixed;z-index:99998;min-width:200px;max-height:340px;overflow:auto;background:#0d0b08;border:1px solid #7a5a12;box-shadow:0 6px 18px rgba(0,0,0,.6);font:13px/20px Verdana,sans-serif;color:#e8dfe2;padding:3px 0}
.ls-tiers-h{padding:2px 9px 4px;color:#b8a27f;font-size:12px;border-bottom:1px solid #2a251c;margin-bottom:2px}
.ls-tiers-row{display:flex;align-items:center;gap:8px;padding:2px 9px;cursor:pointer}
.ls-tiers-row:hover{background:#1c1609}
.ls-tiers-row.on{background:#241c0c}
.ls-tchip{min-width:24px;text-align:center;border-radius:2px;padding:0 3px;font-size:12px;line-height:17px}
.ls-tiers-v{flex:1;color:#fff8e1}
.ls-tiers-l{color:#b3aca0;font-size:12px}
/* ---- the site's own look, with a few touches (24 Dec 2026, he picked it: mockups/trade-original-look.html, "the darker
   tone" of the official site and the game's hideout button). Nothing here changes how the site lays out a listing. */
.ls-host{padding-left:42px!important;padding-right:42px!important}
.ls-host>.ls-tier{left:4px;min-width:24px;background:none;color:#8d8d8d;font-size:13px}
.ls-host>.ls-tier[data-ls-p^="P"]{color:#c58f88}.ls-host>.ls-tier[data-ls-p^="S"]{color:#7fb0c6}
html:not(.ls-no-top) .ls-host>.ls-tier.ls-t1{background:#d9a53a;color:#17130a}
.ls-host>.ls-roll,.ls-host>.ls-side{display:none}
/* The site's own "P4" and range (an option on the site) would say it twice: they're in the line's tooltip. */
.ls-host>.lc.l,.ls-host>.lc.r{display:none!important}
.ls-hl{background:linear-gradient(90deg,#0000,#b8862b4d 18%,#b8862b4d 82%,#0000)!important;color:inherit!important}
.ls-hl .lc,.ls-hl .lc *{color:#ffe9a8!important}
.ls-no-search .ls-hl{background:none!important}.ls-no-search .ls-hl .lc,.ls-no-search .ls-hl .lc *{color:inherit!important}
.ls-bo{display:none!important}
.ls-sum{margin:6px 0 0;max-width:none;padding:6px 0 0;border:0;background:linear-gradient(90deg,#0000,#c98a35,#0000) top center/200px 1px no-repeat;font:inherit;line-height:1.35;color:#b9b2a4;text-align:center}
.ls-sum .ls-t{display:block;box-sizing:border-box;width:100%;margin:0;padding:1px 24px;border:0;background:none;font:inherit;color:#b9b2a4;text-align:center;cursor:pointer;position:relative}
.ls-sum .ls-t:hover{background:#ffffff1a;color:#fff}
.ls-sum .ls-t:focus-visible{outline:1px solid #ebbf79}
.ls-sum .ls-t.ls-asked{color:#ffe9a8}
.ls-sum .ls-t.ls-by{background:#ffffff1a;color:#ffe9a8}
.ls-sum .ls-t.ls-by::after{content:" ▼";font-size:.8em}.ls-sum .ls-t.ls-by.ls-asc::after{content:" ▲"}
.ls-sum .ls-open{margin:4px 0 2px;color:#83d7ae}
.ls-no-open .ls-sum .ls-open{display:none}
html:not(.ls-mine) .ls-vs{display:none}
/* The game's own button instead of the words "Travel to Hideout". Its other words ("In demand. Teleport anyway?") show. */
.row[data-ls-hideout] .direct-btn{box-sizing:border-box;width:46px;height:46px;min-width:46px!important;padding:0!important;border:0!important;font-size:0!important;background:url(data:image/png;base64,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) center/44px 44px no-repeat!important}
.row[data-ls-hideout] .direct-btn:hover{filter:brightness(1.3)}
.row[data-ls-hideout] .direct-btn:focus-visible{outline:2px solid #ebbf79}
.row[data-ls-hideout] .direct-btn.expired,.row[data-ls-hideout] .direct-btn.active{width:auto;padding:0 8px 0 50px!important;background-position:left center!important;font-size:12px!important;color:#e9cf9f}
.row[data-ls-hideout] .direct-btn.expired::before{content:none!important}
.row[data-ls-hideout] .direct-btn:disabled{opacity:.75}
.ls-ic{display:inline-flex;align-items:center;justify-content:center;gap:5px}
.ls-ic svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.row .ls-btn.ls-ic{min-width:30px;height:28px;padding:0 6px;background:none;border-color:transparent;color:#8f8f8f;font-size:12px}
.row .ls-btn.ls-ic:hover{background:#222;color:#f1f1ef}
.row .ls-btn.ls-ic.on{color:#ebbf79}
.ls-sort{flex-basis:100%;display:flex;flex-wrap:wrap;align-items:center;gap:7px 8px}
/* The bars above the results, in the same look: a filter in use is a gold box, the rest are small buttons. */
.ls-money,.ls-top{border:0;background:#151b23;color:#c9d0da;font-family:FontinSmallCaps,"Fontin SmallCaps",Verdana,sans-serif;font-variant-ligatures:none;font-size:15px;padding:10px 14px}
.ls-money{margin:8px 0 0;border-radius:9px 9px 0 0;gap:8px}.ls-money.ls-common{margin:0;border-radius:0 0 9px 9px;padding-top:0;gap:7px 8px}
.ls-top{border-radius:9px;margin:0 0 10px;gap:8px 12px}
.ls-money b{color:#c9d0da}
.ls-money input,.ls-quick{background:#0d1219;border-color:#394655;border-radius:6px;font-family:inherit}
.ls-money input:focus,.ls-quick:focus{border-color:#ebbf79}
.ls-orb,.ls-money .ls-btn,.ls-top .ls-btn,.ls-top .ls-pin{font:inherit;font-size:14px;line-height:20px;color:#c9d0da;background:none;border:1px solid #394655;border-radius:16px;padding:4px 12px}
.ls-orb:hover,.ls-money .ls-btn:hover,.ls-top .ls-btn:hover{background:#202832;border-color:#5b6b80}
.ls-orb.on,.ls-money .ls-btn.on,.ls-top .ls-btn.on{color:#ebbf79;border-color:#ebbf79;background:#e6b26218}
.ls-money .ls-chip svg,.ls-top .ls-btn svg{width:14px;height:14px}
.ls-common label.ls-chip{gap:7px;border:1px solid #394655;border-radius:16px;padding:0 4px 0 12px;height:30px;color:#c9d0da}
.ls-common label.ls-chip.on{color:#ebbf79;border-color:#ebbf79;background:#e6b26218}
.ls-common label.ls-chip input{width:48px;height:22px;padding:0 4px;border-color:transparent;font-size:15px}
.ls-money .ls-btn.ls-out{border:0;padding:4px;background:none;min-width:0}
.ls-top .ls-quickrow{flex:1 1 0;border:0;padding:0;gap:7px 8px}
.ls-top .ls-save{border-color:transparent;margin-left:auto}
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
    // What it's worth in the others, side by side: something can be cheaper to pay in one of them (24 Dec, by voice).
    const also = [];
    if (p.currency !== 'divine' && inDivine >= 0.01) also.push([inDivine, d.icons.divine, 'div']);
    if (p.currency !== d.unit) also.push([worth, d.icons.unit, d.unitShort]);
    if (!also.length) return;
    also.forEach(([n, pic, words], i) => { line.append((i ? ' or ' : '≈ ') + num(n) + ' '); if (pic) line.append(img(pic)); line.append(' ' + words); });
    // Uniques poe.ninja prices: the market price, and whether this one is cheap.
    const it = r.item || {};
    if (it.rarity === 'Unique' || it.frameType === 3) {
      const m = d.uniques[(it.name || '') + '|' + (it.typeLine || it.baseType || '')] || d.uniques[(it.name || '') + '|'];
      if (m) {
        const [v, high] = m;
        const ratio = worth / v;
        const words = high ? 'market ' + num(v) + '–' + num(high) + ' ' + d.unitShort : 'market ≈ ' + num(v) + ' ' + d.unitShort;
        // Dear isn't said: a unique's price depends on its rolls (24 Dec, by voice).
        const kind = !high && ratio < 0.6 ? 'cheap' : 'fair';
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
  // affix:start (tested on its own)
  // The prefixes and suffixes on an item: one mod can fill two lines (armour and life), and counts once; a line can be
  // two mods added up. A crafted mod in PoE 1 doesn't say its side. Null for uniques and items without mods to count.
  function affixes(it) {
    if (!it || it.frameType === 3 || it.rarity === 'Unique' || it.frameType === 0 || it.rarity === 'Normal') return null;
    const seen = new Map(), add = (k, m) => { if (m && m.tier) seen.set(m.name + '|' + m.tier + '|' + (m.level || ''), String(m.tier)[0]); };
    const kinds = ['explicit', 'fractured', 'desecrated', 'crafted', 'veiled'];
    for (const k of kinds) for (const line of it[k + 'Mods'] || []) for (const m of (line && line.mods) || []) add(k, m);
    if (!seen.size) for (const k of kinds) for (const m of ((it.extended || {}).mods || {})[k] || []) add(k, m);
    if (!seen.size) return null;
    const n = (c) => [...seen.values()].filter((x) => x === c).length, p = n('P'), s = n('S');
    const magic = it.frameType === 1 || it.rarity === 'Magic', what = String(it.baseType || it.typeLine || '');
    const jewel = (it.properties || []).some((x) => /jewel/i.test(x.name || '')) || /Jewel$/.test(what) || /^(Time-Lost )?(Ruby|Emerald|Sapphire|Diamond)$/.test(what);
    const max = magic ? 1 : jewel ? 2 : 3, other = seen.size - p - s;
    return { p, s, other, max, fixed: !!(it.corrupted || it.mirrored || it.duplicated) };
  }
  // affix:end
  // "[Resistances|Fire Resistance]" reads as "Fire Resistance".
  function plain(t) { return String(t || '').replace(/\[(?:[^|\]]*\|)?([^\]]*)\]/g, '$1'); }

  // Your own gear against it, under the listing (off until he turns "Compare with my gear" on).
  function facts(row) {
    let f = row.querySelector('.ls-facts');
    if (!f) { f = el('div', 'ls-facts'); (row.querySelector(':scope > .middle') || row).appendChild(f); }
    return f;
  }
  function side(row, r) {
    // An attribute, not a class: the site writes its rows' and buttons' classes itself.
    const trip = !!(r.listing && r.listing.hideout_token) && !r.listing.whisper_token;
    if (trip !== row.hasAttribute('data-ls-hideout')) row.toggleAttribute('data-ls-hideout', trip);
    const g = trip && row.querySelector('.direct-btn');
    if (g && g.parentElement && !g.parentElement.title) g.parentElement.title = 'Travel to hideout';
    // The seller's "~b/o 1 exalted" note only repeats the price beside it. Any other note stays.
    if (!row.querySelector('.ls-bo')) for (const x of row.querySelectorAll('.item-popup__content *'))
      if (!x.firstElementChild && /^~(b\/o|price)\s+[\d./]+\s+[a-z-]+$/i.test(x.textContent.trim())) {
        x.classList.add('ls-bo');
        // And the line the site draws above it.
        let top = x; while (top.parentElement && !top.parentElement.matches('.item-popup__content')) top = top.parentElement;
        const line = top.previousElementSibling; if (line && line.matches('.item-popup__separator') && !top.nextElementSibling) line.classList.add('ls-bo');
      }
  }

  // What a total is made of, to light up when that total is searched for or sorted by.
  const PARTS = [['pseudo.pseudo_total_life', /to maximum Life$/i], ['pseudo.pseudo_total_elemental_resistance', /(Fire|Cold|Lightning|Elemental)\b.*Resistances?$/i],
    ['pseudo.pseudo_total_chaos_resistance', /Chaos\b.*Resistances?$/i], ['pseudo.pseudo_total_energy_shield', /to maximum Energy Shield$/i], ['pseudo.pseudo_increased_movement_speed', /increased Movement Speed$/i]];
  function feeds(text) { const by = sortNow()[0]; return PARTS.some(([id, re]) => (L.searched.has(id) || by === 'stat.' + id) && re.test(text.trim())); }

  function mods(row, r) {
    // The site can show a mod's tier and range over its line: ours is there, so its own go in the tooltip.
    for (const line of row.querySelectorAll('.item-mod')) {
      const bits = [...line.querySelectorAll(':scope > .lc.l, :scope > .lc.r')].map((x) => x.textContent.trim()).filter(Boolean);
      if (bits.length && !line.title) line.title = 'Range and level: ' + bits.join(' ');
    }
    for (const { kind, line, id, text } of modLines(row)) {
      if (!id) continue;
      line.classList.toggle('ls-hl', L.searched.has(id) || L.searched.has(id.replace(/^(fractured|desecrated)\./, 'explicit.')) || feeds(text));
      if (line.querySelector('.ls-tier, .ls-roll')) continue;
      const mod = modInfo(r, kind, id);
      if (!mod) continue;
      line.classList.add('ls-host');
      const tier = /(\d+)/.exec(mod.tier || '');
      if (tier) {
        const n = +tier[1];
        const b = el('span', 'ls-tier ' + (n === 1 ? 'ls-t1' : n === 2 ? 'ls-t2' : n === 3 ? 'ls-t3' : 'ls-tn'), /^[PS]/.test(mod.tier) ? mod.tier : 'T' + n);
        b.setAttribute('data-ls-p', mod.tier);
        b.title = (mod.tier[0] === 'P' ? 'Prefix' : mod.tier[0] === 'S' ? 'Suffix' : 'Mod') + ' "' + (mod.name || '') + '", tier ' + n + ' (1 is the best)' + (mod.level ? ', item level ' + mod.level + '+' : '') + (mod.ranges.length ? '. Range ' + mod.ranges.map((x) => x[0] === x[1] ? x[0] : x[0] + '–' + x[1]).join(' to ') : '');
        line.appendChild(b);
        const side = mod.tier[0];
        if (side === 'P' || side === 'S') {
          const s = el('span', 'ls-side ' + (side === 'P' ? 'ls-pre' : 'ls-suf'), side === 'P' ? 'prefix' : 'suffix');
          s.title = b.title; line.appendChild(s);
        }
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
    const mid = facts(row);
    let box = mid.querySelector(':scope > .ls-vs');
    const v = a && a.vs;
    const sig = v ? JSON.stringify(v) : '';
    if (box && box.dataset.sig === sig) return;
    if (box) box.remove();
    if (!v) return;
    box = el('div', 'ls-vs'); box.dataset.sig = sig;
    box.title = [v.current, v.who, ...(v.resists && v.resists.length ? ['All your gear (no tree, jewels or auras): ' + v.resists.join(', ')] : [])].filter(Boolean).join('\n');
    const h = el('div', 'ls-vs-h');
    if (v.icon) h.append(img(v.icon));
    h.append(el('span', null, 'Against ' + v.whose + ' ' + slotWord(v.slot)));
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

  // The totals, last on the listing: "+72 life  +75% elemental resistance" (hover one for what it's made of).
  // same:start. A total the site shows because you searched for it ("+127 total maximum Life"), when the line at the bottom says
  // the same (23 Dec, his screenshot: it was there twice). A different number (the site can count more) stays.
  const SAME = [[/total maximum life/i, 'total life'], [/total maximum mana/i, 'total mana'], [/total maximum energy shield/i, 'total energy shield'], [/total elemental resistance$/i, 'total elemental resistance'],
    [/total to chaos resistance/i, 'total chaos resistance'], [/total to attributes/i, 'total attributes'], [/increased movement speed/i, 'movement speed']];
  function sameTotal(text, sums) {
    const t = String(text).trim(), m = SAME.find((x) => x[0].test(t)), s = m && sums.find((x) => x[0] === m[1]);
    const num = (x) => parseFloat((/-?\d+(\.\d+)?/.exec(x) || [])[0]);
    return s && num(t) === num(s[1]) ? s[0] : null;
  }
  // same:end

  // Sorting (24 Dec, he asked by voice: cap the price, then "click the button for highest total elemental resistance"). The
  // site sorts by any line with its field on it, highest first (price: lowest first), whether or not you searched for it
  // (checked live 24 Dec with 10,000 rings). [our total, the site's field, its words on the listing, the button's words]
  const TOTALS = [['total life', 'stat.pseudo.pseudo_total_life', 'total maximum Life', 'Total life'],
    ['total elemental resistance', 'stat.pseudo.pseudo_total_elemental_resistance', 'total Elemental Resistance', 'Total elemental res'],
    ['total chaos resistance', 'stat.pseudo.pseudo_total_chaos_resistance', 'total Chaos Resistance', 'Total chaos res'],
    ['total energy shield', 'stat.pseudo.pseudo_total_energy_shield', 'total maximum Energy Shield', 'Total energy shield'],
    ['movement speed', 'stat.pseudo.pseudo_increased_movement_speed', '', 'Movement speed'],
    ['DPS', 'dps', '', 'DPS'], ['physical DPS', 'pdps', '', 'Physical DPS'],
    ['Armour', 'ar', '', 'Armour'], ['Evasion', 'ev', '', 'Evasion'], ['Energy Shield', 'es', '', 'Energy shield']];
  function sortNow() { const e = Object.entries((L.query && L.query.sort) || {})[0]; return e ? [e[0], e[1]] : ['price', 'asc']; }
  async function sortBy(field, dir) {
    const s = site(), now = s && s.$store.state.transient && s.$store.state.transient.search && s.$store.state.transient.search.active;
    if (now && now.live) { flash('A live search can\'t be sorted: stop it first'); return; }
    if (now && now.localId && typeof s.updateSort === 'function') { s.updateSort(now.localId, { [field]: dir }); return; }
    // Without the site's app: its own click on a line with that field.
    const home = document.querySelector('.resultset > div.row .item-popup, .resultset > div.row .itemPopupContainer');
    if (!home) { flash('Search first, then sort'); return; }
    const x = el('span', 's'); x.setAttribute('data-field', field); x.style.display = 'none';
    home.appendChild(x); x.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); x.remove();
  }
  // The site counts Strength's life in total life (2 for each in PoE 2, a half in PoE 1): the same here, or its order looks wrong.
  function siteTotals(v) {
    const attr = v.find((x) => x[0] === 'total attributes'), str = attr ? parseFloat((/Strength (-?[\d.]+)/.exec(attr[2]) || [])[1]) || 0 : 0;
    return v.map(([name, n, tip]) => {
      if (name !== 'total life' || !str) return [name, n, tip];
      const own = parseFloat(n), more = Math.floor(str * (POE2 ? 2 : 0.5));
      return [name, '+' + (own + more), own + ' from its mods, ' + more + ' from Strength'];
    });
  }

  // Last on the item, like the site's own totals: what it adds up to (click one to sort by it) and any free slots.
  function totals(row, a, r) {
    const home = row.querySelector('.item-popup__content') || row.querySelector('.itemPopupContainer .content') || row.querySelector('.middle') || row;
    let box = row.querySelector('.ls-sum');
    const v = siteTotals((a && a.sum) || []), n = r && affixes(r.item), asked = [];
    const pseudo = [...row.querySelectorAll('.item-mod--pseudo, .pseudoMod, [data-field^="stat.pseudo."]')].filter((x) => !x.closest('.ls-sum')).map((x) => x.closest('.item-mod, .pseudoMod') || x);
    for (const l of new Set(pseudo)) {
      const own = l.cloneNode(true); own.querySelectorAll('[class^="ls-"]').forEach((x) => x.remove());
      const s = sameTotal(own.textContent, v);
      l.classList.toggle('ls-twice', !!s);
      if (s) asked.push(s);
    }
    const [by, dir] = sortNow(), sig = JSON.stringify([n, v, asked, by, dir]);
    if (box && box.dataset.sig === sig && box.parentElement === home) return;
    if (box) box.remove();
    box = el('div', 'ls-sum'); box.dataset.sig = sig;
    for (const [name, field, words] of TOTALS) {
      const x = words && v.find((y) => y[0] === name);
      if (!x) continue;
      const t = el('button', 'ls-t' + (asked.includes(name) || L.searched.has(field.slice(5)) ? ' ls-asked' : '') + (by === field ? ' ls-by' + (dir === 'asc' ? ' ls-asc' : '') : ''), x[1] + ' ' + words);
      t.type = 'button'; t.title = (x[2] ? x[2] + '. ' : '') + 'Click: highest first';
      t.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sortBy(field, by === field && dir === 'desc' ? 'asc' : 'desc'); });
      box.append(t);
    }
    const free = (k) => (n && !n.fixed && !n.other ? Math.max(0, n.max - k) : 0), p = n ? free(n.p) : 0, s = n ? free(n.s) : 0;
    if (p || s) box.append(el('div', 'ls-open', [p && p + ' open prefix' + (p > 1 ? 'es' : ''), s && s + ' open suffix' + (s > 1 ? 'es' : '')].filter(Boolean).join(', ') + ': room to craft'));
    if (box.childNodes.length) home.appendChild(box);
  }

  // ---- the small touches, each with its own switch (under More) ----
  const TOUCHES = [['ls-no-search', 'Light up what I searched', true], ['ls-no-top', 'Mark tier 1 mods', true], ['ls-no-open', 'Say when a slot is open', true], ['ls-mine', 'Compare with my gear', false]];
  function touchOn([cls, , def]) { let v = null; try { v = localStorage.getItem('lodestone-' + cls); } catch (e) { /* private */ } return v == null ? def : v === 'on'; }
  function setTouches() { for (const x of TOUCHES) document.documentElement.classList.toggle(x[0], x[0] === 'ls-mine' ? touchOn(x) : !touchOn(x)); }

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
  function flash(text, ms) {
    if (!document.body) return;
    document.querySelectorAll('.ls-flash').forEach((x) => x.remove());
    const f = el('div', 'ls-flash', text);
    document.body.appendChild(f);
    setTimeout(() => f.remove(), ms || 2200);
  }
  function btn(text, title, onClick, cls) {
    const b = el('button', 'ls-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button'; b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(b); });
    return b;
  }
  const ICONS = { pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', list: 'M4 6h10M4 12h10M4 18h6M18 13v8M14 17h8', copy: 'M9 9h10v11H9zM15 9V4H5v11h4', ban: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.5 6.5l11 11', more: 'M5 12h.01M12 12h.01M19 12h.01',
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', star: 'M12 4l2.4 5 5.6.7-4 3.8 1 5.5-5-2.7-5 2.7 1-5.5-4-3.8 5.6-.7z', check: 'M5 12l5 5 9-10' };
  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.appendChild(p);
    return s;
  }
  // A picture button: its words are in the tooltip (`text`: shown beside the picture).
  function ibtn(name, title, onClick, cls, text) {
    const b = btn('', title, onClick, 'ls-ic' + (cls ? ' ' + cls : ''));
    b.setAttribute('aria-label', text || title); b.append(icon(name));
    if (text) b.append(el('span', null, text));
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
    b.append(ibtn('pin', pinned ? 'Pinned: click to unpin it' : 'Pin: keep it at the top of the trade page, whatever you search next', () => {
      if (pinned) { L.marks.pins = L.marks.pins.filter((x) => x.id !== id); L.events.push({ t: 'unpin', id }); }
      else { const p = pinOf(r); L.marks.pins = [p, ...L.marks.pins]; L.events.push({ t: 'pin', pin: p }); }
      soon();
    }, pinned ? 'on' : ''));
    b.append(ibtn('list', 'Add it to the wishlist shown beside the trade site', (x) => {
      L.events.push({ t: 'wish', item: wishItem(r) }); x.classList.add('on'); x.replaceChildren(icon('check')); flash('Added to your wishlist');
    }));
    b.append(ibtn('copy', 'Copy for Path of Building: copy the item, to paste into Path of Building (Items, Create custom, Ctrl+V)', (x) => {
      const a = L.answers.get(id);
      if (!a || !a.text) { flash('One moment: Lodestone is still reading this listing'); return; }
      copy(a.text).then(() => { flash('Copied for Path of Building'); x.replaceChildren(icon('check')); setTimeout(() => x.replaceChildren(icon('copy')), 1800); });
    }));
    if (who) b.append(ibtn('ban', ignored ? 'Show ' + who + "'s listings again" : 'Hide every listing from ' + who, () => {
      if (ignored) { L.marks.ignored = L.marks.ignored.filter((x) => x.account !== who); L.events.push({ t: 'unignore', account: who }); }
      else { L.marks.ignored = [{ account: who, at: Date.now() / 1000 }, ...L.marks.ignored]; L.events.push({ t: 'ignore', account: who }); flash('Hidden: listings from ' + who); }
      soon();
    }, ignored ? 'on' : ''));
    const pg = pages(it);
    b.append(ibtn('more', 'More: its wiki and PoEDB pages', (x) => x.replaceWith(
      btn('Wiki', 'Open its wiki page in your browser', () => L.events.push({ t: 'open', url: pg.wiki }), 'ls-ic'),
      btn('PoEDB', 'Open its PoEDB page in your browser', () => L.events.push({ t: 'open', url: pg.db }), 'ls-ic'))));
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
    go(body);
  }
  // Go to a search: the page's own address for it, in this page's league (or `league` on a page without one). The
  // site runs the search when it loads, as if you'd clicked Search. `note` is said once the new page is up.
  async function go(body, note, league) {
    const parts = location.pathname.split('/');
    const lg = (i) => (/^(search|exchange)$/.test(parts[2] || '') && parts[i]) || (L.league || league ? encodeURIComponent(L.league || league) : '');
    let url = null;
    if (/pathofexile2\.com$/.test(location.hostname)) { if (lg(4)) url = '/trade/search/poe2/' + lg(4) + '/' + await pack(body.query); }
    else if (parts[1] === 'trade2') { if (lg(4)) url = '/trade2/search/poe2/' + lg(4) + '?q=' + encodeURIComponent(JSON.stringify(body)); }
    else if (parts[1] === 'trade') { if (lg(3)) url = '/trade/search/' + lg(3) + '?q=' + encodeURIComponent(JSON.stringify(body)); }
    if (!url) { flash("Couldn't make that search here: open a search on the trade site first"); return; }
    try { if (note) sessionStorage.setItem('ls-note', note); } catch (e) { /* private mode */ }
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
    // Buttons for what these listings have (life and resistances always, on anything with mods to add up).
    const [by, dir] = sortNow(), seen = new Set();
    for (const row of document.querySelectorAll('.resultset > div.row[data-id]')) for (const x of (L.answers.get(row.getAttribute('data-id')) || {}).sum || []) seen.add(x[0]);
    const can = !seen.size ? [] : TOTALS.filter(([name, field], i) => i < 3 || seen.has(name) || field === by);
    const sig = by + dir + can.map((x) => x[0]) + '|' + TOUCHES.map(touchOn) + '|' + pins.map((p) => p.id).join(',') + '|' + hidden + '|' + L.showIgnored + '|' + L.marks.ignored.length + '|' + qs + '|' + L.savedNow + '|' + L.fuzzy + '|' + L.quickMore + '|' + sets().map((s) => s.name).join(',');
    if (bar && bar.dataset.sig === sig && bar.nextSibling === rs) return;
    if (bar) bar.remove();
    if (!pins.length && !hidden && !L.showIgnored && !qs) return;
    bar = el('div', 'ls-top'); bar.dataset.sig = sig;
    if (can.length) {
      const s = el('div', 'ls-sort'); s.append(el('span', null, 'Highest first'));
      for (const [, field, , words] of can) s.append(btn(words, 'Sort: the most ' + words.toLowerCase() + ' first', () => sortBy(field, 'desc'), by === field && dir === 'desc' ? 'on' : ''));
      s.append(el('span', null, 'or'), btn('Cheapest', 'Sort: the lowest price first', () => sortBy('price', 'asc'), by === 'price' && dir === 'asc' ? 'on' : ''));
      bar.append(s);
    }
    if (qs) {
      const saved = L.savedNow === qs;
      bar.append(quickRow(), ibtn('star', saved ? "It's in Favourites in Lodestone's side list" : "Keep this search in Favourites in Lodestone's side list", () => {
        if (saved) return;
        L.events.push({ t: 'save', league: L.league, body: L.query }); L.savedNow = qs; flash('Saved: it is in Favourites in the side list'); soon();
      }, 'ls-save' + (saved ? ' on' : ''), saved ? 'Saved' : 'Save search'));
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

  // ---- step 7: tiers on the stat filters (TierFill's main feature) ----
  // The stat filters on the page now: their minimum box, kind ("explicit") and words ("+# to maximum Life").
  function statRows() {
    const out = [];
    for (const f of document.querySelectorAll('.filter-group-body .filter')) {
      const title = f.querySelector('.filter-title'), min = f.querySelector('input.minmax');
      const tag = title && title.querySelector('.mutate-type');
      if (!min || !tag) continue;
      const kind = ([...tag.classList].find((c) => c.indexOf('mutate-type-') === 0) || '').slice(12);
      const c = title.cloneNode(true);
      c.querySelectorAll('.mutate-type, .filter-tip').forEach((x) => x.remove());
      const text = c.textContent.replace(/\s+/g, ' ').trim();
      if (text) out.push({ min, kind, text, key: kind + '|' + text });
    }
    return out;
  }
  // Which item the tiers are for: the Item Category box as it is now, else the last search's category or base.
  function tierCtx() {
    const q = (L.query && L.query.query) || {};
    let catText = '';
    for (const t of document.querySelectorAll('.filter-title')) {
      if (!/^\s*Item Category\s*$/i.test(t.textContent)) continue;
      const f = t.closest('.filter'), s = f && f.querySelector('.multiselect__single');
      catText = s ? s.textContent.trim() : '';
      break;
    }
    const type = typeof q.type === 'string' ? q.type : (q.type && q.type.option) || '';
    const tf = ((q.filters || {}).type_filters || {}).filters || {};
    const category = (tf.category && tf.category.option) || '';
    return { catText, type, category, key: JSON.stringify([catText, type, category]) };
  }
  function drawTiers() {
    const rows = statRows();
    if (!rows.length) return;
    const ctx = tierCtx();
    const tab = L.tierTables[ctx.key] || {};
    const want = rows.filter((r) => !(r.key in tab)).map((r) => ({ kind: r.kind, text: r.text }));
    if (want.length && Date.now() - (L.tierAsked[ctx.key] || 0) > 4000) { L.tierAsked[ctx.key] = Date.now(); L.events.push({ t: 'tiers', ctx, stats: want }); }
    for (const r of rows) {
      const list = tab[r.key], has = !!(list && list.length);
      r.min.classList.toggle('ls-has-tiers', has);
      if (has) { r.min.dataset.lsKey = r.key; r.min.dataset.lsCtx = ctx.key; }
    }
  }
  let pop = null, popFor = null;
  function closeTiers() { if (pop) pop.remove(); pop = null; popFor = null; }
  function nice(v) { return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(Math.round(v * 100) / 100); }
  function fill(input, v) {
    input.value = nice(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function openTiers(input) {
    const list = (L.tierTables[input.dataset.lsCtx] || {})[input.dataset.lsKey];
    if (!list || !list.length) return;
    if (popFor === input && pop) return;
    closeTiers();
    addStyle();
    pop = el('div', 'ls-tiers'); popFor = input;
    const what = L.tierWhat[input.dataset.lsCtx];
    pop.append(el('div', 'ls-tiers-h', 'Tiers' + (what ? ' on ' + what : '') + ': click one to fill in its lowest roll'));
    const cur = input.value === '' ? null : Number(input.value);
    for (const t of list) {
      const row = el('div', 'ls-tiers-row' + (cur != null && cur >= t.min && cur <= t.max ? ' on' : ''));
      row.append(el('span', 'ls-tchip ls-t' + (t.t <= 3 ? t.t : 'n'), 'T' + t.t), el('span', 'ls-tiers-v', nice(t.min) + (t.max !== t.min ? '–' + nice(t.max) : '')), el('span', 'ls-tiers-l', 'item level ' + t.lvl + '+'));
      row.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); fill(input, t.min); closeTiers(); });
      pop.append(row);
    }
    document.body.appendChild(pop);
    const b = input.getBoundingClientRect(), h = pop.offsetHeight;
    pop.style.left = Math.max(4, Math.min(b.left, innerWidth - pop.offsetWidth - 4)) + 'px';
    pop.style.top = (b.bottom + h + 4 > innerHeight && b.top > h + 4 ? b.top - h - 2 : b.bottom + 2) + 'px';
  }
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('ls-has-tiers')) openTiers(t);
    else if (pop && !pop.contains(t)) closeTiers();
  }, true);
  document.addEventListener('mousedown', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('ls-has-tiers')) setTimeout(() => openTiers(t), 0);
    else if (pop && !pop.contains(t)) closeTiers();
  }, true);
  document.addEventListener('focusout', (e) => { if (pop && e.target === popFor) setTimeout(() => { if (document.activeElement !== popFor) closeTiers(); }, 150); }, true);
  window.addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target)) closeTiers(); }, true);

  // ---- step 7: paste an item, shortcuts, "~" ----
  function typing(t) { return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')); }
  function isItem(text) { return /^\s*(Item Class|Rarity):/.test(text) && text.indexOf('--------') >= 0; }
  let pasteWait = null;
  document.addEventListener('paste', (e) => {
    const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (!isItem(text)) return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(pasteWait); pasteWait = null;
    L.events.push({ t: 'paste', text: text.slice(0, 20000) });
    flash('Reading the item you copied…');
  }, true);
  const SHORT_HELP = 'Shortcuts (type them in any box here, then Enter; several at once is fine):\n' +
    'q;20  quality at least 20\nilvl;86  item level at least 86\nlvl;70  items you can wear at level 70\n' +
    (POE2 ? 'soc;2  at least 2 rune sockets\n' : 'soc;6  six sockets (soc;6w six white, soc;3r2g three red two green)\nlink;6  six links\n') +
    'gem;21  gem level at least 21\ncorr;n  not corrupted (corr;y corrupted, corr;any either)\nbuy;y  instant buyout only (buy;n any)\n' +
    'max;5div  price at most 5 divine (also ex, c)\nnew;1d  listed in the last day (1h, 3d, 1w)\n' +
    'Also: Ctrl+V an item copied in game, Shift+F add a stat filter, Shift+S search.';
  function isShortcut(v) { return /^[a-z]+;[^\s;]+( +[a-z]+;[^\s;]+)*$/i.test(v); }
  function setF(q, group, key, val) {
    q.filters = q.filters || {};
    const g = q.filters[group] = q.filters[group] || { filters: {} };
    g.filters = g.filters || {}; g.disabled = false;
    if (val == null) delete g.filters[key]; else g.filters[key] = val;
  }
  const CUR = { d: 'divine', div: 'divine', divine: 'divine', ex: 'exalted', exa: 'exalted', exalted: 'exalted', c: 'chaos', chaos: 'chaos' };
  const AGE = { '1h': '1hour', '3h': '3hours', '12h': '12hours', '1d': '1day', '3d': '3days', '1w': '1week', '2w': '2weeks', '1m': '1month' };
  async function applyShortcuts(v) {
    const body = (await currentQuery()) || { query: { status: { option: 'online' }, stats: [{ type: 'and', filters: [] }] }, sort: { price: 'asc' } };
    const q = body.query, bad = [], typ = POE2 ? 'type_filters' : 'misc_filters';
    for (const tok of v.split(/\s+/)) {
      const [k, raw] = tok.toLowerCase().split(';');
      const n = parseFloat(raw), ok = !isNaN(n);
      const yes = /^(y|yes|1|t|true)$/.test(raw), no = /^(n|no|0|f|false)$/.test(raw);
      if ((k === 'q' || k === 'qual' || k === 'quality') && ok) setF(q, typ, 'quality', { min: n });
      else if ((k === 'ilvl' || k === 'il') && ok) setF(q, typ, 'ilvl', { min: n });
      else if ((k === 'lvl' || k === 'req') && ok) setF(q, 'req_filters', 'lvl', { max: n });
      else if (k === 'gem' && ok) setF(q, 'misc_filters', 'gem_level', { min: n });
      else if ((k === 'soc' || k === 'sock') && ok) {
        if (POE2) setF(q, 'equipment_filters', 'rune_sockets', { min: n });
        else {
          const o = {};
          for (const m of raw.match(/\d+[rgbw]?/g) || []) { const c = m.slice(-1); if (/[rgbw]/.test(c)) o[c] = parseInt(m, 10); else o.min = parseInt(m, 10); }
          setF(q, 'socket_filters', 'sockets', o);
        }
      } else if ((k === 'link' || k === 'links' || k === 'l') && ok && !POE2) setF(q, 'socket_filters', 'links', { min: n });
      else if ((k === 'corr' || k === 'corrupted') && (yes || no || raw === 'any')) setF(q, 'misc_filters', 'corrupted', raw === 'any' ? null : { option: yes ? 'true' : 'false' });
      else if (k === 'buy' && (yes || no)) q.status = { option: yes ? 'securable' : 'online' };
      else if ((k === 'max' || k === 'price') && /^[\d.]+[a-z]*$/.test(raw)) {
        const m = /^([\d.]+)([a-z]*)$/.exec(raw), cur = m[2] ? CUR[m[2]] : (POE2 ? 'exalted' : 'chaos');
        if (cur) setF(q, 'trade_filters', 'price', { max: parseFloat(m[1]), option: cur }); else bad.push(tok);
      } else if (k === 'new' && AGE[raw]) setF(q, 'trade_filters', 'indexed', { option: AGE[raw] });
      else bad.push(tok);
    }
    if (bad.length) flash("Didn't know " + bad.join(' ') + ': hover the Quick box for the list', 5000);
    if (bad.length === v.split(/\s+/).length) return;
    go(body, 'Searching with ' + v);
  }
  function addStatBox() {
    const box = document.querySelector('.filter-select-mutate .multiselect') || document.querySelector('.filter-select-mutate');
    if (!box) { flash('Open the stat filters first'); return; }
    box.scrollIntoView({ block: 'center' });
    if (box.focus) box.focus();
    const i = box.querySelector('input');
    if (i) i.focus();
  }
  function clickSearch() {
    const b = document.querySelector('button.search-btn') || [...document.querySelectorAll('button')].find((x) => /^\s*search\s*$/i.test(x.textContent));
    if (b) b.click(); else flash("Couldn't find the Search button");
  }
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Escape') closeTiers();
    if (e.key === 'Enter' && t && t.tagName === 'INPUT' && !e.shiftKey) {
      const v = String(t.value || '').replace(/^~/, '').trim();
      if (isShortcut(v)) {
        e.preventDefault(); e.stopPropagation();
        t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true }));
        applyShortcuts(v);
        return;
      }
      if (t.classList.contains('ls-quick')) { e.preventDefault(); flash(SHORT_HELP.split('\n').slice(1, 4).join(' · ') + ' …', 6000); return; }
    }
    if (typing(t)) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyV') {
      clearTimeout(pasteWait);
      pasteWait = setTimeout(() => { pasteWait = null; L.events.push({ t: 'paste_clip' }); flash('Reading the item you copied…'); }, 250);
      return;
    }
    if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'KeyF') { e.preventDefault(); addStatBox(); }
    else if (e.code === 'KeyS') { e.preventDefault(); clickSearch(); }
  }, true);
  // "~" in front of what you type in the site's search boxes: partial words match ("~life reg").
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!L.fuzzy || !t || t.tagName !== 'INPUT' || !t.classList.contains('multiselect__input')) return;
    const v = t.value;
    if (v && v[0] !== '~' && v.indexOf(';') < 0 && !/^\s/.test(v)) t.value = '~' + v;
  }, true);

  // ---- step 7: Quick filters above the results ----
  const SETS_KEY = 'lodestone-sets-' + (POE2 ? '2' : '1');
  function sets() { try { return JSON.parse(localStorage.getItem(SETS_KEY) || '[]'); } catch (e) { return []; } }
  function keepSets(v) { try { localStorage.setItem(SETS_KEY, JSON.stringify(v.slice(0, 10))); } catch (e) { /* full */ } soon(); }
  // A search's filters without its stats, item kind or rarity: what can go on any other search.
  function filtersOf(q) {
    const f = JSON.parse(JSON.stringify(q.filters || {}));
    if (f.type_filters && f.type_filters.filters) { delete f.type_filters.filters.category; delete f.type_filters.filters.rarity; }
    for (const k of Object.keys(f)) if (!f[k] || !f[k].filters || !Object.keys(f[k].filters).length || f[k].disabled) delete f[k];
    return { status: q.status && q.status.option === 'securable' ? q.status : null, filters: f };
  }
  function describe(s) {
    const w = [];
    if (s.status && s.status.option === 'securable') w.push('Instant buyout');
    const name = { quality: 'Quality', ilvl: 'Item level', gem_level: 'Gem level', links: 'Links', sockets: 'Sockets', lvl: 'Level', rune_sockets: 'Rune sockets' };
    for (const g of Object.values(s.filters || {})) for (const [k, x] of Object.entries((g && g.filters) || {})) {
      if (!x || typeof x !== 'object') continue;
      const r = x.min != null && x.max != null ? x.min + '–' + x.max : x.min != null ? x.min + '+' : x.max != null ? 'up to ' + x.max : '';
      const o = x.option;
      if (k === 'corrupted') w.push(o === 'true' ? 'Corrupted' : 'Not corrupted');
      else if (k === 'indexed') w.push('Listed in ' + String(o).replace(/(\d+)/, '$1 '));
      else if (k === 'price') w.push('Price ' + r + (o ? ' ' + o : ''));
      else if (k === 'sockets' && !r) w.push('Sockets ' + ['r', 'g', 'b', 'w'].filter((c) => x[c]).map((c) => x[c] + c.toUpperCase()).join(''));
      else if (r) w.push((name[k] || k.replace(/_/g, ' ')) + ' ' + r);
      else if (o != null && o !== '') w.push(k.replace(/_/g, ' ') + ': ' + o);
    }
    return w.join(' · ');
  }
  async function edit(change, note) {
    const body = await currentQuery();
    if (!body || !body.query) { flash('Search once with the Search button first'); return; }
    change(body.query);
    go(body, note);
  }
  function quickRow() {
    const row = el('div', 'ls-quickrow');
    const q = (L.query && L.query.query) || {};
    const g = (grp, k) => (((q.filters || {})[grp] || {}).filters || {})[k];
    const typ = POE2 ? 'type_filters' : 'misc_filters';
    const st = (q.status || {}).option, corr = g('misc_filters', 'corrupted'), qual = g(typ, 'quality'), links = g('socket_filters', 'links'), idx = g('trade_filters', 'indexed');
    const chip = (text, title, on, change) => row.append(ibtn(on ? 'check' : 'plus', title + (on ? ' (on: click to take it off)' : ''), () => edit(change), 'ls-chip' + (on ? ' on' : ''), text));
    chip('Instant buyout', 'Only listings you can buy at once (Travel to Hideout)', st === 'securable', (x) => { x.status = { option: st === 'securable' ? 'online' : 'securable' }; });
    const isC = !!corr && corr.option === 'true';
    chip('Corrupted', 'Only corrupted items', isC, (x) => setF(x, 'misc_filters', 'corrupted', isC ? null : { option: 'true' }));
    const q20 = !!qual && qual.min >= 20;
    chip('Quality 20+', 'Quality at least 20%', q20, (x) => setF(x, typ, 'quality', q20 ? null : { min: 20 }));
    if (!POE2) { const l6 = !!links && links.min >= 6; chip('6 links', 'Six linked sockets', l6, (x) => setF(x, 'socket_filters', 'links', l6 ? null : { min: 6 })); }
    const today = !!idx && idx.option === '1day';
    chip('Listed today', 'Listed in the last day: sellers who are still around', today, (x) => setF(x, 'trade_filters', 'indexed', today ? null : { option: '1day' }));
    for (const s of sets()) {
      const c = el('span', 'ls-pin ls-set');
      c.title = 'Your set: puts these filters on this search\n' + s.name;
      c.append(el('span', null, '☆ ' + s.name));
      const x = el('span', 'ls-x', '×'); x.title = 'Forget this set';
      x.addEventListener('click', (e) => { e.stopPropagation(); keepSets(sets().filter((y) => y.name !== s.name)); });
      c.append(x);
      c.addEventListener('click', () => edit((qq) => {
        if (s.status) qq.status = s.status;
        qq.filters = qq.filters || {};
        for (const [grp, v] of Object.entries(s.filters || {})) {
          const gg = qq.filters[grp] = qq.filters[grp] || { filters: {} };
          gg.filters = Object.assign(gg.filters || {}, (v && v.filters) || {}); gg.disabled = false;
        }
      }, 'Searching with your set: ' + s.name));
      row.append(c);
    }
    row.append(btn(L.quickMore ? 'Less' : 'More', 'Keep these filters as a set, typed shortcuts, partial words', () => {
      L.quickMore = !L.quickMore; try { localStorage.setItem('lodestone-more', L.quickMore ? 'on' : ''); } catch (e) { /* private */ } soon();
    }, 'ls-ic'));
    if (!L.quickMore) return row;
    for (const x of TOUCHES) row.append(ibtn(touchOn(x) ? 'check' : 'plus', x[1] + ' on each listing' + (touchOn(x) ? ' (on: click to turn it off)' : ''), () => {
      try { localStorage.setItem('lodestone-' + x[0], touchOn(x) ? 'off' : 'on'); } catch (e) { /* private */ }
      setTouches(); soon();
    }, 'ls-chip' + (touchOn(x) ? ' on' : ''), x[1]));
    row.append(btn('Save these filters', "Keep this search's filters (not its stats or item kind) as a set you can put on any search with one click", () => {
      const s = filtersOf(q), name = describe(s);
      if (!name) { flash('This search has no filters to keep, only stats'); return; }
      keepSets([Object.assign({ name }, s), ...sets().filter((y) => y.name !== name)]);
      flash('Saved under Quick: ' + name, 3500);
    }));
    const inp = el('input', 'ls-quick'); inp.type = 'text'; inp.spellcheck = false;
    inp.placeholder = 'q;20 ilvl;86 max;5div + Enter'; inp.title = SHORT_HELP;
    row.append(inp);
    row.append(btn((L.fuzzy ? '✓ ' : '') + '~ partial words', 'Puts "~" in front of what you type in the site\'s search boxes, so partial words match ("~life reg" finds life regeneration)', () => {
      L.fuzzy = !L.fuzzy;
      try { localStorage.setItem('lodestone-fuzzy', L.fuzzy ? 'on' : 'off'); } catch (e) { /* private */ }
      soon();
    }, L.fuzzy ? 'on' : ''));
    return row;
  }
  // Said after a search Lodestone made (a pasted item, a shortcut): the page it was said on is gone.
  try {
    const n = sessionStorage.getItem('ls-note');
    if (n) { sessionStorage.removeItem('ls-note'); setTimeout(() => flash(n, 5000), 1200); }
  } catch (e) { /* private mode */ }

  // ---- the price box (23 Dec 2026, he asked: "a really easy way to not have to click show filters, go to trade
  // filters": "put in like a 8 next to the Chaos Orb as a maximum or a minimum") ----
  // Under the search box, before a search too. It fills in the site's own Buyout Price (which sits in the page even
  // while the filters are folded), so the site's Search button carries it. In the site's "equivalent" currency: up to
  // 8 chaos then also finds what's listed in exalted (checked 23 Dec: its rates are right). A little slack, as its
  // rate and ours are never quite the same, so something listed at exactly 8 chaos isn't left out.
  const MONEY_KEY = 'lodestone-price-' + (POE2 ? '2' : '1'), BASE = POE2 ? 'exalted' : 'chaos';
  const ORBS = POE2 ? [['chaos', 'Chaos'], ['exalted', 'Exalted'], ['divine', 'Divine']] : [['chaos', 'Chaos'], ['divine', 'Divine']];
  function moneyKept() { try { return JSON.parse(localStorage.getItem(MONEY_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function keepMoney(m) { try { localStorage.setItem(MONEY_KEY, JSON.stringify(m)); } catch (e) { /* private */ } }
  function amount(v) { const n = parseFloat(String(v).replace(',', '.')); return n >= 0 ? n : null; }
  // What to ask the site for: {min, max, option} (no option: its "equivalent").
  function sitePrice(min, max, cur) {
    const r = (L.data && L.data.rates) || {}, per = cur === BASE ? 1 : r[cur] > 0 && r[BASE] > 0 ? r[cur] / r[BASE] : 0;
    if (!per) return { min, max, option: cur };
    const slack = cur === BASE ? 0 : 0.03, r2 = (x) => Math.round(x * 100) / 100;
    return {
      min: min == null ? null : slack && min * per > 20 ? Math.floor(min * per * (1 - slack)) : r2(min * per * (1 - slack)),
      max: max == null ? null : slack && max * per > 20 ? Math.ceil(max * per * (1 + slack)) : r2(max * per * (1 + slack)),
    };
  }
  function priceFilter() {
    for (const t of document.querySelectorAll('.filter-title')) {
      if (!/^\s*Buyout Price\s*$/i.test(t.textContent)) continue;
      const f = t.closest('.filter'), b = f ? f.querySelectorAll('input.minmax') : [];
      if (b.length === 2) return { f, min: b[0], max: b[1] };
    }
    return null;
  }
  function optionOf(f) {
    const t = ((f.querySelector('.multiselect__single') || f.querySelector('input.multiselect__input') || {}).textContent || '').trim();
    if (!t || /equivalent/i.test(t)) return '';
    return /^chaos orb$/i.test(t) ? 'chaos' : /^exalted orb$/i.test(t) ? 'exalted' : /^divine orb$/i.test(t) ? 'divine' : 'other';
  }
  // The amounts as they are on the search now, in your words when the search has what you typed here.
  function moneyNow() {
    const kept = moneyKept(), pf = priceFilter();
    let have = null;
    if (pf) have = { min: amount(pf.min.value), max: amount(pf.max.value), option: optionOf(pf.f) };
    else {
      const p = ((((L.query || {}).query || {}).filters || {}).trade_filters || {}).filters;
      have = { min: amount((p && p.price && p.price.min) ?? ''), max: amount((p && p.price && p.price.max) ?? ''), option: (p && p.price && p.price.option) || '' };
    }
    const cur = ORBS.some((o) => o[0] === kept.cur) ? kept.cur : ORBS[0][0];
    if (have.min == null && have.max == null) return { min: null, max: null, cur };
    const s = kept.sent;
    if (s && s.min === have.min && s.max === have.max && (s.option || '') === have.option) return { min: kept.min, max: kept.max, cur };
    return { min: have.min, max: have.max, cur: ORBS.some((o) => o[0] === have.option) ? have.option : BASE };
  }
  function type(input, v) {
    input.value = v == null ? '' : String(v);
    for (const n of ['input', 'change']) input.dispatchEvent(new Event(n, { bubbles: true }));
  }
  // The site's currency list only has its choices while it's open: opened, picked and closed again unseen, and the
  // cursor put back where it was.
  async function pickOption(f, option) {
    const m = f.querySelector('.multiselect'), was = document.activeElement;
    if (!m) return false;
    m.dispatchEvent(new FocusEvent('focus'));
    for (let i = 0; i < 20 && !f.querySelector('.multiselect__option'); i++) await new Promise((r) => setTimeout(r, 25));
    const want = option ? new RegExp('^' + option + ' orb$', 'i') : /equivalent/i;
    const o = [...f.querySelectorAll('.multiselect__option')].find((x) => want.test(x.textContent.trim()));
    if (o) o.click();
    if (was && was !== document.activeElement && was.isConnected && was.focus) was.focus();
    await new Promise((r) => setTimeout(r, 50));
    return !!o;
  }
  let moneySeq = 0;
  // `typing`: a key press. The currency list is left alone then (opening it takes the cursor), until you leave the box.
  async function setMoney(min, max, cur, search, typing) {
    const seq = ++moneySeq;
    const w = sitePrice(min, max, cur), none = min == null && max == null, option = none ? '' : w.option || '';
    const sent = { min: w.min ?? null, max: w.max ?? null, option };
    keepMoney({ min, max, cur, sent });
    const pf = priceFilter();
    let ok = !!pf;
    if (pf && optionOf(pf.f) !== option) {
      if (typing) return;
      ok = await pickOption(pf.f, option);
      if (seq !== moneySeq) return;
    }
    if (ok) { type(pf.min, sent.min); type(pf.max, sent.max); if (search) setTimeout(clickSearch, 60); return; }
    // No such boxes on this page: the search itself, changed and loaded again.
    if (search) edit((q) => {
      const p = {};
      if (sent.min != null) p.min = sent.min;
      if (sent.max != null) p.max = sent.max;
      if (option) p.option = option;
      setF(q, 'trade_filters', 'price', none ? null : p);
    });
  }
  function moneyRow() {
    const panel = document.querySelector('.search-panel');
    let row = document.querySelector('.ls-money:not(.ls-common)');
    if (!panel || !panel.parentNode || (!priceFilter() && !(L.query && L.query.query))) { if (row) row.remove(); return; }
    if (row && row.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const now = moneyNow(), pics = (L.data && L.data.orbs) || {};
    const sig = JSON.stringify([now, !!pics.chaos]);
    if (row && row.dataset.sig === sig && row.previousSibling === panel) return;
    if (row) row.remove();
    row = el('div', 'ls-money'); row.dataset.sig = sig;
    let cur = now.cur;
    const box = (v, hint, title) => { const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.placeholder = hint; i.title = title; i.setAttribute('aria-label', title); i.value = v == null ? '' : v; return i; };
    const lo = box(now.min, 'min', 'The least it may cost'), hi = box(now.max, 'max', 'The most you want to spend');
    let typed = false;
    const put = (search, typing) => { typed = !!typing; setMoney(amount(lo.value), amount(hi.value), cur, search, typing); };
    for (const i of [lo, hi]) {
      i.addEventListener('input', () => put(false, true));
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); typed = false; i.blur(); put(true); } });
      i.addEventListener('blur', () => { if (typed) put(false); soon(); });
    }
    row.append(el('b', null, 'Price'), lo, el('span', null, 'to'), hi);
    for (const [id, name] of ORBS) {
      const b = el('button', 'ls-orb' + (id === cur ? ' on' : ''));
      b.type = 'button'; b.title = 'Amounts in ' + name + ' Orbs. Things listed in other currencies for the same worth are found too.';
      if (pics[id]) b.append(img(pics[id]));
      b.append(name);
      b.addEventListener('click', () => {
        cur = id;
        row.querySelectorAll('.ls-orb').forEach((x) => x.classList.toggle('on', x === b));
        // With results up, picking an orb for an amount searches; before a search there's nothing to search again.
        put(!!document.querySelector('.resultset') && (amount(lo.value) != null || amount(hi.value) != null));
        soon();
      });
      row.append(b);
    }
    if (now.min != null || now.max != null) row.append(btn('Clear', 'Any price', () => { lo.value = hi.value = ''; put(!!document.querySelector('.resultset')); soon(); }));
    panel.parentNode.insertBefore(row, panel.nextSibling);
  }
  // ---- the common filters (23 Dec 2026: "we could probably do this for a few important things, things that we're going
  // to search for very commonly") ----
  // Under the price: the least of each you want, before a search too, without opening the site's filters. They go into
  // the site's own search (its Vue store, the way Better PathOfExile Trading and others fill it), so they show in its
  // filters and its Search button carries them. [name, how to read it, where: a property filter or a "total" stat, max?]
  // "+4 to Level of all Fire Skills" and its kin have a stat each: any one of them will do (a "count" group of the site's).
  const SKILLS = 'skills', SKILL_IDS = [4283407333, 599749213, 1078455967, 1147690586, 2901213448, 67169579, 124131830, 591105508, 2254480358, 1545858329, 4226189338, 1600707273,
    2162097452, 9187492, 1202301673, 3035140377, 239953100].map((n) => 'explicit.stat_' + n);
  const skillGroup = (q) => (q.stats || []).findIndex((g) => g && g.type === 'count' && live(g) && (g.filters || []).some((f) => f && f.id === SKILL_IDS[0]));
  function putSkills(q, v) {
    q.stats = q.stats || [];
    const i = skillGroup(q);
    if (i >= 0) q.stats.splice(i, 1);
    if (v != null) q.stats.push({ type: 'count', value: { min: 1 }, disabled: false, filters: SKILL_IDS.map((id) => ({ id, value: { min: v }, disabled: false })) });
  }
  const COMMON = [
    ['Wearable at level', 'Only items your character can wear at this level (not + skill levels)', 'req_filters', 'lvl', 'max'],
    ...(POE2 ? [['Skill levels', 'At least this many levels to any kind of skill (+4 to Level of all Fire Skills, all Spell Skills…)', SKILLS]] : []),
    ['Life', 'At least this much total life', 'pseudo.pseudo_total_life'],
    ['Elemental res', 'At least this much fire, cold and lightning resistance added up', 'pseudo.pseudo_total_elemental_resistance'],
    ['Chaos res', 'At least this much chaos resistance', 'pseudo.pseudo_total_chaos_resistance'],
    ['Move speed', 'At least this much movement speed (boots)', 'pseudo.pseudo_increased_movement_speed'],
    ['Armour', 'At least this much armour on the item', POE2 ? 'equipment_filters' : 'armour_filters', 'ar'],
    ['Evasion', 'At least this much evasion on the item', POE2 ? 'equipment_filters' : 'armour_filters', 'ev'],
    ['Energy shield', 'At least this much energy shield on the item', POE2 ? 'equipment_filters' : 'armour_filters', 'es'],
    ['DPS', 'At least this much damage per second (weapons)', POE2 ? 'equipment_filters' : 'weapon_filters', 'dps'],
    POE2 ? ['Sockets', 'At least this many rune sockets', 'equipment_filters', 'rune_sockets'] : ['Links', 'At least this many linked sockets', 'socket_filters', 'links'],
  ];
  // The site's app: the thing with its store ("$store") and "save".
  function site() {
    const ok = (x) => x && x.$store && typeof x.$store.commit === 'function' && x.$store.state && x.$store.state.persistent;
    if (ok(window.app)) return window.app;
    for (const e of document.querySelectorAll('[data-v-app], #app, #trade')) {
      const a = e.__vue_app__ && e.__vue_app__._instance && e.__vue_app__._instance.proxy, b = e.__vue__ && (e.__vue__.$root || e.__vue__);
      for (const x of [a, b]) if (ok(x)) return x;
    }
    return null;
  }
  // The search as it stands: on the page (not searched yet too), else the last one.
  function standing() { const s = site(); return (s && s.$store.state.persistent) || (L.query && L.query.query) || {}; }
  const live = (f) => f && !f.disabled;
  function andGroup(q) { return (q.stats || []).findIndex((g) => g && (g.type || 'and') === 'and' && live(g)); }
  function commonNow([, , where, key, end = 'min'], q) {
    let v;
    if (where === SKILLS) { const g = (q.stats || [])[skillGroup(q)]; v = g && g.filters[0].value; }
    else if (key) { const g = (q.filters || {})[where]; v = live(g) && (g.filters || {})[key]; }
    else { const g = (q.stats || [])[andGroup(q)], f = g && (g.filters || []).find((x) => x && x.id === where && live(x)); v = f && f.value; }
    return v && v[end] != null && v[end] !== '' ? Number(v[end]) : null;
  }
  // Put one in (null: take it out). True when the site's own search took it.
  function putCommon([, , where, key, end = 'min'], v) {
    const s = site();
    if (!s) return false;
    const put = (k, x) => s.$store.commit(k, x), q = s.$store.state.persistent;
    if (where === SKILLS) putSkills(q, v);
    else if (key) {
      const was = Object.assign({}, (((q.filters || {})[where] || {}).filters || {})[key]);
      if (v == null) delete was[end]; else was[end] = v;
      put('setPropertyFilter', { group: where, index: key, value: was });
    } else {
      let g = andGroup(q);
      if (g < 0) { if (v == null) return true; put('pushStatGroup', { type: 'and', filters: [] }); g = andGroup(s.$store.state.persistent); if (g < 0) return false; }
      const list = s.$store.state.persistent.stats[g].filters || [], i = list.findIndex((x) => x && x.id === where);
      if (v == null) { if (i >= 0) put('removeStatFilter', { group: g, index: i }); }
      else put('setStatFilter', Object.assign({ group: g, value: { id: where, value: Object.assign({}, i >= 0 ? list[i].value : null, { min: v }), disabled: false } }, i >= 0 ? { index: i } : {}));
    }
    if (typeof s.save === 'function') s.save(true);
    return true;
  }
  // Without the site's app: the search itself, changed and loaded again.
  function putCommonOn(q, [, , where, key, end = 'min'], v) {
    if (where === SKILLS) { putSkills(q, v); return; }
    if (key) { setF(q, where, key, v == null ? null : { [end]: v }); return; }
    q.stats = q.stats || [];
    let g = q.stats[andGroup(q)];
    if (!g) { if (v == null) return; g = { type: 'and', filters: [] }; q.stats.push(g); }
    g.filters = (g.filters || []).filter((f) => f.id !== where);
    if (v != null) g.filters.push({ id: where, value: { min: v }, disabled: false });
  }
  const opened = new Set(); // filters he opened that are still empty
  function commonRow() {
    const after = document.querySelector('.ls-money:not(.ls-common)');
    let row = document.querySelector('.ls-common');
    if (!after) { if (row) row.remove(); return; }
    if (row && row.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const q = standing(), now = COMMON.map((c) => commonNow(c, q));
    const mf = (q.filters || {}).misc_filters, corr = live(mf) && ((mf.filters || {}).corrupted || {}).option === 'false';
    const sig = JSON.stringify([now, corr, !!site(), [...opened]]);
    if (row && row.dataset.sig === sig && row.previousSibling === after) return;
    if (row) row.remove();
    row = el('div', 'ls-money ls-common'); row.dataset.sig = sig;
    const again = () => !!document.querySelector('.resultset');
    // In use first, then the rest as small "+ Chaos res" buttons: a click turns one into its box.
    const inUse = (i) => now[i] != null || opened.has(i), order = COMMON.map((_, i) => i).sort((a, b) => inUse(b) - inUse(a) || a - b);
    order.forEach((i) => {
      const c = COMMON[i];
      if (!inUse(i)) {
        row.append(ibtn('plus', c[1], () => { opened.add(i); commonRow(); const b = document.querySelector('.ls-common input[data-i="' + i + '"]'); if (b) b.focus(); }, 'ls-chip', c[0]));
        return;
      }
      const l = el('label', now[i] != null ? 'on' : '', c[0]), b = el('input');
      b.type = 'text'; b.inputMode = 'numeric'; b.value = now[i] == null ? '' : now[i]; l.title = c[1]; b.placeholder = 'any'; b.dataset.i = i; l.classList.add('ls-chip');
      let was = b.value;
      const put = (search) => {
        const v = amount(b.value), same = b.value === was;
        if (same && !search) return;
        was = b.value; l.classList.toggle('on', v != null);
        if (site() ? putCommon(c, v) : false) { if (search) setTimeout(clickSearch, 60); }
        else if (search) edit((x) => putCommonOn(x, c, v));
      };
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); put(true); b.blur(); } });
      b.addEventListener('blur', () => { put(false); if (amount(b.value) == null) opened.delete(i); soon(); });
      l.append(b);
      if (now[i] != null) {
        const x = ibtn('x', 'Take ' + c[0] + ' out of the search', () => {
          opened.delete(i);
          if (site()) { putCommon(c, null); if (again()) setTimeout(clickSearch, 60); } else edit((q2) => putCommonOn(q2, c, null));
          soon();
        }, 'ls-out');
        x.addEventListener('mousedown', (e) => e.preventDefault());
        l.append(x);
      }
      row.append(l);
    });
    row.append(ibtn(corr ? 'check' : 'plus', 'Leave out corrupted items' + (corr ? ' (on: click to take it off)' : ''), () => {
      const s = site();
      if (!s) { edit((x) => setF(x, 'misc_filters', 'corrupted', corr ? null : { option: 'false' })); return; }
      s.$store.commit('setPropertyFilter', { group: 'misc_filters', index: 'corrupted', value: corr ? {} : { option: 'false' } });
      if (typeof s.save === 'function') s.save(true);
      if (again()) setTimeout(clickSearch, 60);
      soon();
    }, 'ls-chip' + (corr ? ' on' : ''), 'Not corrupted'));
    if (now.filter((x) => x != null).length > 1) row.append(btn('Clear all', 'Take these out of the search', () => {
      if (site()) { COMMON.forEach((c, i) => { if (now[i] != null) putCommon(c, null); }); if (again()) setTimeout(clickSearch, 60); }
      else edit((x) => COMMON.forEach((c, i) => { if (now[i] != null) putCommonOn(x, c, null); }));
      soon();
    }));
    after.parentNode.insertBefore(row, after.nextSibling);
  }
  // The site's own price boxes or its Clear button changed something: show the same here.
  for (const n of ['input', 'click']) document.addEventListener(n, (e) => { if (e.target && e.target.closest && e.target.closest('.search-panel')) soon(); }, true);

  function draw() {
    addStyle(); setTouches();
    try { moneyRow(); } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    try { commonRow(); } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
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
        side(row, r); priceLine(row, r); mods(row, r); modButtons(row); actions(row, r); newBadge(row, r);
        const id = row.getAttribute('data-id'), a = L.answers.get(id);
        if (a) { versus(row, a); totals(row, a, r); wish(row, a); }
        else {
          versus(row, null); totals(row, null, r); wish(row, null);
          const at = L.asked.get(id);
          if (!at || Date.now() - at > 15000) { L.asked.delete(id); L.queue.add(id); }
        }
        done++;
      } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    });
    try { fold(shown); topBar(hidden); } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    try { drawTiers(); } catch (e) { L.stats.errors++; L.stats.last = String(e && e.message || e); }
    L.stats.done = done;
    L.stats.hidden = hidden;
  }
  // The site redraws its results (new pages, "load more", sorting): draw again after each change.
  const watch = () => new MutationObserver((ms) => { if (ms.some((m) => m.addedNodes.length)) soon(); }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', soon);
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();
