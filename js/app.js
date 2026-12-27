/* DPVP website. The server sends everything (tiers, places, matches), this page only draws it and keeps itself up to date. */
(() => {
'use strict';
const D = window.DP;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n || 0).toLocaleString('en-US');
const pts = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 2 : 1 });
const pct = (w, l) => w + l ? Math.round(100 * w / (w + l)) + '%' : '-';
const DAY = 86400000;

/* ------------------------------------------------------------ data */

let live = null, liveAt = 0;      // who is playing right now
let B = shape(null);              // tiers, places, matches
let moved = new Set();            // uuids whose place changed with the last update
let members = null;               // people on Discord

/** Turns the letter of the server into lists that are easy to draw. */
function shape(raw) {
  const T = raw?.tiers || D.tiers, kits = (raw?.kits?.length ? raw.kits : D.kits).map(k => ({ id: k[0], name: k[1], cat: k[2], icon: k[3], rounds: k[4] }));
  const cats = raw?.cats?.length ? raw.cats : D.cats;
  const now = Date.now(), old = T.days * DAY;
  const players = (raw?.players || []).map((p, i) => {
    const k = {};
    let w = 0, l = 0, d = 0, best = 0;
    for (const [id, a] of Object.entries(p.k || {})) {
      const r = { kit: id, tier: a[0], rating: a[1], w: a[2], l: a[3], d: a[4], streak: a[5], best: a[6], peak: a[7], last: a[8], test: a[9], strong: a[10], place: 0 };
      r.games = r.w + r.l + r.d;
      r.idle = r.last > 0 && now - r.last > old;
      k[id] = r;
      w += r.w; l += r.l; d += r.d; best = Math.max(best, r.best);
    }
    return { i, id: p.u, name: p.n, country: p.c || '', skin: p.s || '', points: p.p || 0, overall: p.o || 0, morning: p.m || 0, ffa: p.f || null, k, w, l, d, best, place: 0 };
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  const ranked = players.filter(p => p.points > 0).sort((a, b) => b.points - a.points || byName(a, b));
  ranked.forEach((p, i) => p.place = i + 1);
  const boards = {};
  for (const k of kits) {
    const b = players.filter(p => p.k[k.id]?.tier > 0 && !p.k[k.id].idle).sort((a, z) => z.k[k.id].tier - a.k[k.id].tier || z.k[k.id].rating - a.k[k.id].rating || byName(a, z));
    b.forEach((p, i) => p.k[k.id].place = i + 1);
    boards[k.id] = b;
  }
  const log = (raw?.log || []).map(m => ({ kit: m[0], at: m[1], secs: m[2], a: players[m[3]], b: players[m[4]], sa: m[5], sb: m[6], win: m[7], da: m[8], db: m[9], ra: m[10], rb: m[11], map: m[12] })).filter(m => m.a && m.b);
  const ups = (raw?.ups || []).map(u => ({ p: players[u[0]], kit: u[1], from: u[2], to: u[3], at: u[4] })).filter(u => u.p);
  const names = new Map(players.map(p => [p.name.toLowerCase(), p]));
  return { v: raw?.v || 0, real: !!raw, T, kits, cats, players, ranked, boards, log, ups, names, kit: Object.fromEntries(kits.map(k => [k.id, k])) };
}
const kitOf = id => B.kit[id] || { id, name: id, cat: '', icon: id, rounds: 0 };

async function get(path, ms = 9000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(D.api + path, { signal: stop.signal });
    if (!r.ok) throw new Error('answer ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

let busy = false, loaded = false, misses = 0;
async function update() {
  if (busy) return;
  busy = true;
  try {
    const l = await get('/live');
    misses = 0;
    if (!l.empty) {
      live = l; liveAt = l.t;
      if (l.v && l.v !== B.v) {
        const raw = await get('/board?v=' + l.v, 20000);
        if (!raw.empty && raw.v !== B.v) {
          const was = new Map(B.ranked.map(p => [p.id, p.place])), first = !B.real;
          B = shape(raw);
          moved = first ? new Set() : new Set(B.ranked.filter(p => was.get(p.id) !== p.place).map(p => p.id));
          try { const s = JSON.stringify(raw); if (s.length < 2e6) localStorage.setItem('dpvp_board', s); } catch { /* no room, no matter */ }
        }
      }
    }
  } catch { misses++; }
  finally { busy = false; loaded = true; }
  fill();
  if (moved.size) { const m = moved; setTimeout(() => { if (moved === m) moved = new Set(); $$('.moved').forEach(e => e.classList.remove('moved')); }, 3500); }
}
/** The server writes every 20 seconds. Nothing new for two minutes means that it is off or starting. */
const awake = () => !!live && Date.now() - liveAt < 120000;

async function discord() {
  try {
    const r = await fetch(`https://discord.com/api/v10/invites/${D.invite}?with_counts=true`);
    if (r.ok) { const j = await r.json(); members = { all: j.approximate_member_count, on: j.approximate_presence_count }; fill(); }
  } catch { /* the button works without the number */ }
}

/* ------------------------------------------------------------ small pieces */

const STEVE = new URL('img/tex/steve.png', document.baseURI).href;
const skinUrl = s => /^[0-9a-f]{40,64}\*?$/.test(s) ? `https://textures.minecraft.net/texture/${s.replace('*', '')}` : STEVE;
const head = (p, px = 32) => `<span class="hd" style="--s:${px / 8}px;--u:url(${skinUrl(p.skin)})" aria-hidden="true"></span>`;
const PARTS = [['h', 8, 8, 4, 0, 8, 8, 40, 8], ['b', 20, 20, 4, 8, 8, 12, 20, 36], ['ar', 44, 20, 0, 8, 4, 12, 44, 36], ['al', 36, 52, 12, 8, 4, 12, 52, 52], ['lr', 4, 20, 4, 20, 4, 12, 4, 36], ['ll', 20, 52, 8, 20, 4, 12, 4, 52]];
/** The whole player from the front, put together from the skin. */
function doll(p, s = 6) {
  const slim = p.skin.endsWith('*');
  const cut = (x, y, X, Y, w, h, over) => `<i class="${over ? 'ov' : ''}" style="left:${X * s}px;top:${Y * s}px;width:${w * s}px;height:${h * s}px;background-position:${-x * s}px ${-y * s}px"></i>`;
  const body = PARTS.map(([n, x, y, X, Y, w, h, ox, oy]) => {
    const thin = slim && (n === 'ar' || n === 'al');
    if (thin) { w = 3; if (n === 'ar') X = 1; }
    return cut(x, y, X, Y, w, h) + cut(ox, oy, X, Y, w, h, true);
  }).join('');
  return `<span class="doll" style="width:${16 * s}px;height:${32 * s}px;--w:${64 * s}px;--u:url(${skinUrl(p.skin)})" role="img" aria-label="Skin of ${esc(p.name)}">${body}</span>`;
}
let lands;
const land = c => { try { lands ||= new Intl.DisplayNames(['en'], { type: 'region' }); return lands.of(c) || c; } catch { return c; } };
const flag = c => D.flags[c] ? `<span class="hd fl" style="--s:2px;--u:url(https://textures.minecraft.net/texture/${D.flags[c]})" title="${esc(land(c))}" role="img" aria-label="${esc(land(c))}"></span>` : '';
const tier = (t, cls = '') => t > 0 ? `<span class="tb ${cls}" style="--c:${B.T.color[t]}">${B.T.name[t]}</span>` : `<span class="tb no ${cls}" title="Not placed yet">???</span>`;
const pic = (tex, alt = '') => tex === 'splash' ? `<span class="ico splash"><i></i><img src="img/tex/splash_potion.png" alt="${alt}"></span>` : `<span class="ico"><img src="img/tex/${tex}.png" alt="${alt}"></span>`;
const kicon = k => pic(D.tex[k.icon] || D.tex[k.id] || 'diamond_sword');
const title = p => { let t = -1; B.T.titleAt.forEach((a, i) => { if (p >= a) t = i; }); return t < 0 ? '' : `<span class="ttl" style="--c:${B.T.titleColor[t]}">${esc(B.T.titles[t])}</span>`; };
const link = p => '#/player/' + encodeURIComponent(p.name);
const time = t => `<time data-t="${t}" datetime="${new Date(t).toISOString()}"></time>`;
const span = s => s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
const signed = n => n > 0 ? `<b class="up">+${n}</b>` : n < 0 ? `<b class="down">${n}</b>` : `<b class="even">0</b>`;
const streak = n => n > 1 ? `<span class="up">${n} wins</span>` : n < -1 ? `<span class="down">${-n} losses</span>` : '-';
const empty = (h, t) => `<div class="none"><b>${h}</b><p>${t}</p></div>`;
function change(p) {
  if (!p.morning) return `<span class="mv new" title="New today">NEW</span>`;
  const d = p.morning - p.place;
  return d > 0 ? `<span class="mv up" title="${d} up since midnight">▲${d}</span>` : d < 0 ? `<span class="mv down" title="${-d} down since midnight">▼${-d}</span>` : `<span class="mv" title="Same place as at midnight">•</span>`;
}
const who = (p, px = 32) => `${head(p, px)}<span class="nm"><b>${esc(p.name)}</b>${flag(p.country)}</span>`;

/** What is still missing for the next step, the same rules as in the game. */
function next(r) {
  const T = B.T, t = r.tier;
  if (t <= 0) return { bar: r.games / T.placements, to: 'Placement', text: `${Math.max(0, T.placements - r.games)} more placement ${T.placements - r.games === 1 ? 'match' : 'matches'}` };
  if (t >= 18) return { bar: 1, to: '', text: 'Highest tier' };
  const n = t + 1, [games, strong, test] = T.need[n], from = T.rating[t], to = T.rating[n];
  const bar = Math.min(1, Math.max(0, (r.rating - from) / Math.max(1, to - from)));
  const text = r.rating < to ? `${to - r.rating} more rating` : r.games < games ? `${games - r.games} more matches` : r.strong < strong ? `${strong - r.strong} more wins against tier 3 or better`
    : test ? `Tier test: ${Math.max(0, r.test)} of ${test} wins in a row` : 'Win your next match';
  return { bar, to: T.name[n], text, n };
}

/* ------------------------------------------------------------ frame */

const NAV = [['', 'Home', 'grass_block_side'], ['leaderboard', 'Leaderboard', 'nether_star'], ['matches', 'Matches', 'netherite_sword'], ['tiers', 'Tiers', 'totem_of_undying'], ['modes', 'Modes', 'mace']];
const DISCORD = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.2a18 18 0 0 0-5.5 0L8.6 3a19.7 19.7 0 0 0-5 1.4C.5 9 -.3 13.500.1 18a20 20 0 0 0 6 3l1.300-2a13 13 0 0 1-2-1l.5-.4a14.200 14.200 0 0 0 12.200 0l.5.4a13 13 0 0 1-2 1l1.300 2a19.900 19.900 0 0 0 6-3c.5-5.200-.8-9.700-3.600-13.600ZM8 15.300c-1.200 0-2.200-1.100-2.200-2.400s1-2.400 2.200-2.400 2.200 1.100 2.200 2.400-1 2.400-2.200 2.400Zm8 0c-1.200 0-2.200-1.100-2.200-2.400s1-2.400 2.200-2.400 2.200 1.100 2.200 2.400-1 2.400-2.200 2.400Z"/></svg>`;
const invite = 'https://discord.gg/' + D.invite;

function frame() {
  $('#top').innerHTML = `
  <div data-part="strip"></div>
  <header class="hdr"><div class="wrap hdr-in">
    <a class="brand" href="#/"><img src="img/logo.svg" alt="" width="50" height="50"><div><b>D<span>PVP</span></b><small>BY DREAMSMP</small></div></a>
    <nav class="nav" id="nav">${NAV.map(([h, t, i]) => `<a href="#/${h}" data-nav="${h}"><img class="px" src="img/tex/${i}.png" alt="">${t}</a>`).join('')}<a href="${D.store}" target="_blank" rel="noopener"><img class="px" src="img/tex/emerald.png" alt="">Store</a></nav>
    <div class="hdr-r">
      <div class="find" id="find"><label class="sr" for="findIn">Find a player</label><input id="findIn" type="search" placeholder="Find a player" maxlength="20" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="findOut"><div class="find-out" id="findOut" role="listbox" hidden></div></div>
      <a class="btn btn-main dc" href="${invite}" target="_blank" rel="noopener">${DISCORD}<span>Discord</span></a>
      <button class="burger" id="burger" aria-label="Menu" aria-expanded="false"><span></span><span></span><span></span></button>
    </div>
  </div></header>`;
  $('#end').innerHTML = `<footer class="ftr"><div class="wrap">
    <div class="ftr-in">
      <div><a class="brand" href="#/"><img src="img/logo.svg" alt="" width="50" height="50"><div><b>D<span>PVP</span></b><small>BY DREAMSMP</small></div></a>
        <p>The PvP server of DreamSMP. Every tier, place and match on this page comes straight from the server.</p></div>
      <div><h4>Compete</h4><a href="#/leaderboard">Leaderboard</a><a href="#/matches">Matches</a><a href="#/tiers">How tiers work</a><a href="#/modes">All modes</a></div>
      <div><h4>DreamSMP</h4><a href="${D.store}" target="_blank" rel="noopener">Store</a><a href="${invite}" target="_blank" rel="noopener">Discord</a><button data-ip>Server IP: ${D.ip}</button></div>
    </div>
    <div class="legal"><span>© ${new Date().getFullYear()} DreamSMP. All rights reserved.</span><span>Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.</span></div>
  </div></footer>`;
}

function strip() {
  const left = Math.ceil((D.launch - Date.now()) / DAY);
  if (left > 0 && (!live || live.closed)) return `<div class="strip"><div class="strip-in"><span class="pill">${D.launchText}</span><span>Official launch of DPVP</span><span class="cd"><b>${left}</b>${left === 1 ? 'day' : 'days'} to go</span></div></div>`;
  if (awake() && live.closed) return `<div class="strip"><div class="strip-in"><span>DPVP is closed for maintenance right now. The leaderboard stays open.</span></div></div>`;
  return '';
}

/* ------------------------------------------------------------ shared blocks */

function status() {
  const on = awake();
  const words = !loaded && !live ? 'Connecting' : on ? 'Live' : live ? 'Server is off right now' : 'Waiting for the server';
  return `<span class="st ${on ? 'on' : ''}"><i></i>${words}${live ? ` <small>updated ${time(liveAt)}</small>` : ''}</span>`;
}
function podium(list, value) {
  if (list.length < 3) return '';
  const step = (p, n) => `<a class="pod p${n}" href="${link(p)}"><span class="pn">${doll(p, 5)}</span><span class="pb"><b>${n}</b><span class="nm"><b>${esc(p.name)}</b>${flag(p.country)}</span><small>${value(p)}</small></span></a>`;
  return `<div class="podium">${step(list[1], 2)}${step(list[0], 1)}${step(list[2], 3)}</div>`;
}
function matchRow(m, me) {
  const side = (p, won, d) => `<span class="ms ${won ? 'won' : ''}"><a href="${link(p)}">${head(p, 24)}<b>${esc(p.name)}</b></a>${signed(d)}</span>`;
  const k = kitOf(m.kit), flip = me && m.b === me;
  const [a, b, sa, sb, da, db, wa, wb] = flip ? [m.b, m.a, m.sb, m.sa, m.db, m.da, m.win === 1, m.win === 0] : [m.a, m.b, m.sa, m.sb, m.da, m.db, m.win === 0, m.win === 1];
  return `<div class="mr ${me ? wa ? 'w' : wb ? 'l' : 'd' : ''}"><a class="mk" href="#/leaderboard/${m.kit}" title="${esc(k.name)}">${kicon(k)}<span>${esc(k.name)}</span></a>${side(a, wa, da)}<span class="sc">${sa} : ${sb}</span>${side(b, wb, db)}<span class="mt">${time(m.at)}<small>${span(m.secs)}</small></span></div>`;
}
const overallRow = p => `<a class="tr ov ${moved.has(p.id) ? 'moved' : ''} ${p.place <= 3 ? 'n' + p.place : ''}" href="${link(p)}"><span class="pl">${p.place}</span>${change(p)}<span class="who">${who(p)}</span><span class="c-t">${tier(p.overall)}</span><span class="c-ti">${title(p.points)}</span><span class="c-k">${bestKits(p, 5)}</span><span class="c-wl">${num(p.w)}<i>-</i>${num(p.l)}</span><b class="c-p">${pts(p.points)}</b></a>`;
const bestKits = (p, n) => Object.values(p.k).filter(r => r.tier > 0 && B.kit[r.kit]).sort((a, b) => B.T.points[b.tier] - B.T.points[a.tier] || b.rating - a.rating).slice(0, n).map(r => `<span class="mini" style="--c:${B.T.color[r.tier]}" title="${esc(kitOf(r.kit).name)}: ${B.T.name[r.tier]}">${kicon(kitOf(r.kit))}<em>${B.T.name[r.tier]}</em></span>`).join('');
const overallHead = `<div class="tr th ov"><span class="pl">#</span><span></span><span>Player</span><span class="c-t">Tier</span><span class="c-ti">Title</span><span class="c-k">Best kits</span><span class="c-wl">Won - Lost</span><span class="c-p">Points</span></div>`;

/* ------------------------------------------------------------ pages */

const page = {};

page.home = () => ({
  title: 'DPVP · DreamSMP PvP Leaderboard and Tiers',
  html: `
  <section class="wall"><div class="wrap"><div class="screen hero">
    <div class="stars" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37 + 5) % 100}%;top:${(i * 23 + 7) % 62}%;animation-delay:${-(i % 7) * .6}s"></i>`).join('')}</div>
    <div class="hero-in">
      <div>
        <span data-part="status"></span>
        <h1>Fight for <em>your tier</em></h1>
        <p class="lead">Ranked 1v1 in ${B.kits.length} kits, open FFA arenas, duels and practice bots. Win, climb and see your place here within seconds.</p>
        <div class="hero-cta"><a class="btn btn-main btn-lg" href="#/leaderboard">Leaderboard</a><a class="btn btn-ghost btn-lg" href="#/tiers">How tiers work</a></div>
        <button class="ip" data-ip><span><small>Server IP, Java and Bedrock</small><b>${D.ip}</b></span><span class="cp">Copy</span></button>
      </div>
      <div class="hero-r" data-part="champs"></div>
    </div>
    <div class="ground" aria-hidden="true"></div>
  </div><div class="screen flat"><dl class="nums" data-part="nums"></dl></div></div></section>
  <div class="page wrap">
    <section class="cols">
      <div class="screen"><div class="scr-bar"><b>Top 10 overall</b><a href="#/leaderboard">Full leaderboard</a></div><div class="tbl slim" data-part="top"></div></div>
      <div class="side">
        <div class="screen"><div class="scr-bar"><b>Fighting now</b><span data-part="nowN"></span></div><div data-part="now"></div></div>
        <div class="screen"><div class="scr-bar"><b>New tiers</b></div><div data-part="ups"></div></div>
      </div>
    </section>
    <section class="sec"><div class="sec-t"><div><h2>Latest ranked matches</h2><p>With the rating every player won or lost.</p></div><a href="#/matches">All matches</a></div><div class="screen" data-part="recent"></div></section>
    <section class="sec"><div class="sec-t"><div><h2>Ranked kits</h2><p>Every kit has a tier and a leaderboard of its own.</p></div><a href="#/modes">All modes</a></div><div class="kits" data-part="kits"></div></section>
    <section class="sec"><h2 class="mb">From first match to HT1</h2><div class="steps">
      <div class="step"><i>1</i><b>Join the server</b><small>Connect to ${D.ip} with Java or Bedrock and walk into DPVP in the hub.</small></div>
      <div class="step"><i>2</i><b>Play ${B.T.placements} placements</b><small>Pick a kit and right click the sword. After ${B.T.placements} matches you get your first tier.</small></div>
      <div class="step"><i>3</i><b>Win the tier test</b><small>Enough rating opens a test. Win it in a row and the next tier is yours.</small></div>
      <div class="step"><i>4</i><b>Climb the board</b><small>Your best ${B.T.counted} kits add up to your overall points, title and place.</small></div>
    </div></section>
  </div>
  <section class="band alt"><div class="wrap two">
    <a class="big dcord" href="${invite}" target="_blank" rel="noopener"><span class="bi">${DISCORD}</span><span><b>Join our Discord</b><small data-part="members"></small></span><em>Join</em></a>
    <a class="big store" href="${D.store}" target="_blank" rel="noopener"><span class="bi">${pic('emerald')}</span><span><b>DreamSMP Store</b><small>Ranks, crate keys and coins for DreamSMP Survival.</small></span><em>Open</em></a>
  </div></section>`,
  parts: {
    status,
    champs: () => B.ranked.length >= 3 ? podium(B.ranked, p => `${pts(p.points)} points`) : `<div class="hero-logo"><img src="img/logo.svg" alt="DreamSMP"></div>`,
    nums: () => {
      const on = awake(), n = v => on ? num(v) : '-', matches = B.players.reduce((s, p) => s + p.w + p.l + p.d, 0) / 2;
      return `<div><dt>Players online</dt><dd class="g">${n(live?.online)}</dd></div><div><dt>Fights right now</dt><dd>${n(live?.fights)}</dd></div><div><dt>Ranked players</dt><dd class="y">${num(B.ranked.length)}</dd></div><div><dt>Ranked matches played</dt><dd>${num(Math.round(matches))}</dd></div>`;
    },
    top: () => B.ranked.length ? overallHead + B.ranked.slice(0, 10).map(overallRow).join('') : empty('The board is empty', `Finish ${B.T.placements} placement matches in any kit and take the first place.`),
    nowN: () => awake() ? `${num(live.queue)} in queue` : '',
    now: () => {
      if (!awake()) return empty('Nothing to show', live ? 'The server is off or restarting.' : 'The first fights show up here.');
      const l = live.now || [];
      const other = [live.ffa && `${num(live.ffa)} in FFA`, live.world && `${num(live.world)} in the open world`].filter(Boolean).join(', ');
      return (l.length ? l.slice(0, 6).map(f => { const k = kitOf(f.k); return `<div class="nw"><span class="kc">${kicon(k)}</span><span><b>${f.s.length ? `${esc(f.s[0])} <i>vs</i> ${esc(f.s[1])}` : esc(k.name)}</b><small>${esc(f.l || k.name)}, ${esc(k.name)}</small></span>${f.s.length ? `<span class="sc">${f.p[0]} : ${f.p[1]}</span>` : `<small>${f.n} players</small>`}</div>`; }).join('') : empty('Quiet right now', 'Queue up and be the next fight.')) + (other ? `<p class="also">Also playing: ${other}</p>` : '');
    },
    ups: () => B.ups.length ? B.ups.slice(0, 6).map(u => `<a class="nw" href="${link(u.p)}">${head(u.p, 32)}<span><b>${esc(u.p.name)}</b><small>${esc(kitOf(u.kit).name)}, ${time(u.at)}</small></span><span class="fromto">${u.from ? tier(u.from) + '<i>›</i>' : ''}${tier(u.to)}</span></a>`).join('') : empty('No promotions yet', 'Whoever reaches a new tier is shown here.'),
    recent: () => B.log.length ? B.log.slice(0, 8).map(m => matchRow(m)).join('') : empty('No ranked matches yet', 'The first match shows up here right after it ends.'),
    kits: () => B.kits.map(k => `<a class="kt" href="#/leaderboard/${k.id}">${kicon(k)}<span><b>${esc(k.name)}</b><small>${B.boards[k.id][0] ? `#1 ${esc(B.boards[k.id][0].name)}` : 'First place is free'}</small></span></a>`).join(''),
    members: () => members ? `${num(members.all)} members, ${num(members.on)} online now` : 'News, events and people to fight with.'
  }
});

const seen = { q: '', country: '', n: 50, m: 40, mk: '' };
page.leaderboard = id => {
  const kit = id && B.kit[id] ? B.kit[id] : null;
  if (id && !kit && B.real) return page.lost('This kit does not exist', 'It may have a new name.');
  seen.q = ''; seen.country = ''; seen.n = 50;
  const list = () => (kit ? B.boards[kit.id] : B.ranked).filter(p => (!seen.country || p.country === seen.country) && (!seen.q || p.name.toLowerCase().includes(seen.q)));
  const row = p => { const r = p.k[kit.id]; return `<a class="tr kb ${r.place <= 3 ? 'n' + r.place : ''}" href="${link(p)}"><span class="pl">${r.place}</span><span class="who">${who(p)}</span><span class="c-t">${tier(r.tier)}${r.test >= 0 ? '<small class="tst">Tier test</small>' : ''}</span><b class="c-p">${num(r.rating)}</b><span class="c-wl">${num(r.w)}<i>-</i>${num(r.l)}</span><span class="c-x">${pct(r.w, r.l)}</span><span class="c-x">${streak(r.streak)}</span><span class="c-x">${tier(r.peak)}</span></a>`; };
  const top = `<div class="tr th kb"><span class="pl">#</span><span>Player</span><span class="c-t">Tier</span><span class="c-p">Rating</span><span class="c-wl">Won - Lost</span><span class="c-x">Win rate</span><span class="c-x">Streak</span><span class="c-x">Best tier</span></div>`;
  return {
    title: (kit ? kit.name + ' leaderboard' : 'Leaderboard') + ' · DPVP',
    html: `
    <section class="wall phead"><div class="wrap"><div class="screen"><div class="phead-in"><div class="phead-ic">${kit ? kicon(kit) : pic('nether_star')}</div><div><span data-part="status"></span><h1>${kit ? esc(kit.name) : 'Leaderboard'}</h1><p>${kit ? esc(D.about[kit.id] || 'Ranked 1v1.') + ` First to ${kit.rounds}.` : `The best ${B.T.counted} kits of every player, added up. Places move right after each match.`}</p></div></div></div></div></section>
    <div class="page wrap">
      <nav class="tabs" aria-label="Kits"><a class="tab ${kit ? '' : 'on'}" href="#/leaderboard">${pic('nether_star')}Overall</a>${B.kits.map(k => `<a class="tab ${kit?.id === k.id ? 'on' : ''}" href="#/leaderboard/${k.id}">${kicon(k)}${esc(k.name)}</a>`).join('')}</nav>
      <div data-part="podium"></div>
      <div class="screen"><div class="scr-bar tools"><label class="fld"><span class="sr">Search in this list</span><input type="search" id="lbQ" placeholder="Search in this list" maxlength="20" autocomplete="off" spellcheck="false"></label><label class="fld"><span class="sr">Country</span><select id="lbC" data-part="countries"></select></label><span data-part="count"></span></div>
      <div class="tbl" data-part="rows"></div></div>
      <p class="foot">${kit ? `Players who did not fight in this kit for ${B.T.days} days are not listed until their next match.` : 'The arrows show how far somebody moved since midnight in India.'}</p>
    </div>`,
    parts: {
      status,
      podium: () => { const l = kit ? B.boards[kit.id] : B.ranked; return l.length >= 3 ? `<div class="screen pods">${podium(l, p => kit ? `${B.T.name[p.k[kit.id].tier]}, ${num(p.k[kit.id].rating)}` : `${pts(p.points)} points`)}</div>` : ''; },
      countries: () => { const c = new Map(); for (const p of kit ? B.boards[kit.id] : B.ranked) if (p.country) c.set(p.country, (c.get(p.country) || 0) + 1); return `<option value="">All countries</option>` + [...c].sort((a, b) => b[1] - a[1] || land(a[0]).localeCompare(land(b[0]))).map(([k, n]) => `<option value="${esc(k)}"${k === seen.country ? ' selected' : ''}>${esc(land(k))} (${n})</option>`).join(''); },
      count: () => { const n = list().length; return `${num(n)} ${n === 1 ? 'player' : 'players'}`; },
      rows: () => {
        const l = list();
        if (!l.length) return seen.q || seen.country ? empty('Nobody found', 'Try another name or country.') : empty('The first places are free', `Finish ${B.T.placements} placement matches${kit ? ' in ' + esc(kit.name) : ''} and your name is here.`);
        return (kit ? top + l.slice(0, seen.n).map(row).join('') : overallHead + l.slice(0, seen.n).map(overallRow).join('')) + (l.length > seen.n ? `<button class="btn btn-ghost more" data-more="n">Show more</button>` : '');
      }
    },
    after() {
      $('#lbQ').addEventListener('input', e => { seen.q = e.target.value.trim().toLowerCase(); seen.n = 50; fill(); });
      $('#lbC').addEventListener('change', e => { seen.country = e.target.value; seen.n = 50; fill(); });
      $('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  };
};

let chartKit = '';
page.player = name => {
  chartKit = '';
  const P = () => B.names.get(String(name || '').toLowerCase());
  const games = p => B.log.filter(m => m.a === p || m.b === p);
  return {
    title: (P()?.name || name) + ' · DPVP',
    html: `<div data-part="all"></div>`,
    parts: { all: () => {
      const p = P();
      if (!p) return B.real || loaded ? lostHtml('Nobody with this name', `<b>${esc(name)}</b> has not played a ranked match or FFA on DPVP yet.`) : `<div class="page wrap">${empty('Loading', 'One moment.')}</div>`;
      const mine = games(p), kits = Object.values(p.k).filter(r => B.kit[r.kit]).sort((a, b) => b.tier - a.tier || b.rating - a.rating);
      const lines = kits.map(r => r.kit).filter(k => mine.filter(m => m.kit === k).length >= 2);
      if (!lines.includes(chartKit)) chartKit = lines.sort((a, b) => mine.filter(m => m.kit === b).length - mine.filter(m => m.kit === a).length)[0] || '';
      const riv = new Map();
      for (const m of mine) { const o = m.a === p ? m.b : m.a, r = riv.get(o) || { o, w: 0, l: 0 }; if (m.win >= 0) (m.win === 0) === (m.a === p) ? r.w++ : r.l++; riv.set(o, r); }
      const rivals = [...riv.values()].sort((a, b) => b.w + b.l - a.w - a.l).slice(0, 5);
      return `
      <section class="wall phead"><div class="wrap"><div class="screen pro">
        <div class="pro-d">${doll(p, 7)}</div>
        <div class="pro-i"><p class="crumbs"><a href="#/leaderboard">Leaderboard</a> › ${esc(p.name)}</p><h1>${esc(p.name)} ${flag(p.country)}</h1>
          <p class="pro-t">${p.points ? `${tier(p.overall, 'bigt')}${title(p.points)}` : `<span class="ttl" style="--c:#9AA3B2">No tier yet</span>`}${p.country ? `<span>${esc(land(p.country))}</span>` : ''}</p>
          <button class="btn btn-ghost btn-sm" data-share>Copy profile link</button></div>
        <dl class="nums"><div><dt>Overall place</dt><dd class="y">${p.place ? '#' + p.place : '-'}</dd></div><div><dt>Points</dt><dd>${pts(p.points)}</dd></div><div><dt>Won - Lost</dt><dd>${num(p.w)} - ${num(p.l)}</dd></div><div><dt>Win rate</dt><dd class="g">${pct(p.w, p.l)}</dd></div><div><dt>Best streak</dt><dd>${num(p.best)}</dd></div></dl>
      </div></div></section>
      <div class="page wrap">
        <section class="sec"><h2 class="mb">Tiers in every kit</h2>${kits.length ? `<div class="kcards">${kits.map(r => {
          const k = kitOf(r.kit), n = next(r);
          return `<a class="kcard" href="#/leaderboard/${r.kit}"><span class="kh">${kicon(k)}<span><b>${esc(k.name)}</b><small>${r.idle ? `No match for ${B.T.days} days` : r.place ? `Place ${r.place} of ${B.boards[r.kit].length}` : `Placement ${r.games} of ${B.T.placements}`}</small></span>${tier(r.tier, 'bigt')}</span>
            <span class="bar" role="img" aria-label="${Math.round(n.bar * 100)} percent of the way${n.to ? ' to ' + n.to : ''}"><i style="width:${(n.bar * 100).toFixed(1)}%"></i></span><span class="bn"><span>${esc(n.text)}</span><span>${n.n ? n.to : ''}</span></span>
            <span class="ks"><span><small>Rating</small>${num(r.rating)}</span><span><small>Won - Lost</small>${r.w} - ${r.l}</span><span><small>Streak</small>${streak(r.streak)}</span><span><small>Best tier</small>${tier(r.peak)}</span></span></a>`;
        }).join('')}</div>` : `<div class="screen">${empty('No ranked matches yet', 'Tiers show up after the first ranked match.')}</div>`}</section>
        ${chartKit ? `<section class="sec"><div class="sec-t"><div><h2>Rating over time</h2><p>${esc(kitOf(chartKit).name)}, last ${mine.filter(m => m.kit === chartKit).length} ranked matches</p></div></div>${lines.length > 1 ? `<div class="tabs small">${lines.map(k => `<button class="tab ${k === chartKit ? 'on' : ''}" data-chart="${k}">${kicon(kitOf(k))}${esc(kitOf(k).name)}</button>`).join('')}</div>` : ''}<div class="screen chart">${chart(p, mine.filter(m => m.kit === chartKit))}</div></section>` : ''}
        <section class="cols">
          <div class="screen"><div class="scr-bar"><b>Last ranked matches</b></div>${mine.length ? mine.slice(0, 15).map(m => matchRow(m, p)).join('') : empty('Nothing here yet', 'Ranked matches of this player are listed here.')}</div>
          <div class="side">
            <div class="screen"><div class="scr-bar"><b>Rivals</b></div>${rivals.length ? rivals.map(r => `<a class="nw" href="${link(r.o)}">${head(r.o, 32)}<span><b>${esc(r.o.name)}</b><small>${r.w + r.l} ${r.w + r.l === 1 ? "match" : "matches"}</small></span><span class="sc">${r.w} : ${r.l}</span></a>`).join('') : empty('No rivals yet', 'Whoever they meet most often.')}</div>
            <div class="screen"><div class="scr-bar"><b>FFA</b></div>${p.ffa ? `<div class="ffa"><span><small>Kills</small>${num(p.ffa[0])}</span><span><small>Deaths</small>${num(p.ffa[1])}</span><span><small>K/D</small>${(p.ffa[0] / Math.max(1, p.ffa[1])).toFixed(2)}</span><span><small>Best streak</small>${num(p.ffa[2])}</span></div>` : empty('Not in FFA yet', 'Kills in the open arenas count here.')}</div>
          </div>
        </section>
      </div>`;
    } }
  };
};

/** One line: the rating after every match. The matches below the chart hold the same numbers as text. */
function chart(p, list) {
  const pts = [...list].reverse().map(m => ({ r: m.a === p ? m.ra : m.rb, d: m.a === p ? m.da : m.db, o: m.a === p ? m.b : m.a, at: m.at })).filter(x => x.r > 0);
  if (pts.length < 2) return empty('Not enough matches', 'Two matches make a line.');
  const W = 1000, H = 260, L = 46, R = 62, T = 14, Q = 14;
  let lo = Math.min(...pts.map(x => x.r)), hi = Math.max(...pts.map(x => x.r));
  const room = Math.max(20, (hi - lo) * .15); lo -= room; hi += room;
  const x = i => L + i * (W - L - R) / (pts.length - 1), y = r => T + (hi - r) * (H - T - Q) / (hi - lo);
  let marks = B.T.rating.map((r, t) => ({ r, t })).filter(m => m.t > 1 && m.r > lo && m.r < hi);
  while (marks.length > 5) marks = marks.filter((_, i) => i % 2 === 0);
  const data = pts.map((q, i) => [+(x(i) / W).toFixed(4), +(y(q.r) / H).toFixed(4), q.r, q.d, q.o.name, q.at]);
  const last = pts[pts.length - 1];
  return `<div class="ch" data-chart-data="${esc(JSON.stringify(data))}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Rating from ${pts[0].r} to ${last.r}">
    ${marks.map(m => `<line x1="${L}" x2="${W - R}" y1="${y(m.r)}" y2="${y(m.r)}" class="gl"/>`).join('')}
    <polyline points="${pts.map((q, i) => x(i).toFixed(1) + ',' + y(q.r).toFixed(1)).join(' ')}" class="ln"/></svg>
    ${marks.map(m => `<span class="ax" style="top:${y(m.r) / H * 100}%">${B.T.name[m.t]}</span>`).join('')}
    <i class="pt" style="top:${y(last.r) / H * 100}%;left:${x(pts.length - 1) / W * 100}%"></i><span class="end" style="top:${y(last.r) / H * 100}%;left:${x(pts.length - 1) / W * 100}%">${num(last.r)}</span>
    <span class="cur" hidden><i></i></span><span class="tip" hidden></span></div>`;
}

page.matches = () => {
  seen.m = 40; seen.mk = '';
  const list = () => B.log.filter(m => !seen.mk || m.kit === seen.mk);
  return {
    title: 'Matches · DPVP',
    html: `<section class="wall phead"><div class="wrap"><div class="screen"><div class="phead-in"><div class="phead-ic">${pic('netherite_sword')}</div><div><span data-part="status"></span><h1>Matches</h1><p>The latest ranked matches on DPVP. New ones appear on their own.</p></div></div></div></div></section>
    <div class="page wrap"><section class="sec"><div class="screen"><div class="scr-bar"><b>Fighting now</b><span data-part="nowN"></span></div><div class="nows" data-part="now"></div></div></section>
    <div class="screen"><div class="scr-bar tools"><b>Finished</b><label class="fld"><span class="sr">Kit</span><select id="mk"><option value="">All kits</option>${B.kits.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select></label></div><div data-part="rows"></div></div></div>`,
    parts: {
      status, nowN: () => awake() ? `${num(live.queue)} in queue` : '', now: page.home().parts.now,
      rows: () => { const l = list(); return l.length ? l.slice(0, seen.m).map(m => matchRow(m)).join('') + (l.length > seen.m ? `<button class="btn btn-ghost more" data-more="m">Show more</button>` : '') : empty('No ranked matches yet', 'The first match shows up here right after it ends.'); }
    },
    after() { $('#mk').addEventListener('change', e => { seen.mk = e.target.value; seen.m = 40; fill(); }); }
  };
};

page.tiers = () => ({
  title: 'How tiers work · DPVP',
  html: `<section class="wall phead"><div class="wrap"><div class="screen"><div class="phead-in"><div class="phead-ic">${pic('totem_of_undying')}</div><div><h1>How tiers work</h1><p>Six tiers with three steps each: low (LT), mid (MT) and high (HT). LT6 is the start, HT1 is the top. Every kit has its own.</p></div></div></div></div></section>
  <div class="page wrap" data-part="all"></div>`,
  parts: { all: () => {
    const T = B.T, row = n => { const s = [1, 2, 3].map(i => (6 - n) * 3 + i), [g, st, te] = T.need[s[0]];
      return `<div class="lad" style="--c:${T.color[s[0]]}"><b class="ln">Tier ${n}</b>${s.map(t => `<span class="ls">${tier(t, 'bigt')}<small>${t === 1 ? 'Start' : num(T.rating[t]) + ' rating'}</small><small>${pts(T.points[t])} points</small></span>`).join('')}<span class="lr">${[g ? `${g} matches in the kit` : '', st ? `${st} wins against tier 3 or better` : '', te ? `Tier test: ${te} wins in a row` : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('') || '<span>Open to everybody after the placement</span>'}</span></div>`; };
    return `<section class="sec"><h2 class="mb">The ladder</h2><div class="screen">${[1, 2, 3, 4, 5, 6].map(row).join('')}</div></section>
    <section class="sec"><h2 class="mb">The rules</h2><div class="rules">
      <div><h3>Placement</h3><p>The first ${T.placements} matches in a kit find out where you belong. The best result is ${T.name[T.placed]}, everything above has to be earned.</p></div>
      <div><h3>Rating</h3><p>You win more against strong players and less against weak ones. A clear 3 to 0 moves the rating a little more than a close 3 to 2.</p></div>
      <div><h3>Tier test</h3><p>For a new tier number you need the rating, the matches and then a row of wins. One lost match starts the test again.</p></div>
      <div><h3>Losing a tier</h3><p>You drop one step when your rating falls more than ${T.cushion} below what the step needs. One bad match does not cost a tier.</p></div>
      <div><h3>Fair play</h3><p>Friends, party members and players on the same connection never meet in ranked. The same two players count less and less on one day.</p></div>
      <div><h3>Taking a break</h3><p>After ${T.days} days without a match in a kit you leave its leaderboard and count one step lower overall. Your next match brings you back.</p></div>
    </div></section>
    <section class="sec"><h2 class="mb">Overall points and titles</h2><p class="lead mb">Your best ${T.counted} kits give points. The sum decides your place, your overall tier and your title.</p><div class="screen titles">${T.titles.map((n, i) => `<span style="--c:${T.titleColor[i]}"><b>${esc(n)}</b><small>${i ? 'from ' + pts(T.titleAt[i]) + ' points' : 'First tier in any kit'}</small></span>`).join('')}</div></section>
    <p><a class="btn btn-main btn-lg" href="#/leaderboard">See the leaderboard</a></p>`;
  } }
});

page.modes = () => ({
  title: 'Modes · DPVP',
  html: `<section class="wall phead"><div class="wrap"><div class="screen"><div class="phead-in"><div class="phead-ic">${pic('mace')}</div><div><h1>Modes</h1><p>${B.kits.length} ranked kits and more ways to play. Every item can be moved to where you want it in the kit editor.</p></div></div></div></div></section>
  <div class="page wrap"><div data-part="kits"></div>
  <section class="sec"><h2 class="mb">More to play</h2><div class="rules">
    <div><h3>FFA</h3><p>Open arenas for most kits. Join, fight whoever is there and leave whenever you want.</p></div>
    <div><h3>Manhunt FFA</h3><p>A real world with chests to loot and one mace for everybody. Find it before the others do.</p></div>
    <div><h3>Duels</h3><p>Challenge anybody: any kit, any map, first to 1 up to 10. With or without rating.</p></div>
    <div><h3>Practice bots</h3><p>Easy, medium or hard. Train a kit before you queue, nothing is counted.</p></div>
    <div><h3>Open world</h3><p>Bring your own kit from the kit room and meet somebody at a random place.</p></div>
    <div><h3>Party</h3><p>Play with friends: free for all, two teams or against another party.</p></div>
  </div></section></div>`,
  parts: { kits: () => B.cats.map(([id, name]) => { const l = B.kits.filter(k => k.cat === id); return l.length ? `<section class="sec"><h2 class="mb">${esc(name)}</h2><div class="mcards">${l.map(k => { const b = B.boards[k.id]; return `<a class="mcard" href="#/leaderboard/${k.id}"><span class="mi">${kicon(k)}</span><span class="mb2"><b>${esc(k.name)}</b><small>${esc(D.about[k.id] || 'Ranked 1v1.')}</small><span class="mf"><span>First to ${k.rounds}</span><span>${b.length ? `${num(b.length)} ranked` : 'Nobody ranked yet'}</span></span></span></a>`; }).join('')}</div></section>` : ''; }).join('') }
});

const lostHtml = (h, t) => `<div class="page wrap lost"><div class="screen">${empty(h, t)}<p><a class="btn btn-main" href="#/leaderboard">Leaderboard</a> <a class="btn btn-ghost" href="#/">Home</a></p></div></div>`;
page.lost = (h = 'This page does not exist', t = 'Maybe the link is old.') => ({ title: 'Not found · DPVP', html: lostHtml(h, esc(t)), parts: {} });

/* ------------------------------------------------------------ drawing */

let view = null, here = '';
const drawn = new WeakMap();
/** Only what really changed is drawn again, so nothing jumps while somebody reads or types. */
function fill() {
  const parts = { strip, ...(view?.parts || {}) };
  for (const el of $$('[data-part]')) {
    const f = parts[el.dataset.part];
    if (!f || el === document.activeElement) continue;
    const html = f();
    if (drawn.get(el) === html) continue;
    drawn.set(el, html);
    el.innerHTML = html;
  }
  clock();
}
function clock() {
  const now = Date.now();
  for (const e of $$('time[data-t]')) {
    const s = Math.max(0, Math.round((now - e.dataset.t) / 1000));
    const t = s < 5 ? 'just now' : s < 60 ? s + 's ago' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : s < 86400 * 30 ? Math.floor(s / 86400) + ' d ago' : new Date(+e.dataset.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (e.textContent !== t) e.textContent = t;
  }
}
let shownKits = '';
// a link starts at the top, the back button goes back to where somebody was
const spots = {};
let fresh = true, was = '';
history.scrollRestoration = 'manual';
function go(keep) {
  let [name, arg] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  name = name || 'home';
  const make = Object.hasOwn(page, name) && name !== 'lost' ? page[name] : null;
  view = make ? make(arg) : page.lost();
  here = name;
  shownKits = JSON.stringify(B.kits);
  $('#main').innerHTML = view.html;
  document.title = view.title;
  $$('[data-nav]').forEach(a => { const on = a.dataset.nav === (name === 'home' ? '' : name === 'player' ? 'leaderboard' : name); a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('#nav').classList.remove('open'); $('#burger').setAttribute('aria-expanded', 'false');
  view.after?.();
  fill();
  if (!keep) scrollTo({ top: fresh ? 0 : spots[location.hash] || 0, behavior: 'instant' });
  fresh = false; was = location.hash;
}

/* ------------------------------------------------------------ hands */

let toastT;
function toast(t) { $('.toast')?.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; document.body.append(e); clearTimeout(toastT); toastT = setTimeout(() => e.remove(), 2200); }
async function copy(text, said) {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.append(a); a.select(); try { document.execCommand('copy'); } finally { a.remove(); } }
  toast(said);
}
function suggest(q) {
  const out = $('#findOut'), input = $('#findIn');
  q = q.trim().toLowerCase();
  const l = q ? B.players.filter(p => p.name.toLowerCase().includes(q)).sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q) || (a.place || 1e9) - (b.place || 1e9)).slice(0, 7) : [];
  out.innerHTML = l.map((p, i) => `<a href="${link(p)}" role="option" aria-selected="${i === 0}">${head(p, 24)}<b>${esc(p.name)}</b>${p.points ? tier(p.overall) : ''}</a>`).join('') || (q ? '<p>Nobody found</p>' : '');
  out.hidden = !q; input.setAttribute('aria-expanded', String(!!q));
}
document.addEventListener('click', e => {
  if (e.target.closest('a[href^="#"]')) { fresh = true; spots[was] = scrollY; }
  const t = e.target.closest('[data-ip],[data-share],[data-more],[data-chart],#burger');
  if (!e.target.closest('#find') || e.target.closest('#findOut a')) { $('#findOut').hidden = true; $('#findIn').setAttribute('aria-expanded', 'false'); if (e.target.closest('#findOut a')) $('#findIn').value = ''; }
  if (!t) return;
  if (t.id === 'burger') t.setAttribute('aria-expanded', String($('#nav').classList.toggle('open')));
  else if ('ip' in t.dataset) copy(D.ip, 'Copied ' + D.ip);
  else if ('share' in t.dataset) copy(location.href, 'Profile link copied');
  else if (t.dataset.more) { seen[t.dataset.more] += 50; fill(); }
  else if (t.dataset.chart) { chartKit = t.dataset.chart; fill(); }
});
document.addEventListener('input', e => { if (e.target.id === 'findIn') suggest(e.target.value); });
document.addEventListener('focusin', e => { if (e.target.id === 'findIn' && e.target.value) suggest(e.target.value); });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'findIn') return;
  const l = $$('#findOut a'), at = l.findIndex(a => a.getAttribute('aria-selected') === 'true');
  if (e.key === 'Escape') { e.target.value = ''; suggest(''); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) { e.preventDefault(); const n = (at + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length; l.forEach((a, i) => a.setAttribute('aria-selected', String(i === n))); }
  else if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); fresh = true; spots[was] = scrollY; location.hash = l[at] ? l[at].getAttribute('href') : '#/player/' + encodeURIComponent(e.target.value.trim()); e.target.value = ''; suggest(''); e.target.blur(); }
});
document.addEventListener('pointermove', e => {
  const box = e.target.closest?.('.ch');
  if (!box) { $$('.ch .tip:not([hidden]),.ch .cur:not([hidden])').forEach(x => x.hidden = true); return; }
  const data = JSON.parse(box.dataset.chartData), r = box.getBoundingClientRect(), at = (e.clientX - r.left) / r.width;
  const q = data.reduce((a, b) => Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a);
  const cur = $('.cur', box), tip = $('.tip', box);
  cur.hidden = tip.hidden = false;
  cur.style.left = q[0] * 100 + '%'; $('i', cur).style.top = q[1] * 100 + '%';
  tip.innerHTML = `<b>${num(q[2])}</b> ${signed(q[3])}<small>against ${esc(q[4])}, ${time(q[5])}</small>`;
  clock();
  const w = tip.offsetWidth, x = q[0] * r.width;
  tip.style.left = Math.max(0, x + 14 + w > r.width ? x - w - 14 : x + 14) + 'px';
});

addEventListener('hashchange', () => { if (location.hash !== was) go(); });
addEventListener('scroll', () => { if (location.hash === was) spots[was] = scrollY; }, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });

/* ------------------------------------------------------------ start */

try { const s = localStorage.getItem('dpvp_board'); if (s) B = shape(JSON.parse(s)); } catch { B = shape(null); }
frame();
go();
const later = () => setTimeout(async () => { if (!document.hidden) { await update(); refit(); } later(); }, misses ? Math.min(60000, 15000 * misses) : 15000);
/** New kits on the server change tabs and lists that are drawn only once. */
function refit() { if (shownKits !== JSON.stringify(B.kits)) go(true); }
update().then(refit);
later();
discord();
setInterval(clock, 1000);
})();
