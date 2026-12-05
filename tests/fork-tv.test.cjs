const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(require.resolve(path), 'utf8');
const source = read('../core/cmd/hongguotv/ui/fork-tv.js');
const app = read('../core/cmd/hongguotv/ui/app.js');
const html = read('../core/cmd/hongguotv/ui/index.html');

// A page with just enough of index.html for fork-tv.js: the playback control bar,
// the action column beside the video and the 找剧 page.
function fakeDocument() {
  const doc = { elements: [], activeElement: null };
  doc.documentElement = element(doc, { tagName: 'HTML', className: '' });
  doc.head = element(doc, { tagName: 'HEAD', className: '' });
  doc.querySelectorAll = selector => doc.elements.filter(el => matches(el, selector));
  doc.getElementById = id => doc.elements.find(el => el.id === id) || null;
  doc.createElement = tagName => element(doc, { tagName });
  return doc;
}
function element(doc, options) {
  const classes = new Set((options.className || '').split(/\s+/).filter(Boolean));
  const el = {
    parentNode: options.parent || null, children: [], tagName: options.tagName || 'BUTTON', id: options.id || '',
    disabled: false, hidden: !!options.hidden, textContent: '', appended: [],
    rect: { top: options.top || 0, left: 0, width: 100, height: 40 },
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    getAttribute: name => options.attributes && options.attributes[name] !== undefined ? options.attributes[name] : null,
    getClientRects() { return el.hidden ? [] : [el.rect]; },
    getBoundingClientRect() { return el.rect; },
    focus() { doc.activeElement = el; },
    appendChild(child) { el.appended.push(child); return child; }
  };
  if (el.parentNode) el.parentNode.children.push(el);
  doc.elements.push(el);
  return el;
}
function matchesOne(el, token) {
  if (token[0] === '#') return el.id === token.slice(1);
  if (token[0] === '.') return token.slice(1).split('.').every(name => el.classList.contains(name));
  return el.tagName === token.toUpperCase();
}
function matches(el, selector) {
  const tokens = selector.trim().split(/\s+/);
  if (!matchesOne(el, tokens.pop())) return false;
  let node = el.parentNode;
  for (const token of tokens.reverse()) {
    while (node && !matchesOne(node, token)) node = node.parentNode;
    if (!node) return false;
    node = node.parentNode;
  }
  return true;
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
// Runs fork-tv.js against a fake window and returns what it did.
function loadFork(doc, state, exported = true) {
  const calls = [], listeners = {}, observers = [];
  const fork = exported && {
    goFocus: target => { calls.push(['goFocus', target]); target.focus(); },
    revealControls: () => calls.push(['revealControls']),
    state: () => state
  };
  const context = vm.createContext({
    HongguoTV: { remoteKey: (code, repeat) => { calls.push(['app', code, repeat]); return 'app'; }, fork },
    document: doc,
    setTimeout: (fn, ms) => { calls.push(['timeout', ms]); fn(); return 1; },
    MutationObserver: class { constructor(callback) { this.callback = callback; observers.push(this); } observe(target, options) { calls.push(['observe', options]); } },
    addEventListener: (type, fn, capture) => { listeners[type] = { fn, capture }; }
  });
  vm.runInContext(source, context);
  const bridge = (code, repeat) => context.HongguoTV.remoteKey(code, repeat);
  const keydown = keyCode => {
    const event = { keyCode, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    listeners.keydown.fn(event);
    return event;
  };
  return { context, calls, listeners, observers, bridge, keydown, did: name => calls.filter(call => call[0] === name) };
}
const playing = { mode: 'player', playbackPage: true, modal: false };
const finding = { mode: 'search', playbackPage: false, modal: false };

// The fork edits three places in upstream files. These pin the contract between them.
test('index.html loads fork-tv.js after app.js', () => {
  assert.ok(html.indexOf('src="/app.js"') < html.indexOf('src="/fork-tv.js"'));
});
test('app.js exports what fork-tv.js needs and keeps its four-second default', () => {
  assert.match(app, /fork: \{\s*goFocus: goFocus,\s*revealControls: revealControls,\s*state: function \(\) \{/);
  const schedule = app.slice(app.indexOf('  function scheduleControlsHide('), app.indexOf('  function revealControls('));
  assert.match(schedule, /hideControls\(\); \}, \(typeof window !== 'undefined' && window\.HongguoForkControlsIdleMs\) \|\| 4000\);/);
});
test('the markup fork-tv.js relies on is still what index.html and app.js produce', () => {
  for (const text of ['class="right-actions"', 'class="playback-buttons"', 'class="playback-utility-group"', 'class="control-button progress-track"',
    'id="search-results"', 'id="search-input"', 'id="search-discovery"', 'class="sidebar"', 'class="side-item', 'data-page="support"', 'data-page="apps"',
    'class="diagnostic-support"', 'class="watching-return-copy"', 'sidebar-display-action', 'class="side-item is-active" data-page="recommend"']) {
    assert.ok(html.includes(text), text);
  }
  for (const name of ['pause', 'episodes', 'quality', 'speed', 'volume', 'diagnostics', 'danmaku', 'send-danmaku', 'fullscreen']) assert.ok(html.includes('data-action="' + name + '"'), name);
  for (const name of ['like', 'favorite', 'comment']) assert.ok(html.includes('class="round-action" data-action="' + name + '"'), name);
  assert.ok(app.includes('search-result-card'));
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
  assert.equal(f.listeners.focusin.capture, true);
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

test('the fork stylesheet hides what the owner asked to drop and narrows the menu rail', () => {
  const page = playbackPage(), f = loadFork(page.doc, playing);
  assert.equal(page.doc.documentElement.classList.contains('is-fork-tv'), true);
  assert.equal(f.context.HongguoForkControlsIdleMs, 10000);
  const css = page.doc.head.appended[0].textContent;
  for (const rule of [
    '.is-fork-tv #search-discovery { display: none !important; }',
    '.is-fork-tv .side-item[data-page="support"], .is-fork-tv .side-item[data-page="apps"], .is-fork-tv .diagnostic-support { display: none !important; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .sidebar { flex-basis: 108px; padding-left: 6px; padding-right: 6px; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .main-surface { width: calc(100% - 108px); }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-icon { display: none; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .side-item > .side-notification-dot { margin-left: auto; }',
    'html.is-fork-tv .app-shell:not(.sidebar-icons) .watching-return-copy { flex: 0 0 1px; margin-left: 0; white-space: nowrap; overflow: hidden; opacity: 0; }'
  ]) assert.ok(css.includes(rule), rule);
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
});
