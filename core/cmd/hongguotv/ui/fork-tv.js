/* Personal fork: remote-control fixes measured on a real TV.
 *
 * Loaded after app.js. It edits none of the app's logic and does nothing at all
 * unless app.js exported window.HongguoTV.fork, the small addition made for this
 * file. Three things live here:
 *  - a few key presses are answered before the app sees them. Keys from the Android
 *    shell reach the page through two doors, up/down through the HongguoTV.remoteKey
 *    bridge and the rest as DOM key events, so both are watched;
 *  - the 找剧 page no longer opens with the TV keyboard up: focus is led to the
 *    first poster instead of the search box;
 *  - a stylesheet: posters before search suggestions, a narrow menu rail instead
 *    of the 200px sidebar, and no 打赏 / 应用 entries.
 */
(function (root) {
  'use strict';

  var api = root.HongguoTV && root.HongguoTV.fork;
  if (!api) return;

  // app.js folds the playback controls away after this many idle milliseconds.
  root.HongguoForkControlsIdleMs = 10000;

  var BRIDGE_KEYS = { 19: 'up', 20: 'down', 21: 'left', 22: 'right', 23: 'ok' };
  var DOM_KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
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
    RAIL + '.watching-return-copy { flex: 0 0 1px; margin-left: 0; white-space: nowrap; overflow: hidden; opacity: 0; }'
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

  var appRemoteKey = root.HongguoTV.remoteKey;
  if (typeof appRemoteKey === 'function') {
    root.HongguoTV.remoteKey = function (keyCode, repeat) {
      var key = BRIDGE_KEYS[keyCode];
      if (key && answerKey(key)) return true;
      return appRemoteKey.apply(this, arguments);
    };
  }
  root.addEventListener('keydown', function (event) {
    var key = DOM_KEYS[event.keyCode];
    if (key && answerKey(key)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  var searchInput = document.getElementById('search-input');
  var searchResults = document.getElementById('search-results');
  var pendingSearchEntry = false;
  var resultsWatcher = null;

  root.addEventListener('focusin', function (event) {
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
