'use strict';
// 外壳交互：命令面板（Ctrl+K，侧栏「搜索」也打开它）、主题切换。
// 参考 Linear / Raycast / cmdk：分组结果、最近使用置顶、模糊匹配、键盘优先，ARIA 采用 combobox + listbox。
Object.assign(IKUN_I18N, {
  newTask: ['新建对话', 'New chat'], sideSearch: ['搜索', 'Search'], localStudio: ['本地工作台', 'Local studio'],
  paneTitle: ['视窗', 'Viewer'], paneToggle: ['打开或收起视窗（进程、文件、参数）', 'Show or hide the viewer (process, files, parameters)'],
  paneProcess: ['当前进程', 'Process'], paneFiles: ['文件', 'Files'], paneParams: ['参数', 'Parameters'],
  homeTitle: ['IKUN Studio，一句话开始创作', 'IKUN Studio: start creating with one sentence'], homeMore: ['更多', 'More'], homeFlows: ['工作流推荐', 'Workflows'],
  newChatKey: ['新建对话（Ctrl+N）', 'New chat (Ctrl+N)'], filterHistory: ['筛选对话', 'Filter chats'], archivedChats: ['已归档对话', 'Archived chats'],
  cmdkTrigger: ['搜索或跳转', 'Search or jump to'], cmdkPlaceholder: ['输入页面、操作、对话、策划或素材名称', 'Type a page, action, chat, plan or asset'],
  cmdkMove: ['选择', 'Move'], cmdkRun: ['打开', 'Open'], cmdkResults: ['搜索结果', 'Results'], cmdkNothing: ['没有匹配「{query}」的结果。', 'Nothing matches “{query}”.'],
  cmdkRecent: ['最近使用', 'Recent'], cmdkPages: ['跳转', 'Go to'], cmdkActions: ['操作', 'Actions'], cmdkChats: ['对话', 'Chats'],
  cmdkPlans: ['策划', 'Plans'], cmdkCanvases: ['画布', 'Canvases'], cmdkAssets: ['素材', 'Assets'], cmdkSettings: ['设置', 'Settings'],
  cmdkNewImage: ['生成一张图片', 'Generate an image'], cmdkNewVideo: ['生成一段视频', 'Generate a video'], cmdkImport: ['导入素材', 'Import media'],
  cmdkTheme: ['切换浅色 / 深色主题', 'Toggle light / dark theme'], cmdkLanguage: ['切换语言：English', 'Switch language: 中文'],
  themeCycle: ['切换主题（浅色 → 深色 → 跟随系统）', 'Switch theme (light → dark → system)'],
  themeNow: ['主题：{name}', 'Theme: {name}'], jobsRunning: ['{count} 个任务进行中', '{count} running']
});

(() => {
  const RECENT_KEY = 'ikun.cmdk.recent';
  const PAGES = [
    ['chat', 'workspace', 'chat', 'Alt 1', 'duihua chuangzuo chat'], ['film', 'wbFilm', 'clapper', 'Alt 2', 'duanpian film short'],
    ['plans', 'wbPlans', 'board', 'Alt 3', 'cehua jihua plan board'], ['canvas', 'wbCanvas', 'canvas', 'Alt 4', 'huabu jiedian node canvas comfy'],
    ['editor', 'wbEditor', 'scissors', 'Alt 5', 'jianji jianjitai edit timeline'], ['monitor', 'wbMonitor', 'chart', 'Alt 6', 'shuju kanban stats analytics'],
    ['connect', 'wbConnect', 'plug', 'Alt 7', 'moxing jieru model key provider'], ['assets', 'assets', 'image', '', 'sucai media library'],
    ['projects', 'projects', 'folder', '', 'xiangmu project'], ['tasks', 'tasks', 'tasks', '', 'renwu task queue'],
    ['apis', 'wbApis', 'api', '', 'disanfang api http'], ['mcp', 'mcpServices', 'mcp', '', 'mcp fuwu server'],
    ['skills', 'skillsPlaza', 'skills', '', 'jineng skills'], ['settings', 'settings', 'settings', 'Ctrl ,', 'shezhi preferences']
  ];
  const SETTINGS_TABS = [
    ['preferences', 'settings'], ['assistant', 'agent'], ['creative', 'spark'], ['audio', 'music'], ['editing', 'scissors'], ['providers', 'plug'], ['plugins', 'frame'],
    ['openApi', 'api'], ['environment', 'plug'], ['network', 'refresh'], ['storage', 'folder'], ['shortcuts', 'keyboard'], ['budget', 'chart'], ['about', 'note']
  ];
  const dialog = byId('cmdk');
  const input = byId('cmdkInput');
  const list = byId('cmdkList');
  let items = [];
  let active = 0;
  let returnFocus = null;

  const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } };
  function remember(id) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recent().filter((x) => x !== id)].slice(0, 6))); } catch { /* 可选 */ }
  }
  const both = (key) => { const pair = IKUN_I18N[key]; return pair ? pair.join(' ') : key; };

  /** 所有可执行条目；每次打开时重新生成，保证名称和数据是最新的。 */
  function catalogue() {
    const out = [];
    for (const [target, key, glyph, keys, words] of PAGES) {
      if (target === 'agents' || (['mcp', 'skills'].includes(target) && summary.features[target] === false)) continue;
      out.push({ id: 'page:' + target, group: 'cmdkPages', glyph, label: t(key), search: both(key) + ' ' + words, keys, run: () => selectPage(target) });
    }
    const act = (id, key, glyph, run, keys = '', words = '') => out.push({ id: 'act:' + id, group: 'cmdkActions', glyph, label: t(key), search: both(key) + ' ' + words, keys, run });
    act('new-chat', 'newChat', 'plus', () => { selectPage('chat'); beginDraft({ project: projectId }); }, 'Ctrl N', 'xinjian new');
    act('new-image', 'cmdkNewImage', 'image', () => { selectPage('chat'); beginDraft({ project: projectId }); if (modeEnabled('image')) selectMode('image'); byId('composerText').focus(); }, '', 'shengtu tupian image');
    act('new-video', 'cmdkNewVideo', 'film', () => { selectPage('chat'); beginDraft({ project: projectId }); if (modeEnabled('video')) selectMode('video'); byId('composerText').focus(); }, '', 'shipin video');
    act('new-plan', 'wbNewPlan', 'board', async () => { selectPage('plans'); await actions['wb-new-plan']?.(); }, '', 'xinjian cehua');
    act('new-canvas', 'wbNewCanvas', 'canvas', async () => { selectPage('canvas'); await actions['wb-new-canvas']?.(); }, '', 'xinjian huabu');
    act('import', 'cmdkImport', 'download', () => { selectPage('assets'); setTimeout(() => actions['upload-file']?.(), 0); }, '', 'daoru shangchuan upload');
    act('theme', 'cmdkTheme', 'theme', () => actions['theme-cycle'](), '', 'zhuti dark light anse');
    act('lang', 'cmdkLanguage', 'chat', async () => { locale = locale === 'en-US' ? 'zh-CN' : 'en-US'; await updateAppearance(); }, '', 'yuyan language english');
    act('shortcuts', 'wbShortcuts', 'keyboard', () => actions['wb-shortcuts']?.(), 'Ctrl /', 'kuaijiejian keys');
    for (const [tab, glyph] of SETTINGS_TABS) {
      if (!IKUN_I18N[tab]) continue;
      out.push({ id: 'set:' + tab, group: 'cmdkSettings', glyph, label: t('settings') + ' · ' + t(tab), search: both('settings') + ' ' + both(tab) + ' shezhi', run: async () => { settingsTab = tab; selectPage('settings'); await actions['settings-tab'](tab); } });
    }
    const chats = summary.conversations.filter((c) => !c.archived).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    for (const c of chats) out.push({ id: 'chat:' + c.id, group: 'cmdkChats', glyph: 'chat', label: storyTitle(c), search: storyTitle(c), meta: c.updatedAt ? dateTime(c.updatedAt, true) : '', run: () => { selectPage('chat'); return loadConversation(c.id); } });
    for (const p of records(wb.data?.plans)) out.push({ id: 'plan:' + p.id, group: 'cmdkPlans', glyph: 'board', label: p.title || t('wbUntitledPlan'), search: (p.title || '') + ' ' + both('platform_' + p.platform), meta: t('platform_' + p.platform), run: () => WB.api.openPlan(p.id) });
    for (const c of records(wb.data?.canvases)) out.push({ id: 'canvas:' + c.id, group: 'cmdkCanvases', glyph: 'canvas', label: c.title || t('wbCanvas'), search: c.title || '', meta: t('wbNodes', { count: c.nodes ?? c.nodeCount ?? 0 }), run: () => WB.api.openCanvas(c.id, { fit: true }) });
    for (const a of summary.assets.slice(0, 400)) {
      const type = mediaType(a);
      out.push({ id: 'asset:' + a.id, group: 'cmdkAssets', glyph: type === 'video' ? 'film' : type === 'audio' ? 'music' : type === 'image' ? 'image' : 'file', thumb: type === 'image' ? assetUrl(a.url) : '', label: a.name || t(type), search: a.name || '', meta: t(typeKey(type)), run: () => previewAsset(a.id) });
    }
    return out;
  }

  /** 打分：整串前缀 > 词首 > 连续子串 > 依次出现的字符（越紧凑越高）。返回 0 表示不匹配。 */
  function score(text, query) {
    const hay = text.toLocaleLowerCase();
    if (!query) return 1;
    const at = hay.indexOf(query);
    if (at === 0) return 100;
    if (at > 0) return /[\s·/_-]/.test(hay[at - 1]) ? 80 : 60 - Math.min(at, 30) / 2;
    let pos = -1;
    let gaps = 0;
    for (const ch of query) {
      const next = hay.indexOf(ch, pos + 1);
      if (next < 0) return 0;
      if (pos >= 0) gaps += next - pos - 1;
      pos = next;
    }
    return Math.max(1, 30 - gaps);
  }
  function highlight(label, query) {
    if (!query) return esc(label);
    const at = label.toLocaleLowerCase().indexOf(query);
    if (at < 0) return esc(label);
    return esc(label.slice(0, at)) + '<mark>' + esc(label.slice(at, at + query.length)) + '</mark>' + esc(label.slice(at + query.length));
  }

  function build() {
    const query = input.value.trim().toLocaleLowerCase();
    const all = catalogue();
    let shown;
    if (!query) {
      const index = new Map(all.map((it) => [it.id, it]));
      const recentItems = recent().map((id) => index.get(id)).filter(Boolean).map((it) => ({ ...it, group: 'cmdkRecent' }));
      const seen = new Set(recentItems.map((it) => it.id));
      shown = [...recentItems,
        ...all.filter((it) => it.group === 'cmdkPages' && !seen.has(it.id)),
        ...all.filter((it) => it.group === 'cmdkActions' && !seen.has(it.id)),
        ...all.filter((it) => it.group === 'cmdkChats' && !seen.has(it.id)).slice(0, 5)];
    } else {
      const limits = { cmdkChats: 6, cmdkPlans: 6, cmdkCanvases: 6, cmdkAssets: 8, cmdkSettings: 5 };
      const scored = all.map((it) => ({ it, s: Math.max(score(it.label, query) * 1.1, score(it.search, query)) })).filter((x) => x.s > 0);
      const groups = new Map();
      for (const { it, s } of scored.sort((a, b) => b.s - a.s)) {
        const bucket = groups.get(it.group) || [];
        if (bucket.length < (limits[it.group] || 8)) bucket.push({ ...it, s });
        groups.set(it.group, bucket);
      }
      shown = [...groups.values()].sort((a, b) => b[0].s - a[0].s).flat();
    }
    items = shown;
    active = Math.min(active, Math.max(0, items.length - 1));
    let group = '';
    let html = '';
    items.forEach((it, index) => {
      if (it.group !== group) {
        group = it.group;
        html += '<div class="cmdk-group" role="presentation">' + h(group) + '</div>';
      }
      const lead = it.thumb ? '<img class="cmdk-thumb" src="' + esc(it.thumb) + '" alt="" loading="lazy">' : icon(it.glyph);
      html += '<div class="cmdk-item" role="option" id="cmdk-' + index + '" data-index="' + index + '" aria-selected="' + (index === active) + '">' + lead +
        '<span class="cmdk-label">' + highlight(it.label, query) + '</span>' + (it.meta ? '<span class="cmdk-meta">' + esc(it.meta) + '</span>' : '') + (it.keys ? '<kbd>' + esc(it.keys) + '</kbd>' : '') + '</div>';
    });
    list.innerHTML = html || '<p class="cmdk-empty">' + h('cmdkNothing', { query: input.value.trim() }) + '</p>';
    sync();
  }
  function sync() {
    list.querySelectorAll('.cmdk-item').forEach((el) => el.setAttribute('aria-selected', String(Number(el.dataset.index) === active)));
    const current = byId('cmdk-' + active);
    if (current) {
      input.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }
  async function run(index) {
    const it = items[index];
    if (!it) return;
    remember(it.id);
    close(false);
    try { await it.run(); } catch (error) { showToast(error.message, true); }
  }
  async function open() {
    if (dialog.open) { input.select(); return; }
    returnFocus = document.activeElement;
    input.value = '';
    active = 0;
    translate(dialog);
    build();
    dialog.showModal();
    input.focus();
    if (!wb.data) {
      try { await loadData(); if (dialog.open) build(); } catch { /* 离线时只显示页面和操作 */ }
    }
  }
  function close(restore = true) {
    if (!dialog.open) return;
    dialog.close();
    if (restore) returnFocus?.focus?.();
  }

  input.addEventListener('input', () => { active = 0; build(); });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const last = items.length - 1;
    if (event.key === 'ArrowDown') active = active >= last ? 0 : active + 1;
    else if (event.key === 'ArrowUp') active = active <= 0 ? last : active - 1;
    else if (event.key === 'Home' && event.ctrlKey) active = 0;
    else if (event.key === 'End' && event.ctrlKey) active = last;
    else if (event.key === 'Enter') { event.preventDefault(); void run(active); return; }
    else return;
    event.preventDefault();
    sync();
  });
  list.addEventListener('pointermove', (event) => {
    const el = event.target.closest('.cmdk-item');
    if (el && Number(el.dataset.index) !== active) { active = Number(el.dataset.index); sync(); }
  });
  list.addEventListener('click', (event) => {
    const el = event.target.closest('.cmdk-item');
    if (el) void run(Number(el.dataset.index));
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  byId('cmdkOpen').addEventListener('click', open);
  // Ctrl+K 在任何位置打开（对话框打开时也可以），先于 studio.js 的旧处理
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (dialog.open) close(); else void open();
    }
  }, true);

  // ---------- 主题切换 ----------
  actions['theme-cycle'] = async () => {
    const order = ['light', 'dark', 'system'];
    theme = order[(order.indexOf(theme) + 1) % order.length];
    await updateAppearance();
    showToast(t('themeNow', { name: t(theme) }));
  };

  actions['open-palette'] = () => open();

  globalThis.ikunPalette = { open, close };
})();
