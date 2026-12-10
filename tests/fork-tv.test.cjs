const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(require.resolve(path), 'utf8');
const source = read('../core/cmd/hongguotv/ui/fork-tv.js');
const app = read('../core/cmd/hongguotv/ui/app.js');
const html = read('../core/cmd/hongguotv/ui/index.html');
const announcements = read('../core/cmd/hongguotv/ui/announcements.js');
const appCss = read('../core/cmd/hongguotv/ui/app.css');
const i18n = read('../core/cmd/hongguotv/ui/i18n.js');
const shell = read('../android/app/src/main/java/rocks/aston/hongguotv/MainActivity.java');

// A page with just enough of index.html for fork-tv.js: the playback control bar,
// the action column beside the video, the 找剧 page, one 榜单雷达 table and, with
// railPage(), the menu rail and 我的.
function fakeDocument() {
  const doc = { elements: [], activeElement: null, clicks: [] };
  doc.documentElement = element(doc, { tagName: 'HTML', className: '' });
  doc.head = element(doc, { tagName: 'HEAD', className: '' });
  doc.body = element(doc, { tagName: 'BODY', className: '' });
  doc.querySelectorAll = selector => doc.elements.filter(el => matches(el, selector));
  doc.querySelector = selector => doc.querySelectorAll(selector)[0] || null;
  doc.getElementById = id => doc.elements.find(el => el.id === id) || null;
  doc.createElement = tagName => element(doc, { tagName });
  doc.createElementNS = (namespace, tagName) => element(doc, { tagName, namespace });
  return doc;
}
function family(el) { return el.children.reduce((list, child) => list.concat(child, family(child)), []); }
function element(doc, options) {
  let classes = new Set((options.className || '').split(/\s+/).filter(Boolean));
  const attributes = Object.assign({}, options.attributes);
  const el = {
    parentNode: options.parent || null, children: [], tagName: (options.tagName || 'BUTTON').toUpperCase(), id: options.id || '',
    disabled: false, hidden: !!options.hidden, textContent: '', appended: [], attributes, listeners: {},
    rect: { top: options.top || 0, left: options.left || 0, width: options.width || 100, height: options.height || 40, get bottom() { return this.top + this.height; } },
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name),
      toggle: (name, force) => { const on = force === undefined ? !classes.has(name) : !!force; if (on) classes.add(name); else classes.delete(name); return on; }
    },
    getAttribute: name => attributes[name] !== undefined ? attributes[name] : null,
    setAttribute: (name, value) => { attributes[name] = String(value); if (name === 'id') el.id = attributes[name]; },
    setAttributeNS: (namespace, name, value) => { attributes[name] = String(value); },
    removeAttribute: name => { delete attributes[name]; },
    get className() { return Array.from(classes).join(' '); },
    set className(value) { classes = new Set(String(value).split(/\s+/).filter(Boolean)); },
    get firstChild() { return el.children[0] || null; },
    get nextSibling() { const list = el.parentNode ? el.parentNode.children : []; return list[list.indexOf(el) + 1] || null; },
    getClientRects() { return el.hidden ? [] : [el.rect]; },
    getBoundingClientRect() { return el.rect; },
    get previousElementSibling() { const list = el.parentNode ? el.parentNode.children : []; return list[list.indexOf(el) - 1] || null; },
    get nextElementSibling() { const list = el.parentNode ? el.parentNode.children : []; return list[list.indexOf(el) + 1] || null; },
    focus() { doc.activeElement = el; },
    addEventListener(type, listener) { (el.listeners[type] = el.listeners[type] || []).push(listener); },
    click() { doc.clicks.push(el); (el.listeners.click || []).forEach(listener => listener({ currentTarget: el })); },
    appendChild(child) { return el.insertBefore(child, null); },
    insertBefore(node, reference) {
      // As in a browser: an element taken out of its parent loses the cursor, and so does anything inside it.
      for (let at = doc.activeElement; at; at = at.parentNode) if (at === node) { doc.activeElement = doc.body; break; }
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = el;
      el.children.splice(reference ? el.children.indexOf(reference) : el.children.length, 0, node);
      el.appended.push(node);
      return node;
    },
    removeChild(node) { el.children.splice(el.children.indexOf(node), 1); node.parentNode = null; return node; },
    querySelectorAll(selector) { return family(el).filter(node => matches(node, selector)); },
    querySelector(selector) { return el.querySelectorAll(selector)[0] || null; }
  };
  if (el.parentNode) el.parentNode.children.push(el);
  doc.elements.push(el);
  return el;
}
// What fork-tv.js asks of a page: #id, .class, a tag, [attribute], [attribute="value"],
// joined on one element and with spaces for ancestors, or any of these in a comma list.
function matchesOne(el, token) {
  const attributes = token.match(/\[[^\]]*\]/g) || [];
  const plain = token.replace(/\[[^\]]*\]/g, '');
  const tag = plain.match(/^[a-zA-Z][\w-]*/), id = plain.match(/#([\w-]+)/);
  if (tag && el.tagName !== tag[0].toUpperCase()) return false;
  if (id && el.id !== id[1]) return false;
  if (!(plain.match(/\.([\w-]+)/g) || []).every(name => el.classList.contains(name.slice(1)))) return false;
  return attributes.every(attribute => {
    const match = attribute.slice(1, -1).match(/^([\w-]+)(?:="([^"]*)")?$/);
    return !!match && (match[2] === undefined ? el.attributes[match[1]] !== undefined : el.attributes[match[1]] === match[2]);
  });
}
function matches(el, selector) {
  return selector.split(',').some(part => {
    const tokens = part.trim().split(/\s+/);
    if (!tokens.length || !matchesOne(el, tokens.pop())) return false;
    let node = el.parentNode;
    for (const token of tokens.reverse()) {
      while (node && !matchesOne(node, token)) node = node.parentNode;
      if (!node) return false;
      node = node.parentNode;
    }
    return true;
  });
}
function playbackPage({ cinema = true } = {}) {
  const doc = fakeDocument();
  const shell = element(doc, { className: 'app-shell' });
  const nav = element(doc, { className: 'side-nav', parent: element(doc, { className: 'sidebar', parent: shell }) });
  const sideItem = element(doc, { className: 'side-item', parent: nav, attributes: { 'data-page': 'recommend' } });
  sideItem.hidden = cinema;
  const column = element(doc, { className: 'right-actions', parent: shell });
  const action = name => element(doc, { className: 'round-action', parent: column, top: { like: 100, favorite: 200, comment: 300 }[name], attributes: { 'data-action': name } });
  const like = action('like'), favorite = action('favorite'), comment = action('comment');
  const controls = element(doc, { className: 'bottom-controls', parent: shell });
  const timeline = element(doc, { className: 'playback-timeline', parent: controls });
  const progress = element(doc, { className: 'control-button progress-track', parent: timeline, id: 'control-progress' });
  const buttons = element(doc, { className: 'playback-buttons', parent: controls });
  const bar = {};
  for (const name of ['pause', 'episodes', 'seasons', 'quality', 'speed', 'volume', 'diagnostics']) {
    bar[name] = element(doc, { className: 'control-button' + (name === 'seasons' ? ' is-hidden' : ''), parent: buttons, attributes: { 'data-action': name } });
  }
  bar.volume.hidden = true;
  const utility = element(doc, { className: 'playback-utility-group', parent: buttons });
  for (const name of ['danmaku', 'send-danmaku', 'fullscreen']) bar[name] = element(doc, { className: 'control-button', parent: utility, attributes: { 'data-action': name } });
  return { doc, shell, bar, progress, like, favorite, comment };
}
function searchPage(cardCount) {
  const doc = fakeDocument();
  const shell = element(doc, { className: 'app-shell' });
  const nav = element(doc, { className: 'side-nav', parent: element(doc, { className: 'sidebar', parent: shell }) });
  const sideSearch = element(doc, { className: 'side-item', parent: nav, attributes: { 'data-page': 'search' } });
  const input = element(doc, { tagName: 'INPUT', id: 'search-input', parent: shell });
  const results = element(doc, { id: 'search-results', parent: shell });
  const cards = [];
  for (let n = 0; n < cardCount; n++) cards.push(element(doc, { className: 'search-result-card', parent: results, hidden: n === 0 && cardCount > 9 }));
  return { doc, sideSearch, input, results, cards };
}
// The scrolling rank page with one radar table, laid out the way the TV measures it:
// the head sticks to the top of the page, the rows follow underneath.
function radarPage() {
  const doc = fakeDocument();
  const page = element(doc, { id: 'rank-page', parent: doc.body });
  page.scrollTop = 1000;
  const table = element(doc, { className: 'radar-table radar-official-table', parent: page });
  const head = element(doc, { className: 'radar-table-head', parent: table, top: 84, height: 42 });
  const rows = element(doc, { className: 'radar-rows', parent: table });
  const items = [103, 161, 219].map(top => element(doc, { className: 'radar-row radar-official-row', parent: rows, top, height: 58 }));
  const hint = element(doc, { id: 'playback-menu-hint', className: 'is-hidden', parent: doc.body });
  return { doc, page, head, items, hint };
}
// The menu rail and 我的 as index.html has them: the app's symbols, the brand, the
// channel rows, the 继续观看 card, the block at the bottom with 我的 and 设置, and the
// account page with its two cards. Logged in or out is a matter of what is hidden.
function railPage({ logged = true } = {}) {
  const doc = fakeDocument();
  const shell = element(doc, { className: 'app-shell' });
  const sidebar = element(doc, { className: 'sidebar', parent: shell });
  const sprite = element(doc, { tagName: 'svg', parent: doc.body, hidden: true });
  element(doc, { tagName: 'symbol', id: 'icon-brand', parent: sprite });
  element(doc, { className: 'brand', parent: sidebar });
  const nav = element(doc, { className: 'side-nav', id: 'side-nav', parent: sidebar });
  function row(page, parent, attributes) {
    const item = element(doc, { className: 'side-item', parent, attributes: Object.assign({ 'data-page': page }, attributes || {}) });
    const use = element(doc, { tagName: 'use', parent: element(doc, { tagName: 'svg', className: 'side-icon', parent: item }), attributes: { href: '#icon-' + page } });
    const label = element(doc, { tagName: 'span', parent: item, attributes: { 'data-i18n': 'nav.' + page } });
    return { item, use, label };
  }
  const rows = {};
  for (const page of ['recommend', 'search', 'rank', 'new', 'history', 'favorites', 'follows', 'support', 'apps']) rows[page] = row(page, nav);
  rows.recommend.item.classList.add('is-active');
  rows.search.item.setAttribute('aria-label', '找剧');
  rows.search.item.setAttribute('data-i18n-aria-label', 'nav.search');
  rows.search.label.textContent = '找剧';
  element(doc, { className: 'side-notification-dot is-hidden', id: 'follow-sidebar-badge', parent: rows.follows.item, attributes: { 'aria-hidden': 'true' } });
  element(doc, { className: 'watching-return-wrap is-hidden', id: 'watching-return-wrap', parent: sidebar, hidden: true });
  const bottom = element(doc, { className: 'sidebar-bottom', parent: sidebar });
  for (const page of ['account', 'settings']) {
    rows[page] = row(page, bottom);
    rows[page].item.classList.add('side-item-secondary');
  }
  const badge = element(doc, { className: 'side-notification-dot is-hidden', id: 'announcement-sidebar-badge', parent: rows.settings.item, attributes: { 'aria-hidden': 'true' } });
  // What the app does with a row's click (app.js activatePage, then the click handler's
  // goFocus(firstContentFocus())): the row becomes the active one, and focus walks into
  // the page it opened, to the page's first element. On 找剧 that is the search box. A
  // disabled element is passed over, as goFocus does.
  const first = {}, openedWhile = [];
  for (const name of Object.keys(rows)) {
    first[name] = element(doc, name === 'search' ? { tagName: 'INPUT', id: 'search-input', parent: shell } : { className: 'page-first', parent: shell });
    rows[name].item.addEventListener('click', function () {
      Object.keys(rows).forEach(other => rows[other].item.classList.toggle('is-active', other === name));
      openedWhile.push(first[name].disabled);
      if (!first[name].disabled) first[name].focus();
    });
  }
  // The account page as index.html has it. Logged in or out is a matter of what is hidden,
  // as the app keeps it: the profile for nobody logged in, the form otherwise.
  const accountPage = element(doc, { id: 'account-page', className: 'page-workspace', parent: shell });
  element(doc, { tagName: 'H1', parent: element(doc, { className: 'account-heading', parent: accountPage }) });
  const layout = element(doc, { className: 'account-layout', parent: accountPage });
  const card = element(doc, { className: 'account-card', parent: layout });
  const form = element(doc, { id: 'account-login-form', className: logged ? 'is-hidden' : '', parent: card });
  const phone = element(doc, { tagName: 'INPUT', id: 'account-phone', className: 'account-input', parent: form, left: 300, top: 300 });
  const sendCode = element(doc, { id: 'account-send-code', className: 'account-action', parent: form, left: 300, top: 400 });
  const login = element(doc, { id: 'account-login', className: 'account-action', parent: form, left: 450, top: 400 });
  const profile = element(doc, { id: 'account-profile', className: logged ? '' : 'is-hidden', parent: card });
  const avatar = element(doc, { tagName: 'DIV', className: 'account-avatar', parent: profile });
  const name = element(doc, { tagName: 'H2', id: 'account-name', parent: profile });
  const phoneMask = element(doc, { tagName: 'P', id: 'account-phone-mask', parent: profile });
  // Where 退出账号 comes to lie in the band on the TV (960 x 540), for the keys that go by position.
  const logout = element(doc, { id: 'account-logout', className: 'account-action', parent: profile, left: 287, top: 150, width: 112, height: 44 });
  const feedback = element(doc, { id: 'account-feedback', className: 'is-hidden', parent: card });
  const message = element(doc, { tagName: 'P', id: 'account-message', className: 'account-message', parent: feedback });
  const syncCard = element(doc, { className: 'account-card account-sync-card', parent: layout });
  const syncTitle = element(doc, { tagName: 'H2', parent: syncCard });
  const syncState = element(doc, { tagName: 'P', id: 'account-sync-state', className: 'account-sync-state', parent: syncCard });
  const syncDetail = element(doc, { tagName: 'P', id: 'account-sync-detail', parent: syncCard });
  const sync = element(doc, { id: 'account-sync', className: 'account-action account-primary', parent: syncCard, left: 524, top: 150, width: 124, height: 52 });
  const importBox = element(doc, { className: 'account-history-import', parent: syncCard });
  const imported = element(doc, { id: 'account-import-history', className: 'account-action', parent: importBox, left: 662, top: 150, width: 178, height: 52 });
  const importDetail = element(doc, { tagName: 'P', id: 'account-import-detail', parent: importBox });
  const footnote = element(doc, { tagName: 'P', className: 'account-footnote', parent: syncCard });
  // Logged in: the profile with 退出账号, and the cloud-sync buttons. Logged out: the form.
  for (const node of [phone, sendCode, login]) node.hidden = logged;
  logout.hidden = !logged;
  sync.disabled = imported.disabled = !logged;
  return { doc, shell, sidebar, nav, sprite, bottom, badge, rows, first, openedWhile, accountPage, card, form, phone, sendCode, login, profile, avatar, name, phoneMask, logout,
    feedback, message, syncCard, syncTitle, syncState, syncDetail, sync, importBox, imported, importDetail, footnote };
}
// Runs fork-tv.js against a fake window and returns what it did.
function loadFork(doc, state, exported = true, globals = {}) {
  const calls = [], listeners = {}, observers = [], timers = [];
  const fork = exported && {
    goFocus: target => { calls.push(['goFocus', target]); target.focus(); },
    revealControls: () => calls.push(['revealControls']),
    hideControls: () => calls.push(['hideControls']),
    state: () => state
  };
  const context = vm.createContext(Object.assign({
    HongguoTV: {
      // The app's key door. appKey is what the test has the app do with the key, inside the door.
      remoteKey: (code, repeat) => { calls.push(['app', code, repeat]); if (globals.appKey) globals.appKey(code, repeat); return 'app'; },
      requestBack: () => { calls.push(['appBack']); return 'app'; },
      fork
    },
    document: doc,
    // What the page schedules for right now runs at once; a real wait is kept to be expired by hand.
    setTimeout: (fn, ms) => { const id = timers.length + 1; calls.push(['timeout', ms]); if (ms <= 20) fn(); else timers.push(fn); return id; },
    clearTimeout: id => { calls.push(['clearTimeout', id]); },
    MutationObserver: class { constructor(callback) { this.callback = callback; observers.push(this); } observe(target, options) { this.target = target; calls.push(['observe', options]); } },
    addEventListener: (type, fn, capture) => { listeners[type] = { fn, capture }; }
  }, globals));
  vm.runInContext(source, context);
  const bridge = (code, repeat) => context.HongguoTV.remoteKey(code, repeat);
  const back = () => context.HongguoTV.requestBack();
  const keydown = keyCode => {
    const event = { keyCode, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    listeners.keydown.fn(event);
    return event;
  };
  return { context, calls, listeners, observers, timers, bridge, back, keydown, did: name => calls.filter(call => call[0] === name), watching: target => observers.find(observer => observer.target === target) };
}
const playing = { mode: 'player', playbackPage: true, modal: false };
const finding = { mode: 'search', playbackPage: false, modal: false };
const fullscreen = { mode: 'player', playbackPage: true, modal: false, cinema: true, controlsHidden: false };
const meIn = { mode: 'account', playbackPage: false, modal: false };

// The fork edits three places in upstream files. These pin the contract between them.
test('index.html loads fork-tv.js after app.js', () => {
  assert.ok(html.indexOf('src="/app.js"') < html.indexOf('src="/fork-tv.js"'));
});
test('app.js exports what fork-tv.js needs and keeps its four-second default', () => {
  assert.match(app, /fork: \{\s*goFocus: goFocus,\s*revealControls: revealControls,\s*hideControls: hideControls,\s*state: function \(\) \{/);
  assert.match(app, /cinema: shell\.classList\.contains\('is-cinema'\),\s*controlsHidden: shell\.classList\.contains\('is-controls-hidden'\),/);
  assert.match(app, /requestBack: handleBack,/);
  const step = app.slice(app.indexOf('  function switchPlayerEpisode('), app.indexOf('  function showNotice('));
  assert.match(step, /typeof window\.HongguoForkEpisodeSwitch === 'function'\) window\.HongguoForkEpisodeSwitch\(target, total\);\s*playFeedItem\(feedIndex, target, 0\);/);
  // Why the fork answers back itself: the app leaves fullscreen before it looks at the controls.
  const back = app.slice(app.indexOf('  function handleBack()'), app.indexOf('  function handleMediaCommand('));
  assert.ok(back.indexOf("shell.classList.contains('is-cinema')") < back.indexOf('is-controls-hidden'));
  const schedule = app.slice(app.indexOf('  function scheduleControlsHide('), app.indexOf('  function revealControls('));
  assert.match(schedule, /hideControls\(\); \}, \(typeof window !== 'undefined' && window\.HongguoForkControlsIdleMs\) \|\| 4000\);/);
});

test('the markup fork-tv.js relies on is still what index.html and app.js produce', () => {
  for (const text of ['class="right-actions"', 'class="playback-buttons"', 'class="playback-utility-group"', 'class="control-button progress-track"',
    'id="search-results"', 'id="search-input"', 'id="search-discovery"', 'class="sidebar"', 'class="side-item', 'data-page="support"', 'data-page="apps"',
    'class="diagnostic-support"', 'class="watching-return-copy"', 'sidebar-display-action', 'class="side-item is-active" data-page="recommend"',
    'id="rank-page"', 'class="radar-table-head"', 'id="playback-menu-hint"', 'class="notice is-hidden" id="action-notice"', 'class="hero-feed-focus" id="hero-feed-focus"']) {
    assert.ok(html.includes(text), text);
  }
  for (const name of ['pause', 'episodes', 'quality', 'speed', 'volume', 'diagnostics', 'danmaku', 'send-danmaku', 'fullscreen']) assert.ok(html.includes('data-action="' + name + '"'), name);
  for (const name of ['like', 'favorite', 'comment']) assert.ok(html.includes('class="round-action" data-action="' + name + '"'), name);
  assert.ok(app.includes('search-result-card'));
  for (const text of ["'radar-row radar-official-row'", "'radar-row radar-growth-row'", 'row.scrollIntoView({ block: \'nearest\' });', "getElementById('action-notice')"]) assert.ok(app.includes(text), text);
});

test('up from 弹幕, 发弹幕 and 全屏 lands on 评论 and keeps the controls up', () => {
  for (const name of ['danmaku', 'send-danmaku', 'fullscreen']) {
    const page = playbackPage(), f = loadFork(page.doc, playing);
    page.bar[name].focus();
    assert.equal(f.bridge(19), true, name);
    assert.equal(page.doc.activeElement, page.comment, name);
    assert.equal(f.did('revealControls').length, 1, name);
    assert.equal(f.did('app').length, 0, name + ' must not reach the app');
  }
});
test('right from the last button and left from the first one close the loop through 评论', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  page.bar.fullscreen.focus();
  assert.equal(f.keydown(39).prevented, true);
  assert.equal(page.doc.activeElement, page.comment);
  page.bar.pause.focus();
  assert.equal(f.keydown(37).prevented, true);
  assert.equal(page.doc.activeElement, page.comment);
});
test('hidden buttons do not count as the ends of the bar', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  page.bar.volume.focus();
  assert.equal(f.keydown(39).prevented, false);
});
test('with the sidebar in sight, left from 播放 stays with the app', () => {
  const page = playbackPage({ cinema: false }), f = loadFork(page.doc, playing);
  page.bar.pause.focus();
  assert.equal(f.keydown(37).prevented, false);
});
test('every other key on the bar is left to the app, with its return value', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const cases = [[page.bar.episodes, 19], [page.bar.speed, 39], [page.bar.pause, 19], [page.bar.fullscreen, 20], [page.bar.danmaku, 21], [page.progress, 38]];
  for (const [button, keyCode] of cases) {
    button.focus();
    assert.equal(f.keydown(keyCode).prevented, false, button.getAttribute('data-action') + ' ' + keyCode);
  }
  page.bar.episodes.focus();
  assert.equal(f.bridge(20, true), 'app');
  assert.deepEqual(f.did('app'), [['app', 20, true]]);
  assert.equal(f.did('revealControls').length, 0);
});
test('open panels and other pages hand every key to the app', () => {
  const modal = playbackPage(), m = loadFork(modal.doc, { mode: 'player', playbackPage: true, modal: true });
  modal.bar.danmaku.focus();
  assert.equal(m.keydown(38).prevented, false);
  assert.equal(m.bridge(19), 'app');
  const other = playbackPage(), o = loadFork(other.doc, finding);
  other.bar.fullscreen.focus();
  assert.equal(o.keydown(39).prevented, false);
});
test('keys pressed on the video or on the action column itself are not touched', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const video = element(page.doc, { className: 'hero-feed-focus', parent: page.shell });
  video.focus();
  assert.equal(f.keydown(39).prevented, false);
  page.like.focus();
  assert.equal(f.keydown(40).prevented, false);
  assert.equal(f.bridge(20), 'app');
});
test('both key doors are watched before the app: the remoteKey bridge and a capturing window listener', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  assert.equal(f.listeners.keydown.capture, true);
  // Focus is watched after the app instead: its own listener paints the element it was
  // given, and what the fork does about a rail row is to be the last word on the cursor.
  assert.equal(f.listeners.focusin.capture, undefined);
  page.bar.fullscreen.focus();
  const event = f.keydown(39);
  assert.equal(event.prevented, true);
  assert.equal(event.stopped, true);
});
test('held keys stay with the app once focus has moved on', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  page.bar.danmaku.focus();
  assert.equal(f.bridge(19, false), true);
  assert.equal(f.bridge(19, true), 'app');
});

test('back in fullscreen folds the controls away first and keeps the app out of it', () => {
  const page = playbackPage(), f = loadFork(page.doc, fullscreen);
  page.bar.pause.focus();
  assert.equal(f.back(), true);
  assert.equal(f.did('hideControls').length, 1);
  assert.equal(f.did('appBack').length, 0, 'the app would leave fullscreen');
  for (const keyCode of [27, 8]) {
    const event = f.keydown(keyCode);
    assert.equal(event.prevented, true, keyCode);
    assert.equal(event.stopped, true, keyCode);
  }
  assert.equal(f.did('appBack').length, 0);
  assert.equal(f.did('hideControls').length, 3);
});
test('back is the app\'s again once the screen is clean, a panel is open or the app is not fullscreen', () => {
  const cases = [
    ['controls already hidden', playbackPage(), Object.assign({}, fullscreen, { controlsHidden: true })],
    ['a panel is open', playbackPage(), Object.assign({}, fullscreen, { modal: true })],
    ['windowed playback', playbackPage(), Object.assign({}, fullscreen, { cinema: false })],
    ['another page', playbackPage(), { mode: 'search', playbackPage: false, modal: false, cinema: true, controlsHidden: false }]
  ];
  for (const [name, page, state] of cases) {
    const f = loadFork(page.doc, state);
    assert.equal(f.back(), 'app', name);
    assert.equal(f.keydown(27).prevented, false, name);
    assert.equal(f.did('hideControls').length, 0, name);
    assert.equal(f.did('appBack').length, 1, name);
  }
  // The one-off introduction to the playback menu is dismissed by the app itself.
  const page = radarPage(), f = loadFork(page.doc, fullscreen);
  page.hint.classList.remove('is-hidden');
  assert.equal(f.back(), 'app');
  assert.equal(f.did('hideControls').length, 0);
});
test('switching episodes shows which one, and the hint goes away on its own', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const toast = page.doc.body.appended[0];
  assert.equal(toast.className, 'fork-episode-toast');
  assert.equal(toast.classList.contains('is-shown'), false);
  f.context.HongguoForkEpisodeSwitch(4, 80);
  assert.equal(toast.textContent, '第4集 · 共80集');
  assert.equal(toast.classList.contains('is-shown'), true);
  assert.deepEqual(f.did('timeout'), [['timeout', 2600]]);
  assert.deepEqual(f.did('clearTimeout'), [['clearTimeout', 0]], 'nothing was pending before');
  f.context.HongguoForkEpisodeSwitch(5, 0);
  assert.equal(page.doc.body.appended.length, 1, 'the same element is used again');
  assert.equal(toast.textContent, '第5集', 'nothing is said about a count that is unknown');
  assert.equal(f.timers.length, 2);
  assert.deepEqual(f.did('clearTimeout').slice(-1), [['clearTimeout', 1]], 'the first hide was called off');
  f.timers[1]();
  assert.equal(toast.classList.contains('is-shown'), false);
});
test('the app\'s own translations name the episode', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  f.context.HongguoI18n = { t: (key, params) => key === 'content.episodeNumber' ? 'Episode ' + params.episode : params.count + ' in all' };
  f.context.HongguoForkEpisodeSwitch(12, 30);
  assert.equal(page.doc.body.appended[0].textContent, 'Episode 12 · 30 in all');
});

// The danmaku button as index.html has it after a start: the app has written the real
// state onto it (aria-pressed) and its translation pass has written 「弹幕关」 over the word.
function danmakuWord(page, on) {
  const label = element(page.doc, { tagName: 'SPAN', className: 'control-label', parent: element(page.doc, { className: 'control-content', parent: page.bar.danmaku }), attributes: { 'data-i18n': 'ui.danmakuClosed' } });
  label.textContent = '弹幕关';
  page.bar.danmaku.setAttribute('aria-pressed', String(on));
  page.bar.danmaku.setAttribute('data-i18n-aria-label', 'ui.danmakuDisabled');
  page.bar.danmaku.setAttribute('aria-label', '弹幕已关闭');
  return label;
}
test('the danmaku button is still marked as index.html has it, the app still writes 弹幕关 over marked words, and it still keeps the truth on the button', () => {
  assert.match(html, /data-action="danmaku"[^>]*data-i18n-aria-label="ui.danmakuDisabled"[^>]*aria-pressed="false"/);
  assert.ok(html.includes('<span class="control-label" data-i18n="ui.danmakuClosed">弹幕关</span>'));
  // Every marked word is written again at start and on a change of language.
  assert.match(i18n, /var nodes = scope\.querySelectorAll\('\[data-i18n\]'\);\s*for \(var i = 0; i < nodes\.length; i \+= 1\) setText\(nodes\[i\], nodes\[i\]\.getAttribute\('data-i18n'\)\);/);
  assert.match(i18n, /addEventListener\('DOMContentLoaded', function \(\) \{ root\.document\.documentElement\.lang = current; apply\(root\.document\); \}\);/);
  assert.match(i18n, /current = next;\s*notify\(\);/);
  // The word is written from the state, aria-pressed with it, and neither mark is ever taken off.
  const button = app.slice(app.indexOf('  function updateDanmakuButton('), app.indexOf('  function tickDanmaku('));
  assert.match(button, /button\.setAttribute\('aria-pressed', String\(danmakuEnabled\)\);/);
  assert.match(button, /button\.querySelector\('\.control-label'\)\.textContent = label;/);
  assert.ok(!/removeAttribute\('data-i18n/.test(button), 'if the app took the mark off itself, the word here would be a second guess');
});
test('the danmaku button says 弹幕开 while danmaku are on, though the app wrote 弹幕关 over the word', () => {
  const on = playbackPage(), word = danmakuWord(on, true), f = loadFork(on.doc, playing);
  assert.equal(word.textContent, '弹幕开');
  assert.equal(word.getAttribute('data-i18n'), null, 'or the next translation pass would write 弹幕关 over it again');
  assert.equal(on.bar.danmaku.getAttribute('aria-label'), '弹幕已开启');
  assert.equal(on.bar.danmaku.getAttribute('data-i18n-aria-label'), null);
  const off = playbackPage(), offWord = danmakuWord(off, false);
  offWord.textContent = '弹幕开';
  const g = loadFork(off.doc, playing);
  assert.equal(offWord.textContent, '弹幕关');
  assert.equal(off.bar.danmaku.getAttribute('aria-label'), '弹幕已关闭');
  // The pass at start finds nothing on the button to translate.
  for (const node of [on.bar.danmaku, word, off.bar.danmaku, offWord]) assert.equal(node.getAttribute('data-i18n'), null);
  assert.equal(f.watching(on.bar.danmaku).target, on.bar.danmaku);
  assert.equal(g.watching(off.bar.danmaku).target, off.bar.danmaku);
});
test('the word follows the button each time the app switches danmaku', () => {
  const page = playbackPage(), word = danmakuWord(page, true), f = loadFork(page.doc, playing);
  const watch = f.watching(page.bar.danmaku);
  // Array.from: the options are made inside the script's own realm, where the strict deepEqual of Node's differs.
  assert.deepEqual(f.did('observe').map(call => Array.from(call[1].attributeFilter || [])), [['aria-pressed']], 'and only that: the word written here changes the button too');
  page.bar.danmaku.setAttribute('aria-pressed', 'false');
  watch.callback();
  assert.equal(word.textContent, '弹幕关');
  assert.equal(page.bar.danmaku.getAttribute('aria-label'), '弹幕已关闭');
  page.bar.danmaku.setAttribute('aria-pressed', 'true');
  watch.callback();
  assert.equal(word.textContent, '弹幕开');
});
test('the word is the app\'s own in other languages, and follows a change of language', () => {
  let locale = 'zh-TW';
  const say = (key, params, fallback) => key === 'ui.danmakuOpen' ? (locale === 'zh-TW' ? '彈幕開' : '弹幕开')
    : key === 'ui.danmakuClosed' ? (locale === 'zh-TW' ? '彈幕關' : '弹幕关') : fallback;
  const page = playbackPage(), changes = [], word = danmakuWord(page, true);
  const f = loadFork(page.doc, playing, true, { HongguoI18n: { locale: () => locale, t: say, onChange: callback => changes.push(callback) } });
  assert.equal(word.textContent, '彈幕開');
  page.bar.danmaku.setAttribute('aria-pressed', 'false');
  f.watching(page.bar.danmaku).callback();
  assert.equal(word.textContent, '彈幕關');
  locale = 'zh-CN';
  changes.forEach(callback => callback());
  assert.equal(word.textContent, '弹幕关');
  // Without the app's translations the word is the Chinese one.
  const plain = playbackPage(), plainWord = danmakuWord(plain, true);
  loadFork(plain.doc, playing);
  assert.equal(plainWord.textContent, '弹幕开');
});

test('entering 找剧 from the sidebar moves focus from the search box to the first poster', () => {
  const page = searchPage(12), f = loadFork(page.doc, finding);
  page.input.focus();
  f.listeners.focusin.fn({ target: page.input, relatedTarget: page.sideSearch });
  assert.equal(f.did('goFocus').length, 1);
  assert.equal(page.doc.activeElement, page.cards[1], 'the first poster that is visible');
});
test('walking up to the search box on purpose keeps it', () => {
  const page = searchPage(3), f = loadFork(page.doc, finding);
  const card = page.cards[0];
  page.input.focus();
  f.listeners.focusin.fn({ target: page.input, relatedTarget: card });
  assert.equal(f.did('goFocus').length, 0);
  assert.equal(page.doc.activeElement, page.input);
});
test('while the list is still loading, focus follows the first poster as soon as it appears', () => {
  const page = searchPage(0), f = loadFork(page.doc, finding);
  page.input.focus();
  f.listeners.focusin.fn({ target: page.input, relatedTarget: page.sideSearch });
  assert.equal(f.did('goFocus').length, 0);
  assert.equal(f.observers.length, 1);
  const card = element(page.doc, { className: 'search-result-card', parent: page.results });
  f.observers[0].callback();
  assert.equal(page.doc.activeElement, card);
});
test('a key pressed meanwhile cancels the move', () => {
  const page = searchPage(0), f = loadFork(page.doc, finding);
  page.input.focus();
  f.listeners.focusin.fn({ target: page.input, relatedTarget: page.sideSearch });
  f.bridge(20);
  element(page.doc, { className: 'search-result-card', parent: page.results });
  f.observers[0].callback();
  assert.equal(f.did('goFocus').length, 0);
});
test('a page left before the list arrives is not pulled back', () => {
  const page = searchPage(0), state = Object.assign({}, finding), f = loadFork(page.doc, state);
  page.input.focus();
  f.listeners.focusin.fn({ target: page.input, relatedTarget: page.sideSearch });
  state.mode = 'history';
  element(page.doc, { className: 'search-result-card', parent: page.results });
  f.observers[0].callback();
  assert.equal(f.did('goFocus').length, 0);
});

// 侧边栏, laid out the way Tencent Video TV lays it out.
test('the rail reads 我的, 搜索, 历史, a rule, then the channels; 设置 has no row and nothing is left below 继续观看', () => {
  const page = railPage(), f = loadFork(page.doc, playing);
  const name = node => node.getAttribute('data-page') || node.className.split(' ')[0];
  assert.deepEqual(page.nav.children.map(name), ['account', 'search', 'history', 'fork-rail-divider', 'side-notification-dot', 'recommend', 'rank', 'new', 'favorites', 'follows', 'support', 'apps', 'settings']);
  assert.equal(page.rows.settings.item.nextElementSibling, null, '设置 stays in the page, out of sight, for the app\'s own code to open');
  assert.equal(page.bottom.parentNode, null, 'the block that held 我的 and 设置 is taken out once it has nothing in it');
  assert.ok(page.rows.account.item.classList.contains('fork-rail-me'));
  assert.ok(!page.rows.account.item.classList.contains('side-item-secondary'));
  assert.deepEqual(page.rows.search.item.className.split(' ').filter(name => name.indexOf('fork-') === 0), ['fork-rail-iconed']);
  assert.deepEqual(page.rows.history.item.className.split(' ').filter(name => name.indexOf('fork-') === 0), ['fork-rail-iconed']);
  // Nothing may follow 我的's label inside its row: app.js writes the word into "the last span".
  assert.deepEqual(page.rows.account.item.children.map(node => node.tagName), ['SVG', 'SPAN']);
});
test('我的 has the app\'s icon for an avatar', () => {
  const page = railPage(), f = loadFork(page.doc, playing);
  assert.equal(page.rows.account.use.getAttribute('href'), '#icon-fork-avatar');
  const avatar = page.doc.getElementById('icon-fork-avatar');
  assert.equal(avatar.parentNode, page.sprite, 'drawn beside the app\'s own symbols');
  assert.deepEqual(avatar.children.map(node => node.tagName), ['CIRCLE', 'CIRCLE', 'PATH', 'PATH']);
  // Nothing else in the rail changes its icon.
  for (const page_ of ['rank', 'history']) assert.equal(page.rows[page_].use.getAttribute('href'), '#icon-' + page_);
});
test('找剧 is called 搜索 in the rail, in the app\'s own language', () => {
  const page = railPage(), changes = [];
  const f = loadFork(page.doc, playing, true, { HongguoI18n: { locale: () => 'zh-TW', onChange: callback => changes.push(callback) } });
  assert.equal(page.rows.search.label.textContent, '搜尋');
  assert.equal(page.rows.search.label.getAttribute('data-i18n'), null, 'or the app would translate it back');
  assert.equal(page.rows.search.item.getAttribute('aria-label'), '搜尋');
  assert.equal(page.rows.search.item.getAttribute('data-i18n-aria-label'), null);
  f.context.HongguoI18n.locale = () => 'ja-JP';
  changes.forEach(callback => callback());
  assert.equal(page.rows.search.label.textContent, '検索');
  assert.equal(page.rows.search.item.getAttribute('aria-label'), '検索');
  // Without the app's translations (no other language to follow) the word is the Chinese one.
  const plain = railPage(), p = loadFork(plain.doc, playing);
  assert.equal(plain.rows.search.label.textContent, '搜索');
});
test('我的 stands in as the rail\'s active row while 设置 is open; clearing the mark is the app\'s', () => {
  const page = railPage(), f = loadFork(page.doc, { mode: 'settings', playbackPage: false, modal: false });
  const watch = f.watching(page.rows.settings.item), me = page.rows.account.item;
  page.rows.settings.item.classList.add('is-active');
  watch.callback();
  assert.ok(me.classList.contains('is-active'));
  // Back to 我的: the app marks 我的 and unmarks 设置 in one pass, and the pass is reported afterwards.
  page.rows.settings.item.classList.remove('is-active');
  me.classList.add('is-active');
  watch.callback();
  assert.ok(me.classList.contains('is-active'), 'must not be wiped out by the report of 设置 closing');
  // On to any other page: the app has cleared 我的 itself, and nothing here puts the mark back.
  me.classList.remove('is-active');
  watch.callback();
  assert.ok(!me.classList.contains('is-active'));
});
test('whatever flags 设置\'s row, an unread notice, flags 我的', () => {
  const page = railPage();
  page.badge.classList.remove('is-hidden');
  const f = loadFork(page.doc, playing);
  const dot = page.nav.children.find(node => node.classList.contains('fork-rail-notice'));
  assert.ok(!dot.classList.contains('is-hidden'), 'the flag\'s state as the page starts');
  page.badge.classList.add('is-hidden');
  f.watching(page.badge).callback();
  assert.ok(dot.classList.contains('is-hidden'));
  page.badge.classList.remove('is-hidden');
  f.watching(page.badge).callback();
  assert.ok(!dot.classList.contains('is-hidden'));
});

// The cursor selects in the rail, as it does in Tencent Video TV, when up or down from
// the remote moves it. The keys are pressed the way the Android shell delivers them,
// through the bridge, and the fake app does inside that door what its handleKey does in
// the rail (moveWithinZone, then goFocus, whose focus event is raised at once): the
// cursor goes to the next row. last, when given, is what follows the rows: 继续观看.
const browsing = { mode: 'recommend', playbackPage: false, modal: false };
// The cursor arrives on a row: the focus event the app's goFocus raises.
const land = (f, row, from) => f.listeners.focusin.fn({ target: row, relatedTarget: from || null });
function railRemote(page, state = browsing, last) {
  const h = { f: null };
  h.f = loadFork(page.doc, state, true, {
    appKey: code => {
      const rows = ['account', 'search', 'history', 'recommend', 'rank', 'new', 'favorites', 'follows'].map(name => page.rows[name].item).concat(last || []);
      const at = rows.indexOf(page.doc.activeElement);
      const row = at < 0 || (code !== 19 && code !== 20) ? null : rows[at + (code === 19 ? -1 : 1)];
      if (!row) return;
      row.focus();
      land(h.f, row, rows[at]);
    }
  });
  // Up and down as the remote sends them, once each.
  h.up = () => h.f.bridge(19, false);
  h.down = () => h.f.bridge(20, false);
  return h;
}
// goFocus was called with these elements, in this order. They are elements, which cannot
// go through JSON, so the runner's deepEqual cannot be used on them.
function focusedOn(f, targets) {
  const calls = f.did('goFocus');
  assert.equal(calls.length, targets.length, 'goFocus was called ' + targets.length + ' time(s)');
  targets.forEach((target, i) => assert.equal(calls[i][1], target, 'goFocus call ' + (i + 1)));
}
test('the row up or down moves the cursor to opens its page at once, and the cursor stays on the row', () => {
  const page = railPage(), r = railRemote(page), f = r.f;
  const rank = page.rows.rank.item, fresh = page.rows.new.item, shown = page.rows.recommend.item;
  shown.focus();
  r.down();
  assert.equal(page.doc.clicks.length, 1, 'the row is clicked, which is how the app opens a page');
  assert.equal(page.doc.clicks[0], rank);
  assert.ok(rank.classList.contains('is-active'));
  assert.ok(!shown.classList.contains('is-active'));
  // The app has walked focus into the page (the fake app left it on the page's first
  // element); it is put back on the row, so up and down go on from there.
  assert.equal(page.doc.activeElement, rank);
  focusedOn(f, [rank]);
  r.down();
  assert.equal(page.doc.clicks.length, 2);
  assert.equal(page.doc.clicks[1], fresh);
  assert.ok(fresh.classList.contains('is-active'));
  assert.ok(!rank.classList.contains('is-active'));
  assert.equal(page.doc.activeElement, fresh);
  r.up();
  assert.equal(page.doc.clicks[2], rank, 'up goes back the other way');
  assert.equal(page.doc.activeElement, rank);
  focusedOn(f, [rank, fresh, rank]);
  // The row whose page is already showing has nothing to open: coming back to it out
  // of the page, or resting on it, clicks nothing.
  land(f, rank, page.first.rank);
  assert.equal(page.doc.clicks.length, 3);
  assert.equal(f.did('goFocus').length, 3);
  assert.equal(page.doc.activeElement, rank);
  // Nothing was answered here: every key went on to the app, with the app's own return value.
  assert.deepEqual(f.did('app'), [['app', 20, false], ['app', 20, false], ['app', 19, false]]);
});
test('继续观看 is the button that plays the last show, not a page: the cursor may rest on it', () => {
  const page = railPage(), play = element(page.doc, { className: 'watching-return', parent: page.doc.getElementById('watching-return-wrap') });
  const r = railRemote(page, browsing, [play]), f = r.f;
  // 追更 is the page that is showing, so its row is where the cursor comes from.
  page.rows.recommend.item.classList.remove('is-active');
  page.rows.follows.item.classList.add('is-active');
  page.rows.follows.item.focus();
  r.down();
  assert.equal(page.doc.activeElement, play);
  assert.equal(page.doc.clicks.length, 0, 'nothing is opened, and nothing starts playing');
  assert.equal(f.did('goFocus').length, 0, 'and the cursor is not taken off it either');
  // Up from it is back among the rows, on the one whose page is already showing.
  r.up();
  assert.equal(page.doc.activeElement, page.rows.follows.item);
  assert.equal(page.doc.clicks.length, 0);
});
test('behind a panel nothing is opened and nothing is moved; a row without a page, or one the app has taken focus off, is left alone', () => {
  const page = railPage(), state = Object.assign({}, browsing), r = railRemote(page, state), f = r.f;
  const rank = page.rows.rank.item;
  state.modal = true;
  page.rows.recommend.item.focus();
  r.down();
  assert.equal(page.doc.clicks.length, 0, 'behind a panel the app takes focus back into the panel');
  assert.equal(f.did('goFocus').length, 0);
  assert.equal(page.doc.activeElement, rank, 'what the panel does with focus is the app\'s');
  // The same for focus that no key asked for.
  rank.focus();
  land(f, rank);
  assert.equal(page.doc.clicks.length, 0);
  assert.equal(f.did('goFocus').length, 0);
  state.modal = false;
  const shapeOnly = element(page.doc, { className: 'side-item', parent: page.nav });
  shapeOnly.focus();
  land(f, shapeOnly);
  assert.equal(page.doc.clicks.length, 0, 'a row without a page');
  assert.equal(f.did('goFocus').length, 0);
  assert.equal(page.doc.activeElement, shapeOnly);
  // The app's own focus listener runs first: having taken focus elsewhere, the row is not its business any more.
  rank.focus();
  page.first.rank.focus();
  land(f, rank);
  assert.equal(page.doc.clicks.length, 0);
  assert.equal(f.did('goFocus').length, 0);
  assert.equal(page.doc.activeElement, page.first.rank);
  // An event that is not about an element with classes.
  f.listeners.focusin.fn({ target: page.doc, relatedTarget: null });
  f.listeners.focusin.fn({ target: null, relatedTarget: null });
});
test('opening 找剧 from the rail keeps the TV keyboard down', () => {
  const page = railPage(), r = railRemote(page), f = r.f;
  const search = page.rows.search.item, box = page.first.search;
  page.rows.history.item.focus();
  r.up();
  assert.equal(page.doc.clicks[0], search);
  assert.deepEqual(page.openedWhile, [true], 'the app finds the search box closed to focus while the page opens, and passes it over');
  assert.equal(box.disabled, false, 'and it is open again afterwards');
  assert.equal(page.doc.activeElement, search, 'the cursor is on the row, not in the box');
  assert.equal(f.did('timeout').length, 0, 'so nothing is waiting to walk on into the posters');
  // Walked up to on purpose from the row (right, or OK), the box is reached as before.
  box.focus();
  f.listeners.focusin.fn({ target: box, relatedTarget: search });
  assert.equal(f.did('timeout').length, 1, 'and the move to the first poster is what the app schedules next');
  // Every other row opens with nothing held.
  page.rows.rank.item.focus();
  r.down();
  assert.deepEqual(page.openedWhile.slice(1), [false]);
});
test('a click the app fails on still leaves the cursor on the row, and the rail goes on selecting', () => {
  const page = railPage(), r = railRemote(page), f = r.f;
  const rank = page.rows.rank.item;
  rank.addEventListener('click', () => { throw new Error('the app failed'); });
  page.rows.recommend.item.focus();
  let failure = null;
  try { r.down(); } catch (error) { failure = error; }
  assert.equal(failure && failure.message, 'the app failed');
  assert.equal(f.did('goFocus').length, 1, 'focus is still put back on the row');
  assert.equal(page.doc.activeElement, rank);
  r.down();
  assert.equal(page.doc.clicks.length, 2, 'the next row is opened as usual');
  assert.equal(page.doc.activeElement, page.rows.new.item);
});
test('focus that no key put on a row opens nothing: the cursor goes to the row of the page that is showing', () => {
  // What happens at start, and on coming back from another app: the Android shell grants
  // its WebView focus, the WebView focuses its first focusable element, 我的's row, while
  // 新剧 is the page that is showing (the app leaves the cursor on 新剧's row itself).
  const page = railPage(), f = loadFork(page.doc, browsing);
  const me = page.rows.account.item, fresh = page.rows.new.item, rank = page.rows.rank.item;
  page.rows.recommend.item.classList.remove('is-active');
  fresh.classList.add('is-active');
  page.first.new.focus();
  me.focus();
  land(f, me, page.first.new);
  assert.equal(page.doc.clicks.length, 0, 'no page is opened: the start page is the one the settings name');
  focusedOn(f, [fresh]);
  assert.equal(page.doc.activeElement, fresh);
  assert.ok(fresh.classList.contains('is-active'));
  assert.ok(!me.classList.contains('is-active'));
  assert.equal(f.did('app').length, 0, 'no key is involved, so the app is told nothing');
  // From nowhere at all, as focus does when the window has only just taken it.
  me.focus();
  land(f, me);
  assert.equal(page.doc.clicks.length, 0);
  focusedOn(f, [fresh, fresh]);
  assert.equal(page.doc.activeElement, fresh);
  // With 设置 open, 我的 stands in as the active row.
  me.classList.add('is-active');
  page.rows.settings.item.classList.add('is-active');
  fresh.classList.remove('is-active');
  page.first.settings.focus();
  rank.focus();
  land(f, rank, page.first.settings);
  assert.equal(page.doc.clicks.length, 0);
  assert.equal(page.doc.activeElement, me);
  // With no row marked active there is nowhere to send the cursor, and nothing is done.
  me.classList.remove('is-active');
  page.rows.settings.item.classList.remove('is-active');
  rank.focus();
  const moved = f.did('goFocus').length;
  land(f, rank);
  assert.equal(page.doc.clicks.length, 0);
  assert.equal(f.did('goFocus').length, moved);
  assert.equal(page.doc.activeElement, rank);
});
test('a keyboard\'s up and down select in the rail too, and only while that key is being answered', () => {
  const page = railPage(), f = loadFork(page.doc, browsing);
  const rank = page.rows.rank.item, fresh = page.rows.new.item;
  page.rows.recommend.item.focus();
  f.keydown(40);
  // What the app's own listener does with the key, in the same event.
  rank.focus();
  land(f, rank, page.rows.recommend.item);
  assert.equal(page.doc.clicks[0], rank);
  assert.equal(page.doc.activeElement, rank);
  focusedOn(f, [rank]);
  // The mark is kept for a moment and then dropped: focus that arrives later is not the key's doing.
  assert.equal(f.timers.length, 1, 'one wait, kept to be expired by hand');
  f.timers[0]();
  fresh.focus();
  land(f, fresh, rank);
  assert.equal(page.doc.clicks.length, 1, 'no page is opened');
  focusedOn(f, [rank, rank]);
  assert.equal(page.doc.activeElement, rank);
  // No other key ever marks the cursor as moved.
  fresh.focus();
  f.keydown(39);
  land(f, fresh, rank);
  assert.equal(page.doc.clicks.length, 1);
  assert.equal(page.doc.activeElement, rank);
});

// 我的 while nobody is logged in: 设置 is a button in the page's top corner.
test('logged out, 我的 gets a 设置 button that opens the settings page', () => {
  const page = railPage({ logged: false }), f = loadFork(page.doc, meIn);
  const button = page.doc.getElementById('fork-account-settings');
  assert.equal(button.className, 'fork-account-settings', 'none of the app\'s classes: entering 我的, the app focuses the page\'s first .account-action, and while an account request runs it disables them all');
  assert.equal(button.textContent, '设置 ›');
  assert.equal(button.type, 'button');
  assert.equal(page.accountPage.children[0], button, 'first in the page, where the stylesheet floats it into the top right corner');
  assert.equal(button.disabled, false);
  // The page is upstream's: the band and the row are there, but nothing shows them and nothing has been moved.
  assert.equal(page.accountPage.classList.contains('fork-me'), false);
  assert.ok(page.doc.querySelector('.fork-me-band'), 'the band is built, but nothing shows it');
  assert.equal(page.profile.parentNode, page.card);
  assert.equal(page.sync.parentNode, page.syncCard);
  button.click();
  // Compared one by one: the runner on a machine without Node compares through JSON.
  assert.equal(page.doc.clicks.length, 2);
  assert.equal(page.doc.clicks[0], button);
  assert.equal(page.doc.clicks[1], page.rows.settings.item, 'the app\'s own hidden row is what gets clicked');
});
test('设置 on 我的 takes the app\'s own word for it', () => {
  const page = railPage({ logged: false });
  const f = loadFork(page.doc, meIn, true, { HongguoI18n: { t: (key, params, fallback) => key === 'nav.settings' ? '設定' : fallback } });
  assert.equal(page.doc.getElementById('fork-account-settings').textContent, '設定 ›');
});

// 我的 with somebody logged in, when the band cannot be built (a row of the rail that an
// entry opens is missing): upstream's page with the corner button, as before.
function cornerPage() {
  const page = railPage();
  page.rows.follows.item.parentNode.removeChild(page.rows.follows.item);
  return page;
}
test('where the band cannot be built, 我的 logged in is upstream\'s page: right from 立即同步 and 合并登录前记录 and up from 立即同步 reach the corner button', () => {
  const page = cornerPage(), f = loadFork(page.doc, meIn);
  const button = page.doc.getElementById('fork-account-settings');
  assert.equal(page.doc.querySelector('.fork-me-band'), null, 'nothing is built');
  assert.equal(page.accountPage.classList.contains('fork-me'), false);
  assert.equal(page.profile.parentNode, page.card, 'and nothing is moved');
  assert.equal(page.logout.parentNode, page.profile);
  for (const [from, keyCode] of [[page.sync, 22], [page.imported, 22], [page.sync, 19]]) {
    from.focus();
    assert.equal(f.bridge(keyCode), true);
    assert.equal(page.doc.activeElement, button);
  }
  page.imported.focus();
  assert.equal(f.bridge(19), 'app', 'up from 合并登录前记录 keeps going to 立即同步, as the app has it');
  page.sync.focus();
  assert.equal(f.keydown(40).prevented, false, 'down stays with the app');
  page.logout.focus();
  assert.equal(f.keydown(39).prevented, false, 'right from 退出账号 is the app\'s: it goes to 立即同步 and remembers the way back');
  assert.equal(f.did('app').length, 1);
  assert.equal(f.did('goFocus').length, 3);
});
test('every key on the corner 设置 leads somewhere: back the way it was reached, or out to 我的 in the rail', () => {
  const page = cornerPage(), f = loadFork(page.doc, meIn);
  const button = page.doc.getElementById('fork-account-settings'), rail = page.rows.account.item;
  button.focus();
  f.bridge(20);
  assert.equal(page.doc.activeElement, page.imported, 'down, with nowhere remembered: the last button of the cloud-sync card');
  page.sync.focus(); f.bridge(19);
  f.bridge(20);
  assert.equal(page.doc.activeElement, page.sync, 'reached from below: down goes back');
  page.imported.focus(); f.bridge(22);
  f.bridge(21);
  assert.equal(page.doc.activeElement, page.imported, 'reached from the left: left goes back');
  page.sync.focus(); f.bridge(19);
  f.bridge(21);
  assert.equal(page.doc.activeElement, rail, 'reached from below: left goes out to the rail');
  page.imported.focus(); f.bridge(22); f.bridge(19);
  assert.equal(page.doc.activeElement, rail, 'up goes out to the rail');
  page.sync.focus(); f.bridge(22); f.bridge(22);
  assert.equal(page.doc.activeElement, button, 'right stays put, and is still answered');
  assert.equal(f.did('app').length, 0, 'nothing on the button reaches the app');
});

// 我的 with somebody logged in: the band and the row.
// The app's goFocus: the focus, then the event it raises (the fake page raises none by itself).
const arrive = (f, node, from) => { node.focus(); land(f, node, from); };
// The entries as they lie on the TV: each a quarter of the page\'s width with 16px between, from x=157.
function placed(page) {
  const tiles = page.doc.querySelectorAll('.fork-me-tile');
  tiles.forEach((tile, index) => Object.assign(tile.rect, { left: 157 + index * 191.75, top: 310, width: 175.75, height: 86 }));
  return tiles;
}
// What the app does to the page when the account changes (renderAccount and
// renderAccountMessages); of it, the profile\'s class is what the fork watches.
function logIn(page) {
  [page.phone, page.sendCode, page.login].forEach(node => { node.hidden = true; });
  page.form.classList.add('is-hidden');
  page.profile.classList.remove('is-hidden');
  page.logout.hidden = false;
  page.sync.disabled = page.imported.disabled = false;
  page.profile.appendChild(page.feedback);
}
function logOut(page) {
  [page.phone, page.sendCode, page.login].forEach(node => { node.hidden = false; });
  page.form.classList.remove('is-hidden');
  page.profile.classList.add('is-hidden');
  page.logout.hidden = true;
  page.sync.disabled = page.imported.disabled = true;
  page.form.appendChild(page.feedback);
}
const named = node => node.id || node.className.split(' ')[0] || node.tagName.toLowerCase();
test('logged in, 我的 is a band with the account and 云同步 and a row of four entries, filled with the app\'s own elements', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  assert.ok(page.accountPage.classList.contains('fork-me'));
  // The corner button stays first, where the stylesheet floats it into its corner; the band and the row follow,
  // and the heading and the two cards stay where they were, out of sight.
  assert.deepEqual(page.accountPage.children.map(named), ['fork-account-settings', 'fork-me-band', 'fork-me-row', 'account-heading', 'account-layout']);
  const band = page.doc.querySelector('.fork-me-band'), row = page.doc.querySelector('.fork-me-row');
  assert.deepEqual(band.children.map(named), ['fork-me-user', 'fork-me-rule', 'fork-me-sync']);
  const user = band.children[0], sync = band.children[2], who = user.children[0].children[1];
  assert.deepEqual(user.children.map(named), ['account-profile']);
  assert.deepEqual(user.children[0].children.map(named), ['account-avatar', 'fork-me-who']);
  assert.deepEqual(who.children.map(named), ['account-name', 'account-phone-mask', 'account-logout']);
  assert.deepEqual(sync.children.map(named), ['fork-me-sync-head', 'account-sync-detail', 'fork-me-actions', 'account-import-detail']);
  assert.deepEqual(sync.children[0].children.map(named), ['svg', 'h2', 'account-sync-state']);
  assert.equal(sync.children[0].children[0].getAttribute('class'), 'fork-me-sync-icon', 'first in the head: the cloud');
  assert.deepEqual(sync.children[2].children.map(named), ['account-sync', 'account-import-history']);
  // What was not taken stays in the cards: the sync card its empty box for the merge button and its footnote.
  assert.deepEqual(page.card.children.map(named), ['account-login-form', 'account-feedback']);
  assert.deepEqual(page.syncCard.children.map(named), ['account-history-import', 'account-footnote']);
  assert.equal(page.importBox.children.length, 0);
  // The entries: 设置, then the three pages that hold what somebody has watched.
  assert.deepEqual(row.children.map(tile => tile.getAttribute('data-page')), ['settings', 'history', 'favorites', 'follows']);
  row.children.forEach(tile => {
    assert.equal(tile.tagName, 'BUTTON');
    assert.equal(tile.type, 'button');
    assert.equal(tile.className, 'fork-me-tile', 'none of the app\'s classes, for the corner button\'s reasons');
    assert.equal(tile.children[0].tagName, 'SVG', 'an icon, then the name');
    assert.equal(tile.children[1].className, 'fork-me-tile-label');
    assert.equal(tile.disabled, false);
    assert.ok(tile.getAttribute('data-focus'));
  });
  // The three are the app's own symbols; the first is the gear drawn in fork-tv.js.
  assert.deepEqual(row.children.slice(1).map(tile => tile.children[0].children[0].getAttribute('href')), ['#icon-history', '#icon-favorite', '#icon-bell']);
  assert.equal(row.children[0].children[0].children[0].tagName, 'G');
});
test('the 设置 entry wears a gear of its own: six teeth on a ring, every line as thick as those of the icons beside it', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const drawing = page.doc.querySelectorAll('.fork-me-tile')[0].children[0].children[0];
  assert.equal(drawing.getAttribute('stroke'), 'currentColor', 'it takes the colour of what holds it, as the app\'s icons do');
  const gear = Number(drawing.getAttribute('stroke-width'));
  const path = drawing.children[0].getAttribute('d');
  assert.ok(path.startsWith('M'), path.slice(0, 20));
  assert.ok(path.endsWith('Z'));
  assert.equal(path.match(/ A9\.00 9\.00 /g).length, 6, 'six tooth tips on a circle of 9');
  assert.equal(path.match(/ A6\.00 6\.00 /g).length, 6, 'six valleys on the ring of 6');
  // Six teeth, each drawn with eight commands (up a flank, round a corner, across the tip, round, down), and every
  // point of it within 10 of the middle of a box of 24: the same room as the app's icons take.
  let commands = 0;
  path.slice(0, -1).replace(/([MQLA])([^MQLA]+)/g, (match, letter, body) => {
    const n = body.trim().split(/\s+/).map(Number), x = n[n.length - 2], y = n[n.length - 1];
    assert.ok(Math.hypot(x - 12, y - 12) <= 10, match);
    commands++;
    return match;
  });
  assert.equal(commands, 49, 'commands in the path: the start, then eight for each of six teeth');
  assert.equal(drawing.children[1].tagName, 'CIRCLE');
  assert.equal(Number(drawing.children[1].getAttribute('r')), 2.5, 'the hole in the middle');
  // As thick as its neighbours: the app draws history and favorite with 1.8 and the bell with 1.7.
  for (const id of ['icon-history', 'icon-favorite', 'icon-bell']) {
    const at = html.indexOf('id="' + id + '"');
    assert.ok(at > 0, id);
    assert.match(html.slice(at, html.indexOf('</symbol>', at)), /stroke-width="1\.[78]"/, id);
  }
  assert.ok(gear >= 1.7 && gear <= 2, 'the gear\'s line: ' + gear);
});
test('the entries open the app\'s own rows, the way the corner button does', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const wanted = [page.rows.settings.item, page.rows.history.item, page.rows.favorites.item, page.rows.follows.item];
  placed(page).forEach((tile, index) => {
    tile.click();
    assert.equal(page.doc.clicks[2 * index], tile);
    assert.equal(page.doc.clicks[2 * index + 1], wanted[index], 'the app\'s row is what gets clicked');
    assert.equal(page.doc.activeElement, page.first[wanted[index].getAttribute('data-page')], 'so the page opens the app\'s way, focus and all');
  });
  assert.equal(f.did('goFocus').length, 0);
});
test('the entries are named as the mockup has it in the app\'s Chinese, and with the app\'s own words elsewhere', () => {
  const words = { 'nav.history': '履歴', 'nav.favorites': 'お気に入り', 'nav.follow': 'フォロー' };
  // 设置 keeps the app's own word (设置 in simplified Chinese, 設定 in the others).
  const say = locale => (key, params, fallback) => key === 'nav.settings' ? (locale === 'zh-CN' ? '设置' : '設定') : words[key] || fallback;
  const names = page => page.doc.querySelectorAll('.fork-me-tile-label').map(label => label.textContent);
  for (const [locale, expected] of [['zh-CN', ['设置', '观看历史', '我的收藏', '我的追更']], ['zh-TW', ['設定', '觀看歷史', '我的收藏', '我的追更']],
    ['ja-JP', ['設定', '履歴', 'お気に入り', 'フォロー']]]) {
    const page = railPage();
    loadFork(page.doc, meIn, true, { HongguoI18n: { locale: () => locale, t: say(locale) } });
    assert.deepEqual(names(page), expected, locale);
  }
  // With no words from the app at all, the fork's own.
  const bare = railPage();
  loadFork(bare.doc, meIn);
  assert.deepEqual(names(bare), ['设置', '历史', '收藏', '追更'], 'no language module');
  // The words follow a change of language, as the rail's do.
  let locale = 'ja-JP', changed = null;
  const page = railPage();
  loadFork(page.doc, meIn, true, { HongguoI18n: { locale: () => locale, t: (key, params, fallback) => say(locale)(key, params, fallback), onChange: listener => { changed = listener; } } });
  assert.deepEqual(names(page), ['設定', '履歴', 'お気に入り', 'フォロー']);
  locale = 'zh-CN';
  changed();
  assert.deepEqual(names(page), ['设置', '观看历史', '我的收藏', '我的追更']);
});
test('logged in, the row: right and left go along it, left from 设置 goes out to 我的 in the rail, up goes to the band and down stays put', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings, history, favorites, follows] = placed(page), rail = page.rows.account.item;
  settings.focus();
  for (const tile of [history, favorites, follows]) { assert.equal(f.bridge(22), true); assert.equal(page.doc.activeElement, tile); }
  assert.equal(f.bridge(22), true, 'right from the last entry is answered');
  assert.equal(page.doc.activeElement, follows, 'and stays put');
  for (const tile of [favorites, history, settings]) { assert.equal(f.bridge(21), true); assert.equal(page.doc.activeElement, tile); }
  assert.equal(f.bridge(21), true);
  assert.equal(page.doc.activeElement, rail, 'left from 设置 goes out to the rail');
  // The other door: a keyboard's arrows.
  settings.focus();
  assert.equal(f.keydown(39).prevented, true);
  assert.equal(page.doc.activeElement, history);
  follows.focus();
  assert.equal(f.keydown(39).prevented, true);
  assert.equal(page.doc.activeElement, follows);
  settings.focus();
  assert.equal(f.keydown(40).prevented, true);
  assert.equal(page.doc.activeElement, settings, 'down from the row is answered and does nothing');
  assert.equal(f.did('app').length, 0, 'nothing on the row reaches the app');
});
test('logged in, the band: up goes out to the rail, left from 退出账号 too; the three buttons lead to each other; down goes to the entries, up from them to the button over them', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings, history, favorites, follows] = placed(page), rail = page.rows.account.item;
  const { logout, sync, imported } = page;
  for (const keyCode of [19, 21]) {
    logout.focus();
    assert.equal(f.bridge(keyCode), true);
    assert.equal(page.doc.activeElement, rail, keyCode === 19 ? 'up from 退出账号' : 'left from 退出账号');
  }
  logout.focus(); f.bridge(22);
  assert.equal(page.doc.activeElement, sync, 'right from 退出账号: 立即同步');
  sync.focus(); f.bridge(21);
  assert.equal(page.doc.activeElement, logout, 'left from 立即同步: back to 退出账号');
  sync.focus(); f.bridge(22);
  assert.equal(page.doc.activeElement, imported, 'right from 立即同步: 合并登录前记录');
  sync.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, rail, 'up from 立即同步');
  imported.focus(); f.bridge(21);
  assert.equal(page.doc.activeElement, sync, 'left from 合并登录前记录: 立即同步');
  imported.focus();
  assert.equal(f.bridge(22), true);
  assert.equal(page.doc.activeElement, imported, 'right from 合并登录前记录 is answered and stays put');
  imported.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, rail, 'up from 合并登录前记录');
  logout.focus(); f.bridge(20);
  assert.equal(page.doc.activeElement, settings, 'down from 退出账号: the start of the row');
  sync.focus(); f.bridge(20);
  assert.equal(page.doc.activeElement, favorites, 'down from 立即同步: the entry under it');
  imported.focus(); f.bridge(20);
  assert.equal(page.doc.activeElement, follows, 'down from 合并登录前记录: the entry under it');
  history.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, logout, 'up from 观看历史: the button over it');
  favorites.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, sync, 'up from 我的收藏: the button over it');
  follows.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, imported, 'up from 我的追更: the button over it');
  settings.focus();
  assert.equal(f.keydown(38).prevented, true);
  assert.equal(page.doc.activeElement, logout, 'up from 设置');
  logout.focus();
  assert.equal(f.keydown(40).prevented, true);
  assert.equal(page.doc.activeElement, settings, 'down from 退出账号, by the other door');
  assert.equal(f.did('app').length, 0, 'nothing on the band reaches the app');
});
test('logged in, a button the app has disabled is passed over', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings, history, favorites, follows] = placed(page);
  const { logout, sync, imported } = page;
  // 合并登录前记录, with nothing left to merge.
  imported.disabled = true;
  sync.focus();
  assert.equal(f.bridge(22), true);
  assert.equal(page.doc.activeElement, sync, 'right from 立即同步 stays put');
  follows.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, sync, 'up from 我的追更 goes on to 立即同步');
  // 立即同步 too, while a sync is running.
  sync.disabled = true;
  logout.focus();
  assert.equal(f.bridge(22), true);
  assert.equal(page.doc.activeElement, logout, 'right from 退出账号 has nowhere to go, and is answered');
  favorites.focus(); f.bridge(19);
  assert.equal(page.doc.activeElement, logout, 'up from 我的收藏 goes on to 退出账号');
  imported.disabled = false;
  logout.focus(); f.bridge(22);
  assert.equal(page.doc.activeElement, imported, 'with 立即同步 out, right from 退出账号 goes on to 合并登录前记录');
  imported.focus(); f.bridge(21);
  assert.equal(page.doc.activeElement, logout, 'and left from it goes back');
  settings.focus();
  assert.equal(f.keydown(38).prevented, true);
  assert.equal(page.doc.activeElement, logout);
  assert.equal(f.did('app').length, 0);
});
test('entering 我的 from the rail, the cursor goes on from 退出账号 to the entry it left, 设置 to begin with', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings, history, favorites] = placed(page), rail = page.rows.account.item;
  // 我的 is the page that is showing.
  page.rows.recommend.item.classList.remove('is-active');
  rail.classList.add('is-active');
  // What the app does on right, or on OK, on 我的's row. From nowhere at all, with the cursor never yet seen on the page, goes the same way.
  arrive(f, page.logout);
  assert.equal(page.doc.activeElement, settings, 'the first entry');
  arrive(f, settings, page.logout);
  // Out to the rail from 我的收藏 and back in: the entry the cursor left.
  arrive(f, favorites, history);
  arrive(f, rail, favorites);
  arrive(f, page.logout, rail);
  assert.equal(page.doc.activeElement, favorites);
  arrive(f, favorites, page.logout);
  // From nowhere at all, as when the WebView has only just taken focus.
  page.logout.focus();
  land(f, page.logout);
  assert.equal(page.doc.activeElement, favorites, 'and from nowhere: where the cursor last was on the page');
  focusedOn(f, [settings, favorites, favorites]);
  assert.equal(f.did('app').length, 0, 'no key is involved, so the app is told nothing');
});
test('after 立即同步 the cursor stays with the buttons instead of being sent to 退出账号', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings] = placed(page);
  const { logout, sync, imported } = page;
  // When the request is through the app brings the cursor to 退出账号 (app.js).
  arrive(f, sync, settings);
  arrive(f, page.logout, sync);
  assert.equal(page.doc.activeElement, sync, 'back on 立即同步');
  // The button is still disabled while the sync itself runs: on to 合并登录前记录.
  sync.disabled = true;
  arrive(f, imported, settings);
  arrive(f, page.logout, null);
  assert.equal(page.doc.activeElement, imported);
  // With that one disabled too: the entry.
  imported.disabled = true;
  arrive(f, sync, settings);
  arrive(f, page.logout, null);
  assert.equal(page.doc.activeElement, settings);
  // A move made by a key of the fork's own is not undone.
  imported.disabled = false; sync.disabled = false;
  page.logout.focus = function () { page.doc.activeElement = page.logout; land(f, page.logout, sync); };
  sync.focus();
  const before = f.did('goFocus').length;
  assert.equal(f.bridge(21), true);
  assert.equal(page.doc.activeElement, page.logout);
  assert.equal(f.did('goFocus').length, before + 1, 'the one move: nothing sends the cursor back');
});
test('the cursor coming back out of the 退出账号 question is left where the app puts it', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const [settings] = placed(page);
  const cancel = element(page.doc, { className: 'confirm-button', parent: page.doc.body });
  arrive(f, page.logout, settings);
  const before = f.did('goFocus').length;
  arrive(f, cancel, page.logout);
  arrive(f, page.logout, null);
  assert.equal(page.doc.activeElement, page.logout, 'the app\'s own move stands');
  assert.equal(f.did('goFocus').length, before);
});
test('the move from 退出账号 waits a turn, and is dropped if the cursor has gone elsewhere by then', () => {
  const waiting = [];
  const hold = fn => { waiting.push(fn); return waiting.length; };
  const page = railPage(), f = loadFork(page.doc, meIn, true, { setTimeout: hold });
  const [settings] = placed(page), rail = page.rows.account.item;
  arrive(f, page.logout, rail);
  assert.equal(page.doc.activeElement, page.logout, 'not yet: the app is still busy with the focus it has just set');
  rail.focus();
  waiting.pop()();
  assert.equal(page.doc.activeElement, rail, 'the cursor having gone, nothing is moved');
  arrive(f, page.logout, rail);
  waiting.pop()();
  assert.equal(page.doc.activeElement, settings, 'its turn come, the cursor goes on to the entry');
  focusedOn(f, [settings]);
  // Up or down in the rail opens 我的 and takes the cursor back to the row in the same
  // breath: the app has focused 退出账号 in between, as the page's first action.
  const other = railPage(), turns = [];
  let h;
  const above = other.rows.search.item;
  other.rows.account.item.addEventListener('click', function () { arrive(h, other.logout, above); });
  h = loadFork(other.doc, meIn, true, {
    setTimeout: fn => { turns.push(fn); return turns.length; },
    appKey: (code) => {
      if (code === 20 && other.doc.activeElement === above) { other.rows.account.item.focus(); land(h, other.rows.account.item, above); }
    }
  });
  above.focus();
  h.bridge(20);
  assert.equal(other.doc.clicks.length, 1, 'the page is opened by its row');
  assert.equal(other.doc.activeElement, other.rows.account.item, 'and the cursor is back on the row');
  assert.equal(turns.length, 1);
  turns.pop()();
  assert.equal(other.doc.activeElement, other.rows.account.item, 'nothing is left for the turn to do');
  focusedOn(h, [other.rows.account.item]);
});
test('the layout turns on with the profile and off with it, and everything is back where index.html had it', () => {
  const page = railPage({ logged: false }), f = loadFork(page.doc, meIn);
  assert.equal(page.accountPage.classList.contains('fork-me'), false);
  assert.equal(page.profile.parentNode, page.card);
  assert.equal(page.sync.parentNode, page.syncCard);
  // Logging in while the 登录 button has the cursor.
  arrive(f, page.login, null);
  logIn(page);
  const tiles = placed(page);
  f.watching(page.profile).callback();
  assert.ok(page.accountPage.classList.contains('fork-me'));
  assert.equal(page.doc.activeElement, tiles[0], 'the button the cursor was on is gone with the form: the first entry has it');
  // When the app gets there first, with the cursor on 退出账号 in the old layout, the move blurs it and it is put back.
  const other = railPage({ logged: false }), o = loadFork(other.doc, meIn);
  arrive(o, other.login, null);
  logIn(other);
  arrive(o, other.logout, other.login);
  o.watching(other.profile).callback();
  assert.equal(other.doc.activeElement, other.logout);
  // Logging out while the cursor is on an entry.
  arrive(f, tiles[1], tiles[0]);
  logOut(page);
  f.watching(page.profile).callback();
  assert.equal(page.accountPage.classList.contains('fork-me'), false, 'upstream\'s page again');
  assert.equal(page.doc.activeElement, page.phone, 'the entry is out of sight: the first of the page\'s own controls has the cursor, as the app would pick it');
  // Exactly as index.html has it. The app has its own ways with its message box; it is where the app last put it.
  assert.equal(page.feedback.parentNode, page.form);
  assert.deepEqual(page.card.children.map(named), ['account-login-form', 'account-profile']);
  assert.deepEqual(page.profile.children.map(named), ['account-avatar', 'account-name', 'account-phone-mask', 'account-logout']);
  assert.deepEqual(page.syncCard.children.map(named), ['h2', 'account-sync-state', 'account-sync-detail', 'account-sync', 'account-history-import', 'account-footnote']);
  assert.deepEqual(page.importBox.children.map(named), ['account-import-history', 'account-import-detail']);
  // And logging in again moves them all once more.
  logIn(page);
  f.watching(page.profile).callback();
  assert.ok(page.accountPage.classList.contains('fork-me'));
  assert.equal(page.logout.parentNode.className, 'fork-me-who');
  assert.equal(page.syncTitle.parentNode.className, 'fork-me-sync-head');
});
test('logged in, the keys of the band and the row are the app\'s behind a panel, on the rail\'s row, on the keypad and on other pages', () => {
  const page = railPage(), state = Object.assign({}, meIn), f = loadFork(page.doc, state);
  const tiles = placed(page);
  tiles[0].focus();
  assert.equal(f.bridge(22), true);
  state.modal = true;
  tiles[0].focus(); page.imported.disabled = true;
  assert.equal(f.bridge(22), 'app');
  page.logout.focus();
  assert.equal(f.bridge(21), 'app');
  assert.equal(f.keydown(38).prevented, false);
  state.modal = false;
  page.rows.account.item.focus();
  assert.equal(f.bridge(22), 'app', 'the rail\'s own row');
  element(page.doc, { className: 'account-keypad-key', parent: page.accountPage }).focus();
  assert.equal(f.bridge(22), 'app');
  state.mode = 'settings';
  tiles[0].focus();
  assert.equal(f.bridge(22), 'app');
  assert.equal(f.did('goFocus').length, 1, 'only the first key moved anything');
});
test('back from 设置 returns to 我的 when 我的 is where it was opened, and is the app\'s otherwise', () => {
  const page = railPage(), state = Object.assign({}, meIn), f = loadFork(page.doc, state);
  const tiles = placed(page);
  let button = page.doc.getElementById('fork-account-settings');
  assert.equal(f.back(), 'app', 'on 我的 itself back is the app\'s');
  tiles[0].click();
  state.mode = 'settings';
  assert.equal(f.back(), true);
  assert.equal(page.doc.clicks.length, 3, 'the entry, then 设置\'s row, then 我的\'s row');
  assert.equal(page.doc.clicks[0], tiles[0]);
  assert.equal(page.doc.clicks[2], page.rows.account.item);
  assert.equal(page.doc.activeElement, tiles[0], 'the cursor is back on 设置');
  assert.equal(f.did('appBack').length, 1, 'only the first back, on 我的 itself, reached the app');
  assert.equal(f.back(), 'app', 'the next back is on 我的');
  assert.equal(f.did('appBack').length, 2);
  // The same from the corner button, where that is where 设置 is on the page.
  const corner = railPage({ logged: false }), cornerState = Object.assign({}, meIn), c = loadFork(corner.doc, cornerState);
  button = corner.doc.getElementById('fork-account-settings');
  button.click();
  cornerState.mode = 'settings';
  assert.equal(c.back(), true);
  assert.equal(corner.doc.clicks[2], corner.rows.account.item);
  assert.equal(corner.doc.activeElement, button);
  // A panel open over 设置 closes first, the app's way.
  button.click();
  cornerState.mode = 'settings';
  cornerState.modal = true;
  assert.equal(c.back(), 'app');
  assert.equal(c.keydown(27).prevented, false);
  // 设置 opened by any other way is simply a page: the app puts focus on the rail.
  const other = railPage(), o = loadFork(other.doc, { mode: 'settings', playbackPage: false, modal: false });
  assert.equal(o.back(), 'app');
  assert.equal(o.keydown(27).prevented, false);
  // Only the bridge's back is counted: a key event the fork leaves alone goes on to the app's own listener.
  assert.equal(o.did('appBack').length, 1);
});

test('the markup the rail and 我的 are built from is still what index.html and app.js have', () => {
  for (const text of ['id="icon-brand"', 'id="side-nav"', 'class="brand"', 'class="sidebar-bottom"', 'class="watching-return-poster"',
    'data-page="account"', 'data-page="settings"', 'id="announcement-sidebar-badge"', 'id="follow-sidebar-badge"',
    'id="account-page"', 'id="account-profile"', 'id="account-logout"', 'id="account-sync"', 'id="account-import-history"', 'id="account-phone"', 'id="account-send-code"', 'id="account-login"']) {
    assert.ok(html.includes(text), text);
  }
  // What the band of 我的 (logged in) is filled with, and the three icons of its entries.
  for (const text of ['account-card account-sync-card"', 'class="account-avatar"', 'id="account-name"', 'id="account-phone-mask"', 'id="account-feedback"',
    'id="account-sync-state"', 'id="account-sync-detail"', 'id="account-import-detail"', 'data-page="history"', 'data-page="favorites"', 'data-page="follows"',
    'id="icon-history"', 'id="icon-favorite"', 'id="icon-bell"']) assert.ok(html.includes(text), text);
  // Why nothing may follow 我的's label, why only the mark is added, and why 设置 keeps its row.
  for (const text of [
    "document.querySelector('.side-item[data-page=\"account\"] span:last-child').textContent = uiText('nav.account', '我的');",
    "return document.querySelector('.side-item.is-active') || document.querySelector('.side-item');",
    "document.querySelectorAll('.side-item').forEach(function (node) { node.classList.toggle('is-active', node === item); });",
    "document.querySelectorAll('#account-page .account-action').forEach(function (node) { node.disabled = accountBusy; });",
    "if (pageMode() === 'account') return firstVisible('#account-method-qr[aria-pressed=\"true\"]') || firstVisible('#account-method-phone') || firstVisible('.account-input') || firstVisible('.account-action');",
    "if (direction === 'right' && (firstVisible('#account-sync') || firstVisible('#account-import-history'))) { accountLeftFocus = current; return firstVisible('#account-sync') || firstVisible('#account-import-history'); }",
    // Why the band turns on with the profile, why its message box is left inside it, and
    // why the cursor is taken off 退出账号 after 立即同步.
    "document.getElementById('account-profile').classList.toggle('is-hidden', !logged);",
    "if (feedback.parentNode !== target) target.insertBefore(feedback,",
    "document.getElementById('account-sync').addEventListener('click', function () { accountRequest('sync').then(function () { if (pageMode() === 'account') goFocus(document.getElementById('account-logout')); }); });",
    // And why one out of a panel is not: the app brings the cursor back to what opened it.
    "goFocus(target && focusables().indexOf(target) >= 0 ? target : firstContentFocus());"
  ]) assert.ok(app.includes(text), text);
  // The rows fork-tv.js tests for the end of are the app's own list, judged the way its moveGrid judges them.
  assert.ok(app.includes("var leftSelector = '" + source.match(/var ACCOUNT_ROWS = '([^']+)'/)[1] + "';"));
  assert.match(app, /if \(Math\.abs\(y - currentY\) > 16\) return;/);
  assert.match(app, /if \(columnDelta > 8 && columnDelta < bestScore\)/);
  assert.ok(announcements.includes("if (badge) badge.classList.toggle('is-hidden', !value);"));
  // Why the cursor can select in the rail: a row's click is what opens its page, and
  // that click walks focus into the page, so the row has to be focused again afterwards.
  assert.match(app, /item\.addEventListener\('click', function \(\) \{\s*activatePage\(item\);/);
  assert.ok(app.includes('if (!restoring) goFocus(firstContentFocus());'));
  // Up and down move from row to row; right is what enters the page.
  assert.match(app, /if \(zone === 'sidebar'\) \{\s*if \(direction === 'up' \|\| direction === 'down'\) return moveWithinZone\(zone, current, direction\);\s*if \(direction === 'right'\) return firstContentFocus\(\);/);
  // Why closing the search box to focus keeps the TV keyboard down when 找剧 opens from the
  // rail: it is the page's first focus, goFocus passes a disabled element over, and the app
  // never changes that flag itself (so it is the fork's to set back).
  assert.ok(app.includes("if (pageMode() === 'search') return searchInput || document.querySelector('.search-submit');"));
  assert.ok(app.includes('if (!element || element.disabled || !element.getClientRects().length) return;'));
  assert.ok(!/searchInput\.disabled\s*=/.test(app));
  // Why a row is opened only when up or down has moved the cursor there: the Android
  // shell clears and grants its WebView's focus whenever its window takes focus, and
  // that is no key. The app's answer to a key is over before the bridge returns (so the
  // mark the fork sets around it is enough), and its own focus listener paints the row
  // it was given, which is why the fork's focus listener is not a capturing one.
  assert.ok(shell.includes('webView.clearFocus();'));
  assert.ok(shell.includes('webView.requestFocus(View.FOCUS_DOWN);'));
  assert.ok(shell.includes('public void onWindowFocusChanged(boolean hasFocus)'));
  assert.ok(app.includes('handleKey({ keyCode: keyCode, repeat: !!repeat, remoteNavigation: true,'));
  assert.ok(app.includes('markFocus(event.target);'));
});

test('the fork stylesheet hides what the owner asked to drop and widens the menu rail', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  assert.equal(page.doc.documentElement.classList.contains('is-fork-tv'), true);
  assert.equal(f.context.HongguoForkControlsIdleMs, 10000);
  const css = page.doc.head.appended[0].textContent;
  for (const rule of [
    '.is-fork-tv #search-discovery { display: none !important; }',
    '.is-fork-tv .side-item[data-page="support"], .is-fork-tv .side-item[data-page="apps"], .is-fork-tv .diagnostic-support { display: none !important; }',
    // The rail the way Tencent Video TV has it.
    'html.is-fork-tv .side-item[data-page="settings"], html.is-fork-tv .brand { display: none !important; }',
    'html.is-fork-tv .fork-rail-divider { height: 1px; margin: 6px 12px; background: #3a3b45; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .sidebar { flex-basis: 120px; padding-top: 20px; padding-right: 6px; padding-bottom: 10px; padding-left: 6px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .main-surface { width: calc(100% - 120px); }',
    // The nav cuts off what sticks out of it: the padding above the rows is what keeps the first row's focus ring whole.
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav { margin-top: 0; padding: 6px 4px; gap: 0; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-item { gap: 0; height: 38px; min-height: 38px; padding-left: 22px; padding-right: 6px; border-radius: 19px; font-size: 17px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .side-item + .side-item { margin-top: 6px; }',
    // The row the cursor rests on is the page that is showing: the selected look, not the ring.
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .side-item.is-active.is-focused, html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .side-item.is-active:focus:not(.pointer-focus-muted) { color: #f35d7b; background: rgba(243,93,123,.22); box-shadow: none; transform: none; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-icon { display: none; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .fork-rail-me > .side-icon { display: inline-block; flex: 0 0 22px; width: 22px; height: 22px; margin-right: 8px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .fork-rail-iconed > .side-icon { display: inline-block; flex: 0 0 20px; width: 20px; height: 20px; margin-right: 8px; color: #a9aab5; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .fork-rail-divider { margin: 8px 14px 10px 22px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-nav > .fork-rail-notice { top: 41px; right: 12px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-item > .side-notification-dot { margin-left: auto; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .watching-return-poster { flex: 0 0 66px; width: 66px; height: 90px; border-radius: 9px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .watching-return-copy { flex: 0 0 1px; margin-left: 0; white-space: nowrap; overflow: hidden; opacity: 0; }',
    // 设置 on 我的: the look of the page's own buttons, and its corner held while the page scrolls.
    'html.is-fork-tv .fork-account-settings { position: sticky; top: 0; float: right; margin: 0 0 0 18px; padding: .9rem 1.3rem; font: inherit; font-size: 1.15rem; line-height: 1.6; color: #fff; border: 2px solid transparent; border-radius: .6rem; background: #333340; cursor: pointer; }',
    "html.is-fork-tv .fork-account-settings::before { content: ''; position: absolute; left: -18px; right: 0; top: -24px; height: 24px; background: #111217; }",
    // 我的 logged in: shown only then, and hiding the page's own parts.
    'html.is-fork-tv .fork-me-band, html.is-fork-tv .fork-me-row { display: none; }',
    'html.is-fork-tv .account-page.fork-me > .account-heading, html.is-fork-tv .account-page.fork-me > .account-layout, html.is-fork-tv .account-page.fork-me > .fork-account-settings { display: none !important; }',
    // The app's message box stays the last thing in the profile, on a line of its own under the name.
    'html.is-fork-tv .account-page.fork-me .fork-me-user > #account-profile > #account-feedback { display: block !important; flex: 0 0 100%; width: 100%; }',
    'html.is-fork-tv .account-page.fork-me .fork-me-tile:focus:not(.pointer-focus-muted), html.is-fork-tv .account-page.fork-me .fork-me-tile.is-focused { outline: none; border-color: #fff; background: #26262f; box-shadow: 0 0 0 3px rgba(255,255,255,.25); }',
    'html.is-fork-tv .account-page.fork-me .fork-me-tile:focus:not(.pointer-focus-muted) > svg, html.is-fork-tv .account-page.fork-me .fork-me-tile.is-focused > svg { color: #fff; }',
    'html.is-fork-tv .fork-account-settings:focus:not(.pointer-focus-muted), html.is-fork-tv .fork-account-settings.is-focused { outline: none; border-color: #fff; background: #484856; box-shadow: 0 0 0 3px rgba(255,255,255,.25); }',
    // 榜单雷达: no sideways scroll on a remote, every column on screen, the head stays.
    'html.is-fork-tv .radar-table { overflow: visible; }',
    'html.is-fork-tv .radar-table .radar-table-head, html.is-fork-tv .radar-table .radar-row { min-width: 0; column-gap: 10px; padding-left: 12px; padding-right: 12px; }',
    'html.is-fork-tv.legacy-flex-gap .radar-table-head > :nth-child(n+2), html.is-fork-tv.legacy-flex-gap .radar-row > :nth-child(n+2) { margin-left: 0; }',
    'html.is-fork-tv .radar-official-table .radar-table-head, html.is-fork-tv .radar-official-table .radar-row { grid-template-columns: 40px 60px minmax(0, 1fr) 40px 72px 76px 76px 48px 52px; }',
    'html.is-fork-tv .radar-growth-table .radar-table-head, html.is-fork-tv .radar-growth-table .radar-row { grid-template-columns: 40px minmax(0, 1fr) 40px 72px 76px 72px 76px 88px; }',
    'html.is-fork-tv .radar-table-head { position: sticky; top: 0; z-index: 3; border-radius: 9px 9px 0 0; }',
    "html.is-fork-tv .radar-table-head::before { content: ''; position: absolute; left: 0; right: 0; top: -12px; height: 12px; background: #111217; }",
    // 切集 and the app's notices, sized for a TV.
    'html.is-fork-tv .fork-episode-toast { position: fixed; z-index: 60; left: 50%; top: 15%; transform: translateX(-50%); padding: 12px 34px; color: #fff; background: rgba(0,0,0,.62); border-radius: 14px; font-size: 30px; font-weight: 700; letter-spacing: .04em; white-space: nowrap; opacity: 0; pointer-events: none; transition: opacity .25s; }',
    'html.is-fork-tv .fork-episode-toast.is-shown { opacity: 1; }',
    'html.is-fork-tv .notice { padding: 10px 16px; font-size: 18px; opacity: 1; }'
  ]) assert.ok(css.includes(rule), rule);
  // Every column of both radar tables has to add up with the page's own padding and gaps:
  // 794px is what the TV has next to the 120px rail, 12px padding on each side and 10px between columns.
  const widths = columns => columns.match(/\d+px/g).map(px => Number(px.slice(0, -2)));
  const tracks = columns => columns.replace('minmax(0, 1fr)', '1fr').split(' ');
  const official = css.match(/radar-official-table \.radar-row \{ grid-template-columns: ([^;]+);/)[1];
  const growth = css.match(/radar-growth-table \.radar-row \{ grid-template-columns: ([^;]+);/)[1];
  assert.equal(tracks(official).length, 9, '名次 变化 剧名 类型 热度 热度日增 收藏日增 评分 在榜');
  assert.equal(tracks(growth).length, 8, '名次 剧名 类型 热度 热度日增 增长率 收藏日增 7日热度增量');
  const room = (columns, count) => 794 - 24 - 10 * (count - 1) - widths(columns).reduce((sum, value) => sum + value, 0);
  assert.ok(room(official, 9) >= 190, 'the title column keeps upstream\'s 190px minimum: ' + room(official, 9));
  assert.ok(room(growth, 8) >= 210, 'the title column keeps upstream\'s 210px minimum: ' + room(growth, 8));
  // The rail and the surface beside it share the screen.
  const rail = Number(css.match(/\.sidebar \{ flex-basis: (\d+)px;/)[1]);
  assert.equal(css.includes('.main-surface { width: calc(100% - ' + rail + 'px); }'), true);
  assert.equal(960 - rail, 840);
});
test('the band and the row fit 我的, with room kept for a message and for 最近同步', () => {
  const page = railPage(), f = loadFork(page.doc, meIn);
  const css = page.doc.head.appended[0].textContent;
  const numbers = (pattern, what) => { const found = css.match(pattern); assert.ok(found, what); return found.slice(1).map(Number); };
  const [bandHeight, padY, padRight, , padLeft] = numbers(/\.fork-me-band \{ display: flex; align-items: flex-start; min-height: (\d+)px; padding: (\d+)px (\d+)px (\d+)px (\d+)px;/, 'the band');
  const [user] = numbers(/\.fork-me-user \{ flex: 0 0 (\d+)px;/, 'the account part');
  const [ruleWidth, ruleSide] = numbers(/\.fork-me-rule \{ flex: none; align-self: center; width: (\d+)px; height: \d+px; margin: 0 (\d+)px;/, 'the rule');
  const [headLine] = numbers(/\.fork-me-sync-head > h2 \{ margin: 0; font-size: \d+px; line-height: (\d+)px;/, 'the head of 云同步');
  const [detailHeight, detailGap, detailLine] = numbers(/\.fork-me-sync > #account-sync-detail \{ min-height: (\d+)px; margin: (\d+)px 0 0; font-size: \d+px; line-height: (\d+)px;/, 'the detail under it');
  const [buttonsGap] = numbers(/\.fork-me-actions \{ display: flex; margin-top: (\d+)px;/, 'the buttons');
  const [buttonHeight] = numbers(/\.fork-me-actions > \.account-action \{ height: (\d+)px;/, 'a button');
  const [noteGap, noteLine] = numbers(/\.fork-me-sync > #account-import-detail \{ margin: (\d+)px 0 0; font-size: \d+px; line-height: (\d+)px;/, 'the note under the buttons');
  const [nameLine] = numbers(/\.fork-me-who > #account-name \{[^}]*line-height: (\d+)px;/, 'the name');
  const [phoneGap, phoneLine] = numbers(/\.fork-me-who > #account-phone-mask \{[^}]*margin: (\d+)px 0 0;[^}]*line-height: (\d+)px;/, 'the phone number');
  const [logoutHeight, logoutGap] = numbers(/\.fork-me-who > #account-logout \{[^}]*height: (\d+)px; margin-top: (\d+)px;/, '退出账号');
  const [messageRoom, messageGap, messageLine] = numbers(/#account-feedback > #account-message \{ min-height: (\d+)px; margin: (\d+)px 0 0; font-size: \d+px; line-height: (\d+)px;/, 'the line kept for messages');
  const [rowGap] = numbers(/> \.fork-me-row \{ display: flex; margin-top: (\d+)px; \}/, 'the row of entries');
  const [tileHeight, tileGap] = numbers(/\.fork-me-tile \{[^}]*height: (\d+)px; margin-right: (\d+)px;/, 'an entry');
  // Inside the band: both parts stand in its height, so that a message, or 最近同步's time, adds nothing below.
  const room = bandHeight - 2 * padY;
  const cloud = headLine + detailGap + detailHeight + buttonsGap + buttonHeight + noteGap + noteLine;
  const account = nameLine + phoneGap + phoneLine + logoutGap + logoutHeight + messageGap + messageLine;
  assert.ok(cloud <= room, '云同步 in the band: ' + cloud + ' of ' + room);
  assert.ok(account <= room, 'the account in the band: ' + account + ' of ' + room);
  assert.ok(account + messageLine <= room, 'the account in the band under a message of two lines: ' + (account + messageLine) + ' of ' + room);
  assert.ok(detailHeight >= 2 * detailLine, 'two lines under 云同步, for the one that ends with 最近同步\'s time');
  assert.equal(messageRoom, messageLine, 'a whole line is kept for a message, empty or not');
  // The page: .page-workspace starts 72px down the screen and keeps 50px below; the account page pads 24px above that.
  const workspace = appCss.match(/\.page-workspace \{[^}]*top: (\d+)px;[^}]*padding: 12px 34px (\d+)px;/);
  const accountPage = appCss.match(/\.account-page, \.settings-page \{ padding: ([\d.]+)rem ([\d.]+)rem;/);
  assert.ok(workspace && accountPage, 'the page\'s own room in app.css');
  const whole = bandHeight + rowGap + tileHeight + Number(workspace[1]) + Number(accountPage[1]) * 16 + Number(workspace[2]);
  assert.ok(whole <= 540, 'the band and the row in the screen, without scrolling: ' + whole);
  // Sideways: after the account part and the rule, 云同步 has at least what the mockup gave its two buttons.
  const rail = Number(css.match(/\.sidebar \{ flex-basis: (\d+)px;/)[1]);
  const beside = 960 - rail - 2 * Number(accountPage[2]) * 16 - 2 - padLeft - padRight - user - ruleWidth - 2 * ruleSide;
  assert.ok(beside >= 124 + 14 + 178, 'room for 立即同步 and 合并登录前记录: ' + beside);
  // A focused entry is drawn 5px outside itself (a 2px edge and a 3px ring): less than half of the way to its neighbour.
  assert.ok(tileGap >= 2 * 5, 'the entries keep room for the ring: ' + tileGap);
});
test('the row the cursor rests on wears the app\'s selected look, taken from upstream\'s own two rules; once the cursor is out in the page, the word alone keeps the selected colour', () => {
  // Upstream paints the ring over the selected look: its rule for a focused row is the
  // later one, so it is the one that shows. In this rail the cursor rests on the page
  // that is showing, so the fork's rule (scoped to the rail, so the page is untouched)
  // puts the selected colours back and drops the ring, for both ways the app marks the
  // cursor: the class it paints, and :focus.
  const selected = appCss.match(/\.side-item\.is-active \{ color: (#[0-9a-f]{6}); background: (rgba\([^)]*\)); font-weight: 700; \}/);
  assert.ok(selected, '.side-item.is-active in app.css');
  const ring = '.side-item.is-focused, .side-item:focus:not(.pointer-focus-muted) { color: #fff; background: rgba(255,255,255,.17); box-shadow: 0 0 0 2px #fff; transform: scale(1.018); }';
  assert.ok(appCss.includes(ring), ring);
  assert.ok(appCss.indexOf('.side-item.is-focused,') > appCss.indexOf('.side-item.is-active {'), 'the ring is the rule that shows when a row is both');
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const css = page.doc.head.appended[0].textContent;
  const RAIL = 'html.is-fork-tv .app-shell:not(.sidebar-icons) ';
  const rule = RAIL + '.side-nav > .side-item.is-active.is-focused, ' + RAIL + '.side-nav > .side-item.is-active:focus:not(.pointer-focus-muted) { color: ' + selected[1] + '; background: ' + selected[2] + '; box-shadow: none; transform: none; }';
  assert.ok(css.includes(rule), rule);
  // Only a row that is both active and under the cursor loses its ring: a rule for any
  // other row of the rail never drops the ring.
  const dropped = css.split('\n').filter(line => line.includes('box-shadow: none'));
  for (const line of dropped) assert.ok(!/\.side-nav > \.side-item(?!\.is-active)[^{]*\{/.test(line), line);
  // Two looks for the row of the page that is showing, as Tencent Video TV has it (the
  // owner asked: nothing showed whether the cursor was in the rail or out in the page).
  // What tells the two apart is :focus — every move of the cursor is a focus event — so
  // the rule takes away only the ground behind the word: the colour and the weight stay
  // upstream's (.side-item.is-active), and the rule above puts the ground back under the
  // cursor. Nothing else in the stylesheet paints a ground on that row.
  const away = RAIL + '.side-nav > .side-item.is-active:not(:focus) { background: transparent; }';
  assert.ok(css.includes(away), away);
  assert.ok(css.indexOf(away) > css.indexOf(rule), 'the look of a row the cursor has left is written after the look of one it rests on');
  for (const line of css.split('\n')) {
    if (!/\.side-nav > \.side-item\.is-active/.test(line) || line === rule || line === away) continue;
    assert.ok(!/background/.test(line), line);
  }
});
test('the rail fits the screen, with its first row clear of the top and its focus ring whole', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const css = page.doc.head.appended[0].textContent;
  const number = (pattern, what) => { const found = css.match(pattern); assert.ok(found, what); return Number(found[1]); };
  const above = number(/\.sidebar \{ flex-basis: 120px; padding-top: (\d+)px;/, 'the sidebar\'s top padding');
  const below = number(/\.sidebar \{ flex-basis: 120px; padding-top: \d+px; padding-right: 6px; padding-bottom: (\d+)px;/, 'the sidebar\'s bottom padding');
  const navPadding = number(/\.side-nav \{ margin-top: 0; padding: (\d+)px 4px; gap: 0; \}/, 'the nav\'s padding');
  const [rowHeight, paddingLeft, radius, fontSize] = css.match(/\.side-item \{ gap: 0; height: (\d+)px; min-height: \d+px; padding-left: (\d+)px; padding-right: 6px; border-radius: (\d+)px; font-size: (\d+)px; \}/).slice(1).map(Number);
  const gap = number(/\.side-item \+ \.side-item \{ margin-top: (\d+)px; \}/, 'the gap between rows');
  const rule = css.match(/\.fork-rail-divider \{ margin: (\d+)px 14px (\d+)px \d+px; \}/).slice(1).map(Number);
  const cover = css.match(/\.watching-return-wrap \{ margin-top: (\d+)px; padding-top: (\d+)px; \}/).slice(1).map(Number);
  const coverHeight = number(/\.watching-return-poster \{ flex: 0 0 66px; width: 66px; height: (\d+)px;/, 'the cover\'s height');
  // The owner found 12px too close to the top on the TV.
  const first = above + navPadding;
  assert.ok(first >= 24, 'the first row stands this far below the top of the screen: ' + first);
  // A focused row is drawn 2px outside itself (and scaled up a little): the nav, which
  // scrolls on its own, cuts off whatever sticks out of it, so its padding has to be
  // wider than that or the first row's white ring is cut flat along the top.
  assert.ok(navPadding >= 3, 'the nav keeps room for the focus ring: ' + navPadding);
  // Tencent Video TV's rail, measured off the TV: labels about 14px. Smaller than the 21px
  // the owner found too large, and still above that.
  assert.ok(fontSize < 21 && fontSize >= 15, 'the labels\' size: ' + fontSize);
  assert.equal(radius, rowHeight / 2, 'a row is a pill');
  // 我的, 搜索, 历史, the rule, then 推荐, 排行榜, 新剧, 收藏, 追更: eight rows, six gaps between
  // neighbouring rows, and the cover of 继续观看 under them.
  const end = first + 8 * rowHeight + 6 * gap + rule[0] + 1 + rule[1] + cover[0] + cover[1] + coverHeight;
  assert.ok(end + below <= 540, 'the rows and the cover fit the screen: ' + (end + below));
  assert.ok(paddingLeft >= 20, 'the labels start about as far from the left as Tencent Video TV\'s (32px): ' + paddingLeft);
});
test('a radar row that lands under the sticking head is scrolled out from under it', () => {
  const page = radarPage(), f = loadFork(page.doc, finding);
  page.items[0].focus();
  f.listeners.focusin.fn({ target: page.items[0] });
  assert.equal(page.page.scrollTop, 977, '1000 minus the 23px the head covered');
  page.items[1].focus();
  f.listeners.focusin.fn({ target: page.items[1] });
  assert.equal(page.page.scrollTop, 977, 'a row below the head is left alone');
  // Held keys move the focus on before the page gets its turn: the old row is not pulled back.
  page.items[2].rect.top = 40;
  page.items[0].focus();
  f.listeners.focusin.fn({ target: page.items[2] });
  assert.equal(page.page.scrollTop, 977);
});
test('the rail restyling leaves the 仅图标 setting to upstream', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  const rail = page.doc.head.appended[0].textContent.split('\n').filter(line => line.startsWith('html.is-fork-tv .app-shell'));
  assert.ok(rail.length >= 11);
  for (const rule of rail) assert.match(rule, /^html\.is-fork-tv \.app-shell:not\(\.sidebar-icons\) /);
});
test('without the export (a plain upstream page) the file does nothing', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing, false);
  assert.equal(Object.keys(f.listeners).length, 0);
  assert.equal(page.doc.head.appended.length, 0);
  assert.equal(page.doc.documentElement.classList.contains('is-fork-tv'), false);
  assert.equal('HongguoForkControlsIdleMs' in f.context, false);
  assert.equal(f.bridge(19), 'app');
  assert.equal(f.back(), 'app');
  assert.equal(page.doc.body.appended.length, 0);
  assert.equal('HongguoForkEpisodeSwitch' in f.context, false);
});
test('without the export the rail and 我的 are left exactly as index.html has them', () => {
  const page = railPage(), f = loadFork(page.doc, playing, false);
  const name = node => node.getAttribute('data-page') || node.className.split(' ')[0];
  assert.deepEqual(page.nav.children.map(name), ['recommend', 'search', 'rank', 'new', 'history', 'favorites', 'follows', 'support', 'apps']);
  assert.equal(page.bottom.parentNode, page.sidebar);
  assert.equal(page.doc.getElementById('fork-account-settings'), null);
  assert.equal(page.doc.getElementById('icon-fork-avatar'), null);
  assert.equal(page.doc.querySelector('.fork-me-band'), null);
  assert.equal(page.rows.search.label.textContent, '找剧');
  assert.equal(f.observers.length, 0);
});
