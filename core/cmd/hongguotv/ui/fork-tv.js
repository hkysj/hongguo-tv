/* Personal fork: remote-control fixes measured on a real TV.
 *
 * Loaded after app.js. It edits none of the app's logic and does nothing at all
 * unless app.js exported window.HongguoTV.fork, the small addition made for this
 * file. Five things live here:
 *  - a few key presses are answered before the app sees them. Keys from the Android
 *    shell reach the page through two doors, up/down through the HongguoTV.remoteKey
 *    bridge and the rest as DOM key events, so both are watched; the back key comes
 *    through HongguoTV.requestBack;
 *  - the 找剧 page no longer opens with the TV keyboard up: focus is led to the
 *    first poster instead of the search box;
 *  - fullscreen playback behaves the way TV apps do: back folds away the controls
 *    before it leaves fullscreen, and switching episodes shows which one;
 *  - the menu rail is laid out the way Tencent Video TV lays it out: 我的 on top
 *    with the app's icon for an avatar, 搜索 and 历史 under it, a rule, then the
 *    channels, 继续观看 last. 设置 no longer has a row of its own; it is a button
 *    in the top corner of 我的. The cursor selects in the rail as it does there: the
 *    row up or down moves it to is opened at once, and only the page beside it waits
 *    for OK. Focus that no key put on a row opens nothing, so the start page is the
 *    one the settings name;
 *  - a stylesheet: posters before search suggestions, no 打赏 / 应用 entries, and
 *    榜单雷达 tables that fit the screen with their head in place while the rows
 *    scroll.
 */
(function (root) {
  'use strict';

  var api = root.HongguoTV && root.HongguoTV.fork;
  if (!api) return;

  // app.js folds the playback controls away after this many idle milliseconds.
  root.HongguoForkControlsIdleMs = 10000;

  var BRIDGE_KEYS = { 19: 'up', 20: 'down', 21: 'left', 22: 'right' };
  var DOM_KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  // Escape and Backspace are what a keyboard sends for the remote's back key.
  var DOM_BACK_KEYS = { 8: true, 27: true };
  var CONTROLS_BELOW_ACTIONS = ['danmaku', 'send-danmaku', 'fullscreen'];
  // The rail is 120px wide, with rows 38px tall and 17px labels. The owner found the
  // first rows, 44px with 21px labels, too large on the TV next to Tencent Video TV,
  // whose rail was measured off a screenshot of the same TV: labels about 14px, rows
  // 38px apart, text starting 32px from the left. The "仅图标" setting keeps
  // upstream's own 104px rail, so every rule for the wider one is scoped to the
  // expanded mode.
  var RAIL = 'html.is-fork-tv .app-shell:not(.sidebar-icons) ';
  var FORK_CSS = [
    '/* Personal fork: posters first on 找剧; the suggestions stay one stop away through the search box. */',
    '.is-fork-tv #search-discovery { display: none !important; }',
    '/* Personal fork: 打赏 and 应用 are not part of this build. */',
    '.is-fork-tv .side-item[data-page="support"], .is-fork-tv .side-item[data-page="apps"], .is-fork-tv .diagnostic-support { display: none !important; }',
    '/* Personal fork: the rail the way Tencent Video TV lays it out. 设置 has no row (it is reached from 我的), and the brand gives way to the avatar. */',
    'html.is-fork-tv .side-item[data-page="settings"], html.is-fork-tv .brand { display: none !important; }',
    'html.is-fork-tv .side-nav { position: relative; }',
    'html.is-fork-tv .fork-rail-divider { height: 1px; margin: 6px 12px; background: #3a3b45; }',
    'html.is-fork-tv .fork-rail-notice { position: absolute; top: 14px; right: 8px; margin: 0; }',
    '/* Personal fork: 120px of rail. The first row stands 26px below the top of the screen; the owner found 12px too close. */',
    RAIL + '.sidebar { flex-basis: 120px; padding-top: 20px; padding-right: 6px; padding-bottom: 10px; padding-left: 6px; }',
    RAIL + '.main-surface { width: calc(100% - 120px); }',
    // The nav scrolls on its own, so it cuts off whatever sticks out of it: without
    // padding above the rows, the top of a focused first row's white ring was cut flat.
    RAIL + '.side-nav { margin-top: 0; padding: 6px 4px; gap: 0; }',
    RAIL + '.side-item { gap: 0; height: 38px; min-height: 38px; padding-left: 22px; padding-right: 6px; border-radius: 19px; font-size: 17px; }',
    RAIL + '.side-nav > .side-item + .side-item { margin-top: 6px; }',
    // In this rail the row the cursor rests on is the page that is showing, so it wears
    // the app's selected look and not the ring: upstream paints the ring over the
    // selected look (app.css has the focused rule last), which is right only where OK
    // is what opens a row. The two colours are upstream's own.
    RAIL + '.side-nav > .side-item.is-active.is-focused, ' + RAIL + '.side-nav > .side-item.is-active:focus:not(.pointer-focus-muted) { color: #f35d7b; background: rgba(243,93,123,.22); box-shadow: none; transform: none; }',
    RAIL + '.side-icon { display: none; }',
    // Older WebViews (the TV among them) space flex children with margins instead of gap.
    RAIL + '.side-item > * + * { margin-left: 0; }',
    // The avatar stands a little taller than the text does, as Tencent Video TV's does; with it the row has as much room on the right as on the left.
    RAIL + '.side-nav > .fork-rail-me > .side-icon { display: inline-block; flex: 0 0 22px; width: 22px; height: 22px; margin-right: 8px; }',
    RAIL + '.side-nav > .fork-rail-iconed > .side-icon { display: inline-block; flex: 0 0 20px; width: 20px; height: 20px; margin-right: 8px; color: #a9aab5; }',
    RAIL + '.side-nav > .fork-rail-divider { margin: 8px 14px 10px 22px; }',
    RAIL + '.side-item > .side-notification-dot { margin-left: auto; }',
    RAIL + '.side-nav > .fork-rail-notice { top: 41px; right: 12px; }',
    // 继续观看 stays the last thing in the rail, with nothing under it. With the block
    // that sat below it gone and the card's own frame dropped, the cover is nearly as
    // large as the picture has it: the rows above leave it its place at the bottom.
    RAIL + '.watching-return-wrap { margin-top: 4px; padding-top: 6px; }',
    RAIL + '.watching-return { justify-content: center; padding: 0; border: 0; border-radius: 9px; background: none; }',
    RAIL + '.watching-return:focus:not(.pointer-focus-muted), ' + RAIL + '.watching-return.is-focused { background: none; }',
    RAIL + '.watching-return-poster { flex: 0 0 66px; width: 66px; height: 90px; border-radius: 9px; }',
    RAIL + '.watching-return-play { right: 5px; bottom: 5px; width: 24px; height: 24px; }',
    RAIL + '.watching-return-play svg { width: 15px; height: 15px; }',
    RAIL + '.watching-return-copy { flex: 0 0 1px; margin-left: 0; white-space: nowrap; overflow: hidden; opacity: 0; }',
    // 榜单雷达: upstream keeps the rows at least 860px wide and lets a finger scroll the
    // table sideways below 1200px. On a remote, right does nothing inside the table and left
    // leaves it, so 评分 and 在榜 could never be reached. Here every column fits the screen.
    '/* Personal fork: 榜单雷达 fits the screen instead of scrolling sideways. */',
    'html.is-fork-tv .radar-table { overflow: visible; }',
    'html.is-fork-tv .radar-table .radar-table-head, html.is-fork-tv .radar-table .radar-row { min-width: 0; column-gap: 10px; padding-left: 12px; padding-right: 12px; }',
    // The TV's WebView spaces grid children with margins on top of the gap (compat.js), which
    // makes every gap 26px instead of 13px.
    'html.is-fork-tv.legacy-flex-gap .radar-table-head > :nth-child(n+2), html.is-fork-tv.legacy-flex-gap .radar-row > :nth-child(n+2) { margin-left: 0; }',
    'html.is-fork-tv .radar-official-table .radar-table-head, html.is-fork-tv .radar-official-table .radar-row { grid-template-columns: 40px 60px minmax(0, 1fr) 40px 72px 76px 76px 48px 52px; }',
    'html.is-fork-tv .radar-growth-table .radar-table-head, html.is-fork-tv .radar-growth-table .radar-row { grid-template-columns: 40px minmax(0, 1fr) 40px 72px 76px 72px 76px 88px; }',
    // 100 rows scroll under a head that stays put, so the columns keep their names. The
    // head stops below the page's 12px top padding; the strip above it is painted over
    // in the page's own colour so no row shows through there.
    '/* Personal fork: the head of 榜单雷达 stays on top while the rows scroll. */',
    'html.is-fork-tv .radar-table-head { position: sticky; top: 0; z-index: 3; border-radius: 9px 9px 0 0; }',
    'html.is-fork-tv .radar-table-head::before { content: \'\'; position: absolute; left: 0; right: 0; top: -12px; height: 12px; background: #111217; }',
    // 切集: app.js names the target episode only in its loading box, which stays hidden
    // for a prefetched episode. The number is put on screen here instead.
    '/* Personal fork: switching episodes shows the episode; notices are sized for a TV. */',
    'html.is-fork-tv .fork-episode-toast { position: fixed; z-index: 60; left: 50%; top: 15%; transform: translateX(-50%); padding: 12px 34px; color: #fff; background: rgba(0,0,0,.62); border-radius: 14px; font-size: 30px; font-weight: 700; letter-spacing: .04em; white-space: nowrap; opacity: 0; pointer-events: none; transition: opacity .25s; }',
    'html.is-fork-tv .fork-episode-toast.is-shown { opacity: 1; }',
    'html.is-fork-tv .notice { padding: 10px 16px; font-size: 18px; opacity: 1; }',
    // 设置: a button in the top corner of 我的, looking like the page's own buttons. The
    // page is taller than a TV screen already, so anything put at the bottom of a card
    // would start out of sight. It holds its corner while the page scrolls (logged out,
    // the page is nearly twice the screen). A sticking element stops at the top of the
    // page's content, below its padding; the strip above the button is painted over in
    // the page's colour so nothing scrolls past there.
    '/* Personal fork: 设置 is reached from 我的. */',
    'html.is-fork-tv .fork-account-settings { position: sticky; top: 0; float: right; margin: 0 0 0 18px; padding: .9rem 1.3rem; font: inherit; font-size: 1.15rem; line-height: 1.6; color: #fff; border: 2px solid transparent; border-radius: .6rem; background: #333340; cursor: pointer; }',
    'html.is-fork-tv .fork-account-settings::before { content: \'\'; position: absolute; left: -18px; right: 0; top: -24px; height: 24px; background: #111217; }',
    'html.is-fork-tv .fork-account-settings:focus:not(.pointer-focus-muted), html.is-fork-tv .fork-account-settings.is-focused { outline: none; border-color: #fff; background: #484856; box-shadow: 0 0 0 3px rgba(255,255,255,.25); }'
  ].join('\n');

  function shown(element) {
    return !!element && !element.disabled && !element.classList.contains('is-hidden') && element.getClientRects().length > 0;
  }
  function shownIn(selector) {
    return Array.prototype.filter.call(document.querySelectorAll(selector), shown);
  }
  function bottomMost(list) {
    return list.sort(function (a, b) { return a.getBoundingClientRect().top - b.getBoundingClientRect().top; })[list.length - 1] || null;
  }
  // 评论, the lowest of 点赞 / 收藏 / 评论 beside the video.
  function commentButton() {
    return bottomMost(shownIn('.right-actions .round-action'));
  }
  function text(key, params, fallback) {
    var i18n = root.HongguoI18n;
    var value = i18n && typeof i18n.t === 'function' ? i18n.t(key, params, fallback) : fallback;
    return String(value).replace(/\{(\w+)\}/g, function (match, name) { return params && params[name] !== undefined ? params[name] : match; });
  }

  // The app's own focus machine never leaves the control bar for the column on the
  // right: up from its last three buttons goes to the progress bar, right from its
  // last button and left from its first one go nowhere. Returns true when the key was
  // answered here and must not reach the app.
  function answerKey(key) {
    pendingSearchEntry = false;
    if (answerAccountKey(key)) return true;
    var state = api.state();
    if (!state.playbackPage || state.modal) return false;
    var current = document.activeElement;
    if (!current || !current.classList.contains('control-button')) return false;
    var bar = shownIn('.playback-buttons .control-button');
    var index = bar.indexOf(current);
    if (index < 0) return false;
    var belowActions = key === 'up' && CONTROLS_BELOW_ACTIONS.indexOf(current.getAttribute('data-action')) >= 0;
    var atRightEnd = key === 'right' && index === bar.length - 1;
    // With the sidebar out of sight there is nothing to the left of the bar either.
    var atLeftEnd = key === 'left' && index === 0 && !shownIn('.sidebar .side-item').length;
    if (!belowActions && !atRightEnd && !atLeftEnd) return false;
    var comment = commentButton();
    if (!comment) return false;
    api.goFocus(comment);
    api.revealControls();
    return true;
  }

  // 全屏 playback: the app answers back by leaving fullscreen at once, even with the
  // control bar or the remains of a menu still on screen. On a TV, back first folds
  // away what is on screen; only a clean screen leaves fullscreen. Open panels are
  // left to the app, which closes them one at a time. Returns true when the key was
  // answered here and must not reach the app.
  function answerBack() {
    var state = api.state();
    if (!state.playbackPage || !state.cinema || state.modal || state.controlsHidden) return false;
    // The app's one-off introduction to the playback menu is dismissed by the app itself.
    var hint = document.getElementById('playback-menu-hint');
    if (hint && !hint.classList.contains('is-hidden')) return false;
    api.hideControls();
    return true;
  }

  // 侧边栏. Only existing buttons are moved, so the app's own click handlers and its
  // up/down order (it follows the document) come along by themselves.
  var SVG_NS = 'http://www.w3.org/2000/svg', XLINK_NS = 'http://www.w3.org/1999/xlink';
  var SEARCH_LABELS = { 'zh-TW': '搜尋', 'ja-JP': '検索' };
  function addAvatarSymbol() {
    var sprite = document.getElementById('icon-brand');
    sprite = sprite && sprite.parentNode;
    if (!sprite || document.getElementById('icon-fork-avatar')) return false;
    var symbol = document.createElementNS(SVG_NS, 'symbol');
    symbol.setAttribute('id', 'icon-fork-avatar');
    symbol.setAttribute('viewBox', '0 0 100 100');
    // The launcher's icon in this fork: a blue disc, a white ring with the leaf, and the play mark.
    [ ['circle', { cx: 50, cy: 50, r: 50, fill: '#2563EB' }],
      ['circle', { cx: 50, cy: 50, r: 33, fill: '#FFFFFF' }],
      ['path', { d: 'M51 18 C51 11 56 8 63 8 C63 14 58 19 51 18 Z', fill: '#FFFFFF' }],
      ['path', { d: 'M43 36 L43 64 L68 50 Z', fill: '#2563EB', stroke: '#2563EB', 'stroke-width': 4, 'stroke-linejoin': 'round' }]
    ].forEach(function (drawing) {
      var node = document.createElementNS(SVG_NS, drawing[0]), name;
      for (name in drawing[1]) node.setAttribute(name, drawing[1][name]);
      symbol.appendChild(node);
    });
    sprite.appendChild(symbol);
    return true;
  }
  function searchLabel() {
    var i18n = root.HongguoI18n;
    return SEARCH_LABELS[i18n && typeof i18n.locale === 'function' ? String(i18n.locale()) : ''] || '搜索';
  }
  function buildRail() {
    var sidebar = document.querySelector('.sidebar'), nav = document.getElementById('side-nav');
    if (!sidebar || !nav) return null;
    function item(page) { return nav.querySelector('.side-item[data-page="' + page + '"]') || sidebar.querySelector('.side-item[data-page="' + page + '"]'); }
    var account = item('account'), settings = item('settings'), search = item('search'), history = item('history');
    if (!account || !settings || !search || !history) return null;
    account.classList.remove('side-item-secondary');
    account.classList.add('fork-rail-me');
    search.classList.add('fork-rail-iconed');
    history.classList.add('fork-rail-iconed');
    nav.insertBefore(account, nav.firstChild);
    nav.insertBefore(search, account.nextSibling);
    nav.insertBefore(history, search.nextSibling);
    // Whatever the app flags on 设置's own row (an unread notice) is flagged on 我的's.
    var notice = document.createElement('div');
    notice.className = 'side-notification-dot fork-rail-notice is-hidden';
    nav.insertBefore(notice, history.nextSibling);
    var rule = document.createElement('div');
    rule.className = 'fork-rail-divider';
    rule.setAttribute('aria-hidden', 'true');
    nav.insertBefore(rule, history.nextSibling);
    // 设置 goes last: while the settings are open, 我的 stands in as the active row, and
    // the app takes the first row marked active for "where the rail is".
    nav.appendChild(settings);
    // What is left of the block at the bottom once its two rows have moved (line breaks
    // between them are text nodes, so it is the elements that are counted).
    var bottom = sidebar.querySelector('.sidebar-bottom');
    if (bottom && !bottom.children.length) bottom.parentNode.removeChild(bottom);
    var use = account.querySelector('use');
    if (use && addAvatarSymbol()) {
      use.setAttribute('href', '#icon-fork-avatar');
      use.setAttributeNS(XLINK_NS, 'xlink:href', '#icon-fork-avatar');
    }
    // 找剧 is the search page; the rail calls it 搜索, the way Tencent Video does. The
    // app re-translates anything marked data-i18n, so the mark comes off and the
    // language switch below keeps the word right.
    var label = search.querySelector('[data-i18n]');
    if (label) label.removeAttribute('data-i18n');
    search.removeAttribute('data-i18n-aria-label');
    return { sidebar: sidebar, nav: nav, account: account, settings: settings, search: search, searchLabel: label, notice: notice };
  }
  // Calls back whenever the app changes an element's classes.
  function onClassChange(element, callback) {
    if (!element || typeof MutationObserver !== 'function') return;
    new MutationObserver(callback).observe(element, { attributes: true, attributeFilter: ['class'] });
  }
  var rail = buildRail();
  var settingsFromAccount = false;
  function renameSearch() {
    if (!rail) return;
    var word = searchLabel();
    if (rail.searchLabel) rail.searchLabel.textContent = word;
    rail.search.setAttribute('aria-label', word);
  }
  if (rail) {
    renameSearch();
    if (root.HongguoI18n && typeof root.HongguoI18n.onChange === 'function') root.HongguoI18n.onChange(function () { setTimeout(renameSearch, 0); });
    // 我的 stands in for 设置 while the settings are open. Only the mark is added here:
    // the app clears the mark from every row at once whenever it changes page, 我的
    // included, so clearing it here as well would wipe 我的 out right after returning to it.
    onClassChange(rail.settings, function () {
      if (rail.settings.classList.contains('is-active')) rail.account.classList.add('is-active');
      else settingsFromAccount = false;
    });
    function mirrorNotice() {
      var badge = document.getElementById('announcement-sidebar-badge');
      rail.notice.classList.toggle('is-hidden', !badge || badge.classList.contains('is-hidden'));
    }
    mirrorNotice();
    onClassChange(document.getElementById('announcement-sidebar-badge'), mirrorNotice);
  }
  // The cursor selects in the rail, the way it does in Tencent Video TV: up and down
  // go from row to row, and the row the cursor is moved to is opened then and there.
  // Only the page beside the rail shows a cursor of its own and waits for OK. The app
  // opens a page by the row's click, which also walks focus into that page; focus is put
  // back on the row, so the cursor stays in the rail until right or OK is pressed.
  // 继续观看 is not a page but the button that plays the last show, so nothing happens
  // while the cursor rests on it. It all happens inside the one focus event, so no
  // frame shows the cursor in the page on its way back to the row.
  // Only a key moves the cursor like this. The Android shell clears and grants its
  // WebView's focus whenever its window takes focus (MainActivity, grantWebViewFocus:
  // as soon as the page has loaded, and on coming back from another app), and this
  // WebView then focuses the page's first focusable element, which is 我的's row.
  // Taken for a move of the cursor, that opened 我的 over whatever page was showing,
  // the start page among them. Focus that no key put on a row opens nothing: the cursor
  // goes to the row of the page that is showing, where the app itself puts it at start.
  var railFollowing = false;
  // True only while up or down from the remote is being answered.
  var cursorByKey = false, cursorByKeyTimer = 0;
  function armCursor() {
    cursorByKey = true;
    clearTimeout(cursorByKeyTimer);
    // The app answers the key inside this very event, so the mark need outlive nothing
    // but that. It is dropped in its own turn: a focus no key asked for must not be
    // taken for the key's doing.
    cursorByKeyTimer = setTimeout(function () { cursorByKey = false; }, 30);
  }
  function followRow(row) {
    if (railFollowing || !rail || !inside(row, rail.nav) || !row.getAttribute('data-page')) return;
    // The app's own focus listener has run first and may have taken focus elsewhere.
    if (document.activeElement !== row) return;
    // Behind a panel the app takes focus back into the panel; the row is not opened then.
    if (api.state().modal) return;
    // The row whose page is already showing has nothing to open.
    if (row.classList.contains('is-active')) return;
    if (!cursorByKey) {
      // With no row marked active there is nowhere to send the cursor.
      var showing = document.querySelector('.side-item.is-active');
      if (showing) api.goFocus(showing);
      return;
    }
    railFollowing = true;
    // Opening 找剧 makes the app focus its search box, which brings the TV keyboard up
    // (see enterCatalogue below). Closed to focus while the page opens, it is passed
    // over; the box is reached later, on purpose, from the rail.
    var held = row === rail.search && searchInput && !searchInput.disabled;
    if (held) searchInput.disabled = true;
    try { row.click(); } finally {
      if (held) searchInput.disabled = false;
      railFollowing = false;
      api.goFocus(row);
    }
  }

  // 我的: 设置 is a button in the page's top corner. It is reached from the top of
  // the cloud-sync card (up or right from 立即同步 / 合并登录前记录) and, when nobody is
  // logged in and that card has nothing to take focus, from the right end of a row in
  // the account card. The app moves by hand between those two cards (app.js, the
  // "accountInputs" and "accountActions" zones); the row test here is its moveGrid's.
  // The button deliberately has none of the app's own classes: entering 我的, the app
  // focuses the page's first .account-action, and while an account request runs it
  // disables every one of them; neither is for this button. Its look is copied in the
  // stylesheet, and its keys are answered below.
  var ACCOUNT_ROWS = '#account-login-methods .account-action, #account-qr-panel .account-action, #account-login-form .account-input, #account-login-form .account-action, #account-mfa .account-action, #account-profile .account-action';
  var settingsButton = null, settingsFrom = null, settingsBy = '';
  var accountPage = document.getElementById('account-page');
  if (rail && accountPage) {
    settingsButton = document.createElement('button');
    settingsButton.type = 'button';
    settingsButton.id = 'fork-account-settings';
    settingsButton.className = 'fork-account-settings';
    settingsButton.setAttribute('data-focus', 'fork-account-settings');
    settingsButton.textContent = text('nav.settings', null, '设置') + ' ›';
    settingsButton.addEventListener('click', function () {
      settingsFromAccount = true;
      rail.settings.click();
    });
    // First in the page, where the stylesheet floats it into the top right corner.
    accountPage.insertBefore(settingsButton, accountPage.firstChild);
  }
  function centre(element) { var r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function inside(element, ancestor) {
    for (var node = element; node; node = node.parentNode) if (node === ancestor) return true;
    return false;
  }
  function answerAccountKey(key) {
    if (!settingsButton) return false;
    var state = api.state();
    if (state.mode !== 'account' || state.modal) return false;
    var current = document.activeElement, from;
    // Focus stays on the rail's own row until the account has loaded; its keys are the app's.
    if (!current || !inside(current, accountPage)) return false;
    // The numeric keypad and the country list take their own keys.
    if (current && typeof current.className === 'string' && /account-keypad|account-country/.test(current.className)) return false;
    var column = shownIn('#account-sync, #account-import-history');
    if (current === settingsButton) {
      from = settingsFrom && shown(settingsFrom) ? settingsFrom : null;
      if (key === 'down') { api.goFocus(from || column[column.length - 1] || shownIn(ACCOUNT_ROWS)[0] || null); return true; }
      if (key === 'left') { api.goFocus(settingsBy === 'right' && from ? from : rail.account); return true; }
      if (key === 'up') { api.goFocus(rail.account); return true; }
      return key === 'right';
    }
    if (key !== 'up' && key !== 'right') return false;
    var here = centre(current), rowEnd = true;
    if (current.id === 'account-sync' || current.id === 'account-import-history') {
      // Up from 合并登录前记录 keeps going to 立即同步, as the app has it.
      if (key === 'up' && current.id === 'account-import-history') return false;
    } else {
      // Logged out: only from the end of a row, where the app has nowhere to go.
      if (key !== 'right' || column.length) return false;
      rowEnd = shownIn(ACCOUNT_ROWS).every(function (node) { var there = centre(node); return Math.abs(there.y - here.y) > 16 || there.x - here.x <= 8; });
      if (!rowEnd) return false;
    }
    settingsFrom = current; settingsBy = key;
    api.goFocus(settingsButton);
    return true;
  }
  // Back from 设置 returns to 我的 when 我的 is where it was opened; the app would
  // only put focus on the rail.
  function backFromSettings() {
    var state = api.state();
    if (!settingsButton || !settingsFromAccount || state.mode !== 'settings' || state.modal) return false;
    settingsFromAccount = false;
    rail.account.click();
    api.goFocus(settingsButton);
    return true;
  }

  var appRemoteKey = root.HongguoTV.remoteKey;
  if (typeof appRemoteKey === 'function') {
    root.HongguoTV.remoteKey = function (keyCode, repeat) {
      var key = BRIDGE_KEYS[keyCode];
      if (key && answerKey(key)) return true;
      // Up and down are the keys that take the cursor from row to row in the rail, and
      // the app moves it while it answers the key here.
      cursorByKey = key === 'up' || key === 'down';
      try { return appRemoteKey.apply(this, arguments); } finally { cursorByKey = false; }
    };
  }
  var appRequestBack = root.HongguoTV.requestBack;
  if (typeof appRequestBack === 'function') {
    root.HongguoTV.requestBack = function () {
      if (answerBack() || backFromSettings()) return true;
      return appRequestBack.apply(this, arguments);
    };
  }
  root.addEventListener('keydown', function (event) {
    var key = DOM_KEYS[event.keyCode];
    // A keyboard's up and down move the cursor in the rail as the remote's do.
    if (key === 'up' || key === 'down') armCursor();
    var answered = key ? answerKey(key) : DOM_BACK_KEYS[event.keyCode] ? answerBack() || backFromSettings() : false;
    if (answered) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // 切集: app.js calls this with the episode it is switching to and the season's count.
  var episodeToast = document.createElement('div');
  episodeToast.className = 'fork-episode-toast';
  document.body.appendChild(episodeToast);
  var episodeToastTimer = 0;
  root.HongguoForkEpisodeSwitch = function (episode, total) {
    episodeToast.textContent = text('content.episodeNumber', { episode: episode }, '第{episode}集') +
      (total > 0 ? ' · ' + text('ui.totalEpisodes', { count: total }, '共{count}集') : '');
    episodeToast.classList.add('is-shown');
    clearTimeout(episodeToastTimer);
    episodeToastTimer = setTimeout(function () { episodeToast.classList.remove('is-shown'); }, 2600);
  };

  var searchInput = document.getElementById('search-input');
  var searchResults = document.getElementById('search-results');
  var pendingSearchEntry = false;
  var resultsWatcher = null;

  // 榜单雷达: the head of the table stays on top while the page scrolls (stylesheet below),
  // so a row that the app scrolls to the top edge would sit underneath it. This WebView
  // has no scroll-margin, so the row is moved out from under the head once the app is done.
  function keepRowBelowHead(row) {
    if (document.activeElement !== row) return;
    var head = row.parentNode && row.parentNode.previousElementSibling;
    var page = document.getElementById('rank-page');
    if (!head || !head.classList.contains('radar-table-head') || !page) return;
    var covered = head.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
    if (covered > 0) page.scrollTop -= covered;
  }

  // Not a capturing listener. The app's own focus listener (app.js) has run by then and
  // painted the element it was given, so what is done about a rail row here is the last
  // word on where the cursor rests.
  root.addEventListener('focusin', function (event) {
    var target = event.target;
    if (!target || !target.classList) return;
    // The row the cursor has arrived on in the rail.
    if (target.classList.contains('side-item')) followRow(target);
    if (target.classList.contains('radar-row')) {
      setTimeout(function () { keepRowBelowHead(target); }, 0);
      return;
    }
    if (target !== searchInput) return;
    var from = event.relatedTarget;
    // Entering 找剧 from the sidebar parks focus in the search box (app.js
    // firstContentFocus), which brings the TV keyboard up. Walked up to on purpose,
    // the box is reached from the filters or the results below it.
    if (!from || !from.classList || !from.classList.contains('side-item')) return;
    pendingSearchEntry = true;
    setTimeout(enterCatalogue, 0);
  });

  function enterCatalogue() {
    if (!pendingSearchEntry) return;
    var card = shownIn('#search-results .search-result-card')[0] || null;
    if (!card) {
      // Still loading: go on as soon as the first poster has been rendered.
      if (!resultsWatcher && searchResults && typeof MutationObserver === 'function') {
        resultsWatcher = new MutationObserver(enterCatalogue);
        resultsWatcher.observe(searchResults, { childList: true });
      }
      return;
    }
    pendingSearchEntry = false;
    if (api.state().mode === 'search') api.goFocus(card);
  }

  document.documentElement.classList.add('is-fork-tv');
  var style = document.createElement('style');
  style.textContent = FORK_CSS;
  document.head.appendChild(style);
}(this));
