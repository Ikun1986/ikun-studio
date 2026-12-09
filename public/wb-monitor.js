'use strict';
// 数据看板：抖音、小红书、B站、YouTube 作品数据。
(() => {
  Object.assign(IKUN_I18N, {
    wbMonitor: ['数据看板', 'Analytics'],
    wbMonitorGuide: ['在应用内登录各平台的创作者中心，打开作品管理页后会自动同步作品数据；YouTube 也可以用 Data API，B站可以填 UID 公开同步。数据只保存在本机，每小时保留一个快照用来画趋势。', 'Sign in to each creator center inside the app and open the content page; works sync automatically. YouTube can also use the Data API, Bilibili a public UID. Data stays on this PC, with hourly snapshots for trends.'],
    platform_douyin: ['抖音', 'Douyin'], platform_xiaohongshu: ['小红书', 'Xiaohongshu'], platform_bilibili: ['B站', 'Bilibili'], platform_youtube: ['YouTube', 'YouTube'],
    wbLoginSync: ['登录同步', 'Sign in & sync'], wbApiSync: ['API 同步', 'API sync'], wbSyncNow: ['立即同步', 'Sync now'], wbMonitorSettings: ['同步设置', 'Sync settings'],
    wbClearData: ['清除数据', 'Clear data'], wbClearConfirm: ['清除 {name} 的本地作品数据和快照？', 'Clear the local works and snapshots for {name}?'],
    wbNeverSynced: ['还没有同步', 'Not synced yet'], wbLastSync: ['{time} 同步', 'Synced {time}'], wbFollowers: ['粉丝', 'Followers'], wbWorks: ['作品', 'Works'],
    wbViews: ['播放', 'Views'], wbLikes: ['点赞', 'Likes'], wbComments: ['评论', 'Comments'], wbShares: ['分享', 'Shares'], wbFavorites: ['收藏', 'Saves'],
    wbDelta24: ['24 小时新增播放', 'Views, last 24h'], wbTrend: ['总播放走势（近 30 天）', 'Total views, last 30 days'], wbTrendEmpty: ['同步两次以上就能看到走势。', 'Sync at least twice to see a trend.'],
    wbAllPlatforms: ['全部平台', 'All platforms'], wbSearchWorks: ['搜索作品标题', 'Search titles'], wbSortRecent: ['最新发布', 'Newest'], wbSortViews: ['播放最多', 'Most views'],
    wbSortLikes: ['点赞最多', 'Most likes'], wbSortGrowth: ['24h 增长最快', 'Fastest 24h growth'], wbNoWorks: ['还没有作品数据。点平台卡片上的「登录同步」开始。', 'No data yet. Use “Sign in & sync” on a platform card.'],
    wbPublished: ['发布', 'Published'], wbDesktopOnly: ['登录同步需要在 IKUN Studio 桌面版中使用；浏览器里可以用 API 同步。', 'Sign-in sync needs the IKUN Studio desktop app; in a browser, use API sync.'],
    wbRebuildHost: ['当前桌面程序版本还不支持登录同步，请运行 build\\build-desktop.ps1 重新生成桌面程序。', 'This desktop build does not support sign-in sync yet; rebuild it with build\\build-desktop.ps1.'],
    wbLoginOpened: ['已打开 {name}。登录后进入作品管理页并翻页，数据会自动同步。', '{name} opened. Sign in, open the content list and page through it; data syncs automatically.'],
    wbCaptured: ['{name} 已同步 {count} 个作品', '{name}: {count} works synced'], wbSynced: ['已同步 {count} 个作品', '{count} works synced'],
    wbYoutubeKey: ['YouTube Data API Key', 'YouTube Data API key'], wbYoutubeChannel: ['频道（@handle 或 UC 开头的频道 ID）', 'Channel (@handle or UC… ID)'],
    wbYoutubeKeyHelp: ['在 Google Cloud 控制台启用 YouTube Data API v3 后创建 API Key。', 'Enable YouTube Data API v3 in Google Cloud and create an API key.'],
    wbBiliMid: ['B站 UID（个人空间网址里的数字）', 'Bilibili UID (the number in your space URL)'], wbKeepKey: ['已保存 ····{tail}，留空不修改', 'Saved ····{tail}; leave blank to keep'],
    wbLoginRisk: ['登录同步只读取你自己在创作者中心看到的数据，不会代你发布或修改内容。平台改版后可能需要更新应用。', 'Sign-in sync only reads what you can see in your creator center; it never posts or edits. Platform redesigns may need an app update.'],
    wbOpenWork: ['打开作品', 'Open work'], wbTableView: ['走势数据表', 'Trend data table']
  });

  const PLATFORMS = ['douyin', 'xiaohongshu', 'bilibili', 'youtube'];
  const API_SYNC = new Set(['youtube', 'bilibili']);
  const ui = { data: null, platform: '', query: '', sort: 'recent', watching: false };
  const trim = (v) => v.toFixed(1).replace(/\.0$/, '');
  const fmt = (n) => {
    const v = Number(n) || 0;
    const abs = Math.abs(v);
    if (locale === 'en-US') return abs >= 1e9 ? trim(v / 1e9) + 'B' : abs >= 1e6 ? trim(v / 1e6) + 'M' : abs >= 1e4 ? trim(v / 1e3) + 'K' : v.toLocaleString(locale);
    return abs >= 1e8 ? trim(v / 1e8) + '亿' : abs >= 1e4 ? trim(v / 1e4) + '万' : v.toLocaleString(locale);
  };
  const signed = (n) => (n > 0 ? '+' : '') + fmt(n);
  const desktop = () => Boolean(window.chrome?.webview);

  async function load() { ui.data = await api('/monitor'); }

  function works() {
    const q = ui.query.trim().toLocaleLowerCase(locale);
    const list = records(ui.data?.works).filter((w) => (!ui.platform || w.platform === ui.platform) && (!q || String(w.title || '').toLocaleLowerCase(locale).includes(q)));
    const key = { views: (w) => w.metrics.views || 0, likes: (w) => w.metrics.likes || 0, growth: (w) => w.delta?.views || 0, recent: (w) => Date.parse(w.publishedAt || w.updatedAt) || 0 }[ui.sort];
    return list.sort((a, b) => key(b) - key(a));
  }
  /** 把每个作品的快照按天取最后一个值并求和，得到总播放的每日序列。 */
  function trend(list) {
    const days = 30;
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const points = [];
    for (let i = days - 1; i >= 0; i--) {
      const limit = end.getTime() - i * 864e5;
      let total = 0;
      let any = false;
      for (const w of list) {
        const hit = [...(w.history || [])].reverse().find((p) => Date.parse(p.at) <= limit);
        if (hit) { total += hit.views || 0; any = true; }
      }
      points.push({ day: new Date(limit), value: any ? total : null });
    }
    return points.filter((p) => p.value !== null);
  }
  let chartPoints = [];
  function chart(points) {
    chartPoints = points;
    if (points.length < 2) return '<p class="hint mo-empty">' + h('wbTrendEmpty') + '</p>';
    return '<div class="mo-chart" id="moChart"></div>' +
      '<details class="mo-table"><summary>' + h('wbTableView') + '</summary><table><tbody>' + points.map((p) => '<tr><td>' + esc(p.day.toLocaleDateString(locale)) + '</td><td>' + esc(p.value.toLocaleString(locale)) + '</td></tr>').join('') + '</tbody></table></details>';
  }
  /** 按容器实际宽度绘制，文字保持真实字号。 */
  function drawChart(box) {
    const points = chartPoints;
    const W = Math.max(320, Math.round(box.clientWidth)), H = 200, L = 56, R = 14, T = 12, B = 26;
    const values = points.map((p) => p.value);
    let min = Math.min(...values), max = Math.max(...values);
    if (max === min) { max += 1; min = Math.max(0, min - 1); }
    const pad = (max - min) * 0.1;
    min = Math.max(0, min - pad); max += pad;
    const x = (i) => L + i * (W - L - R) / (points.length - 1);
    const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
    const line = points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.value).toFixed(1)).join(' ');
    const ticks = [0, 0.5, 1].map((f) => min + f * (max - min));
    const label = (d) => (d.getMonth() + 1) + '/' + d.getDate();
    const last = points.at(-1);
    box.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + h('wbTrend') + '">' +
      ticks.map((v) => '<line class="mo-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="mo-axis" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>').join('') +
      '<text class="mo-axis" x="' + L + '" y="' + (H - 6) + '">' + label(points[0].day) + '</text><text class="mo-axis" x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + label(last.day) + '</text>' +
      '<path class="mo-line" d="' + line + '"/><circle class="mo-end" cx="' + x(points.length - 1) + '" cy="' + y(last.value) + '" r="4"/>' +
      '<line class="mo-cross" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden"/><circle class="mo-dot" r="4" visibility="hidden"/>' +
      '<rect class="mo-hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (H - B) + '"/></svg><div class="mo-tip" hidden></div>';
    const hit = box.querySelector('.mo-hit'), cross = box.querySelector('.mo-cross'), dot = box.querySelector('.mo-dot'), tip = box.querySelector('.mo-tip');
    hit.addEventListener('pointermove', (event) => {
      const rect = box.getBoundingClientRect();
      const i = Math.max(0, Math.min(points.length - 1, Math.round((event.clientX - rect.left - L) / (W - L - R) * (points.length - 1))));
      const cx = x(i), cy = y(points[i].value);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = '<span>' + esc(points[i].day.toLocaleDateString(locale)) + '</span><strong>' + esc(points[i].value.toLocaleString(locale)) + '</strong>';
      tip.style.left = Math.min(W - 150, Math.max(0, cx + 12)) + 'px';
      tip.style.top = Math.max(0, cy - 48) + 'px';
    });
    hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); });
  }
  function spark(history) {
    const values = records(history).map((p) => p.views || 0);
    if (values.length < 2) return '';
    const min = Math.min(...values), max = Math.max(...values) || 1;
    const d = values.map((v, i) => (i ? 'L' : 'M') + (i * 60 / (values.length - 1)).toFixed(1) + ',' + (18 - (max === min ? 9 : (v - min) / (max - min) * 16)).toFixed(1)).join(' ');
    return '<svg class="mo-spark" viewBox="0 0 60 20" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  function card(id) {
    const p = ui.data.platforms[id];
    const acc = p.account || {};
    const sync = acc.lastSync ? t('wbLastSync', { time: dateTime(acc.lastSync, true) }) : t('wbNeverSynced');
    const loginOk = desktop() && desktopSettings.monitor;
    return '<article class="mo-card mo-' + id + (ui.platform === id ? ' on' : '') + '"><header>' + serviceIcon(id, t('platform_' + id).slice(0, 1), 'mo-logo') + '<div><strong>' + h('platform_' + id) + '</strong>' +
      '<p class="hint">' + esc(acc.name || '') + (acc.name ? ' · ' : '') + esc(sync) + '</p></div>' +
      '<button type="button" class="wb-chip' + (ui.platform === id ? ' on' : '') + '" data-action="mo-filter" data-id="' + id + '" aria-pressed="' + (ui.platform === id) + '">' + h('wbWorks') + ' ' + p.count + '</button></header>' +
      '<dl class="mo-stats"><div><dt>' + h('wbFollowers') + '</dt><dd>' + (acc.followers != null ? fmt(acc.followers) : '—') + '</dd></div><div><dt>' + h('wbViews') + '</dt><dd>' + fmt(p.totals.views) + '</dd></div><div><dt>' + h('wbLikes') + '</dt><dd>' + fmt(p.totals.likes) + '</dd></div></dl>' +
      '<div class="button-row">' + (desktop() ? '<button type="button" class="button micro' + (p.count ? '' : ' primary') + '" data-action="mo-login" data-id="' + id + '"' + (loginOk ? '' : ' title="' + h('wbRebuildHost') + '"') + '>' + icon('arrow') + h('wbLoginSync') + '</button>' : '') +
      (API_SYNC.has(id) ? action('wbApiSync', 'mo-sync', id) + '<button type="button" class="icon-button" data-action="mo-settings" data-id="' + id + '" title="' + h('wbMonitorSettings') + '" aria-label="' + h('wbMonitorSettings') + '">' + icon('settings') + '</button>' : '') +
      (p.count ? '<button type="button" class="icon-button" data-action="mo-clear" data-id="' + id + '" title="' + h('wbClearData') + '" aria-label="' + h('wbClearData') + '">' + icon('trash') + '</button>' : '') + '</div></article>';
  }
  function render() {
    if (!ui.data) return pageHeading('wbMonitor', 'wbMonitorGuide') + '<p class="empty-state">' + h('wbLoading') + '</p>';
    const list = works();
    const scope = records(ui.data.works).filter((w) => !ui.platform || w.platform === ui.platform);
    const sum = (k) => scope.reduce((s, w) => s + (w.metrics[k] || 0), 0);
    const delta = scope.reduce((s, w) => s + (w.delta?.views || 0), 0);
    const kpi = (key, value, extra = '') => '<div class="mo-kpi"><span>' + h(key) + '</span><strong>' + value + '</strong>' + extra + '</div>';
    const sortOpts = [['recent', 'wbSortRecent'], ['views', 'wbSortViews'], ['likes', 'wbSortLikes'], ['growth', 'wbSortGrowth']];
    const rows = list.slice(0, 300).map((w) => '<tr><td class="mo-work">' + (w.cover ? '<img src="' + esc(w.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="mo-nocover">' + icon('film') + '</span>') +
      '<div><a href="' + esc(w.url || '#') + '" target="_blank" rel="noopener noreferrer" title="' + h('wbOpenWork') + '">' + esc(w.title || w.id) + '</a><p class="hint">' + h('platform_' + w.platform) + (w.publishedAt ? ' · ' + esc(dateTime(w.publishedAt, true)) : '') + '</p></div></td>' +
      '<td class="num">' + fmt(w.metrics.views) + '</td><td class="num">' + fmt(w.metrics.likes) + '</td><td class="num">' + fmt(w.metrics.comments) + '</td><td class="num">' + fmt((w.metrics.shares || 0) + (w.metrics.favorites || 0)) + '</td>' +
      '<td class="num' + ((w.delta?.views || 0) > 0 ? ' up' : '') + '">' + (w.delta?.views ? signed(w.delta.views) : '—') + '</td><td>' + spark(w.history) + '</td></tr>').join('');
    return pageHeading('wbMonitor', 'wbMonitorGuide') +
      (desktop() ? (desktopSettings.monitor ? '' : '<p class="hint row-error">' + h('wbRebuildHost') + '</p>') : '<p class="hint">' + h('wbDesktopOnly') + '</p>') +
      '<div class="mo-cards">' + PLATFORMS.map(card).join('') + '</div><p class="hint">' + h('wbLoginRisk') + '</p>' +
      '<div class="mo-kpis">' + kpi('wbWorks', fmt(scope.length)) + kpi('wbViews', fmt(sum('views'))) + kpi('wbLikes', fmt(sum('likes'))) + kpi('wbComments', fmt(sum('comments'))) +
      kpi('wbFavorites', fmt(sum('favorites') + sum('shares'))) + kpi('wbDelta24', signed(delta)) + '</div>' +
      '<section class="mo-panel"><h3>' + h('wbTrend') + (ui.platform ? ' · ' + h('platform_' + ui.platform) : '') + '</h3>' + chart(trend(scope)) + '</section>' +
      '<section class="mo-panel"><div class="mo-filter"><div class="wb-chips"><button type="button" class="wb-chip' + (!ui.platform ? ' on' : '') + '" data-action="mo-filter" data-id="">' + h('wbAllPlatforms') + '</button>' +
      PLATFORMS.map((p) => '<button type="button" class="wb-chip' + (ui.platform === p ? ' on' : '') + '" data-action="mo-filter" data-id="' + p + '">' + h('platform_' + p) + '</button>').join('') + '</div>' +
      '<input id="moQuery" type="search" value="' + esc(ui.query) + '" placeholder="' + h('wbSearchWorks') + '" aria-label="' + h('wbSearchWorks') + '">' +
      selectHtml('id="moSort" aria-label="' + h('wbSortRecent') + '"', sortOpts.map(([v, k]) => ({ value: v, label: t(k) })), ui.sort) + '</div>' +
      (rows ? '<div class="mo-scroll"><table class="mo-works"><thead><tr><th>' + h('wbWorks') + '</th><th class="num">' + h('wbViews') + '</th><th class="num">' + h('wbLikes') + '</th><th class="num">' + h('wbComments') + '</th><th class="num">' + h('wbFavorites') + '</th><th class="num">24h</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="empty-state">' + h(records(ui.data.works).length ? 'noMatches' : 'wbNoWorks') + '</p>') + '</section>';
  }
  let observer = null;
  function mount() {
    observer?.disconnect();
    const box = byId('moChart');
    if (!box) return;
    drawChart(box);
    let width = box.clientWidth;
    observer = new ResizeObserver(() => { if (Math.abs(box.clientWidth - width) > 4 && box.isConnected) { width = box.clientWidth; drawChart(box); } });
    observer.observe(box);
  }

  function settingsDialog(id) {
    const s = ui.data.settings[id] || {};
    const body = id === 'youtube'
      ? '<label class="field"><span>' + h('wbYoutubeKey') + '</span><input name="apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="' + (s.hasKey ? esc(t('wbKeepKey', { tail: s.keyPreview })) : 'AIza…') + '"></label>' +
        '<p class="hint">' + h('wbYoutubeKeyHelp') + ' <a class="button micro" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener noreferrer">' + h('wbGetKey') + icon('arrow') + '</a></p>' +
        '<label class="field"><span>' + h('wbYoutubeChannel') + '</span><input name="channel" value="' + esc(s.channel || '') + '" placeholder="@yourchannel" spellcheck="false"></label>'
      : '<label class="field"><span>' + h('wbBiliMid') + '</span><input name="mid" inputmode="numeric" value="' + esc(s.mid || '') + '" placeholder="12345678"></label>';
    showDialog(t('wbMonitorSettings') + ' · ' + t('platform_' + id), body, async (data) => {
      await api('/monitor/' + id + '/settings', { method: 'PUT', body: Object.fromEntries(data.entries()) });
      await sync(id);
    }, { confirm: 'wbSyncNow', rawTitle: true });
  }
  async function sync(id) {
    const s = ui.data?.settings?.[id] || {};
    if ((id === 'youtube' && (!s.hasKey || !s.channel)) || (id === 'bilibili' && !s.mid)) return settingsDialog(id);
    const result = await api('/monitor/' + id + '/sync', { method: 'POST', body: {} });
    showToast(t('wbSynced', { count: result.works ?? 0 }));
    await load();
    if (page === 'monitor') renderPage();
  }

  Object.assign(actions, {
    'mo-filter': (id) => { ui.platform = ui.platform === id ? '' : id; renderPage(); },
    'mo-login': (id) => {
      if (!desktopSettings.monitor) return showToast(t('wbRebuildHost'), true);
      nativeMessage('ikun:monitor:open:' + id);
      ui.watching = true;
      showToast(t('wbLoginOpened', { name: t('platform_' + id) }));
    },
    'mo-sync': (id) => sync(id),
    'mo-settings': settingsDialog,
    'mo-clear': (id) => showDialog('wbClearData', '<p>' + h('wbClearConfirm', { name: t('platform_' + id) }) + '</p>', async () => {
      await api('/monitor/' + id, { method: 'DELETE' });
      await load();
      renderPage();
    }, { confirm: 'wbClearData' })
  });
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'moQuery') return;
    ui.query = event.target.value;
    const caret = event.target.selectionStart;
    renderPage();
    const input = byId('moQuery');
    input?.focus();
    input?.setSelectionRange(caret, caret);
  });
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'moSort') return;
    ui.sort = event.target.value;
    renderPage();
  });
  window.chrome?.webview?.addEventListener('message', (event) => {
    let state = event.data;
    try { if (typeof state === 'string') state = JSON.parse(state); } catch { return; }
    if (state?.type !== 'ikun:monitor:progress') return;
    if (state.works) {
      showToast(t('wbCaptured', { name: t('platform_' + state.platform), count: state.works }));
      window.dispatchEvent(new CustomEvent('ikun:monitor-synced', { detail: { platform: state.platform, works: state.works } }));
    }
    if (state.finished) ui.watching = false;
    void load().then(() => { if (page === 'monitor' && !isTyping()) renderPage(); });
  });

  let lastSig = '';
  WB.views.monitor = render;
  WB.titles.monitor = () => ({ title: t('wbMonitor') });
  WB.mounts.monitor = mount;
  WB.enters.monitor = async () => { await load(); lastSig = JSON.stringify(ui.data); if (page === 'monitor') renderPage(); };
  WB.polls.monitor = async () => {
    if (!ui.watching) return;
    await load();
    const sig = JSON.stringify(ui.data);
    if (sig !== lastSig && !isTyping()) { lastSig = sig; renderPage(); }
  };
})();
