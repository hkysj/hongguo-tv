/* Personal fork: remote-control fixes measured on a real TV.
 *
 * Loaded after app.js. It edits none of the app's logic and does nothing at all
 * unless app.js exported window.HongguoTV.fork, the small addition made for this
 * file. Four things live here:
 *  - a few key presses are answered before the app sees them. Keys from the Android
 *    shell reach the page through two doors, up/down through the HongguoTV.remoteKey
 *    bridge and the rest as DOM key events, so both are watched; the back key comes
 *    through HongguoTV.requestBack;
 *  - the 找剧 page no longer opens with the TV keyboard up: focus is led to the
 *    first poster instead of the search box;
 *  - fullscreen playback behaves the way TV apps do: back folds away the controls
 *    before it leaves fullscreen, and switching episodes shows which one;
 *  - a stylesheet: posters before search suggestions, a narrow menu rail instead
 *    of the 200px sidebar, no 打赏 / 应用 entries, and 榜单雷达 tables that fit
 *    the screen with their head in place while the rows scroll.
 */
(function (root) {
  'use strict';

  var api = root.HongguoTV && root.HongguoTV.fork;
  if (!api) return;

  // app.js folds the playback controls away after this many idle milliseconds.
  root.HongguoForkControlsIdleMs = 10000;

  var BRIDGE_KEYS = { 19: 'up', 20: 'down', 21: 'left', 22: 'right', 23: 'ok' };
  var DOM_KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  // Escape and Backspace are what a keyboard sends for the remote's back key.
  var DOM_BACK_KEYS = { 8: true, 27: true };
  var CONTROLS_BELOW_ACTIONS = ['danmaku', 'send-danmaku', 'fullscreen'];
  // The rail is 108px instead of upstream's 200px: labels without icons, the way TV apps
  // lay out a main menu. The "仅图标" setting keeps upstream's own 104px rail, so every
  // rule here is scoped to the expanded mode.
  var RAIL = 'html.is-fork-tv .app-shell:not(.sidebar-icons) ';
  var FORK_CSS = [
    '/* Personal fork: posters first on 找剧; the suggestions stay one stop away through the search box. */',
    '.is-fork-tv #search-discovery { display: none !important; }',
    '/* Personal fork: 打赏 and 应用 are not part of this build. */',
    '.is-fork-tv .side-item[data-page="support"], .is-fork-tv .side-item[data-page="apps"], .is-fork-tv .diagnostic-support { display: none !important; }',
    '/* Personal fork: a narrow rail of labels for the main menu. */',
    RAIL + '.sidebar { flex-basis: 108px; padding-left: 6px; padding-right: 6px; }',
    RAIL + '.main-surface { width: calc(100% - 108px); }',
    RAIL + '.brand { justify-content: center; gap: 0; padding: 0; letter-spacing: 0; }',
    RAIL + '.brand-mark { display: none; }',
    RAIL + '.side-nav { padding-left: 4px; padding-right: 4px; }',
    RAIL + '.side-item { gap: 0; padding-left: 10px; padding-right: 6px; }',
    RAIL + '.side-icon { display: none; }',
    // Older WebViews (the TV among them) space flex children with margins instead of gap.
    RAIL + '.brand > * + *, ' + RAIL + '.side-item > * + * { margin-left: 0; }',
    RAIL + '.side-item > .side-notification-dot { margin-left: auto; }',
    '/* 继续观看 keeps its poster. The title is clipped to a hair, which is what makes app.js show its tooltip on focus. */',
    RAIL + '.watching-return { justify-content: center; padding: 7px; }',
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
    'html.is-fork-tv .notice { padding: 10px 16px; font-size: 18px; opacity: 1; }'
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

  // The app's own focus machine never leaves the control bar for the column on the
  // right: up from its last three buttons goes to the progress bar, right from its
  // last button and left from its first one go nowhere. Returns true when the key was
  // answered here and must not reach the app.
  function answerKey(key) {
    pendingSearchEntry = false;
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

  var appRemoteKey = root.HongguoTV.remoteKey;
  if (typeof appRemoteKey === 'function') {
    root.HongguoTV.remoteKey = function (keyCode, repeat) {
      var key = BRIDGE_KEYS[keyCode];
      if (key && answerKey(key)) return true;
      return appRemoteKey.apply(this, arguments);
    };
  }
  var appRequestBack = root.HongguoTV.requestBack;
  if (typeof appRequestBack === 'function') {
    root.HongguoTV.requestBack = function () {
      if (answerBack()) return true;
      return appRequestBack.apply(this, arguments);
    };
  }
  root.addEventListener('keydown', function (event) {
    var key = DOM_KEYS[event.keyCode];
    var answered = key ? answerKey(key) : DOM_BACK_KEYS[event.keyCode] ? answerBack() : false;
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
  function episodeText(key, params, fallback) {
    var i18n = root.HongguoI18n;
    var text = i18n && typeof i18n.t === 'function' ? i18n.t(key, params, fallback) : fallback;
    return String(text).replace(/\{(\w+)\}/g, function (match, name) { return params && params[name] !== undefined ? params[name] : match; });
  }
  root.HongguoForkEpisodeSwitch = function (episode, total) {
    episodeToast.textContent = episodeText('content.episodeNumber', { episode: episode }, '第{episode}集') +
      (total > 0 ? ' · ' + episodeText('ui.totalEpisodes', { count: total }, '共{count}集') : '');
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

  root.addEventListener('focusin', function (event) {
    if (event.target.classList && event.target.classList.contains('radar-row')) {
      setTimeout(function () { keepRowBelowHead(event.target); }, 0);
      return;
    }
    if (event.target !== searchInput) return;
    var from = event.relatedTarget;
    // Entering 找剧 from the sidebar parks focus in the search box (app.js
    // firstContentFocus), which brings the TV keyboard up. Walked up to on purpose,
    // the box is reached from the filters or the results below it.
    if (!from || !from.classList || !from.classList.contains('side-item')) return;
    pendingSearchEntry = true;
    setTimeout(enterCatalogue, 0);
  }, true);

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
