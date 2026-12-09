'use strict';

const byId = (id) => document.getElementById(id);
const root = document.documentElement;
const i18n = globalThis.IKUN_I18N || IKUN_I18N;
const uiPrefsKey = 'ikun.ui.v2';

function locallyStored() {
  try { return JSON.parse(localStorage.getItem(uiPrefsKey) || '{}'); } catch { return {}; }
}

const initialPrefs = locallyStored();
let locale = initialPrefs.locale === 'en-US' ? 'en-US' : 'zh-CN';
let theme = ['light', 'dark', 'system'].includes(initialPrefs.theme) ? initialPrefs.theme : 'light';
let summary = { projects: [], conversations: [], assets: [], tasks: [], agents: [], features: {}, mcpServers: [] };
let models = { models: [], defaults: {} };
let conversation = null;
let contextInfo = null;
let messages = [];
let conversationId = null;
let projectId = '';
let draftAssets = [];
let mode = 'chat';
let modeModels = Object.create(null);
let selectedAgent = '';
let modelQuery = '';
let assetQuery = '';
let assetType = '';
let assetProject = '';
let archived = false;
let sent = false;
let uploading = false;
let draftRetry = null;
let online = false;
let refreshBusy = false;
let settingsTab = 'preferences';
let page = 'chat';
let selectionVersion = 0;
let messageSignature = null;
let browserWithoutDesktop = !window.chrome?.webview;
let desktopSettings = { closeToTray: false, launchAtLogin: false, monitor: false };
let providerSettings = null;
const catalog = {
  mcp: { rows: null, query: '', category: '', region: '', availability: '', busy: false, error: '' },
  skills: { rows: null, query: '', category: '', source: 'github', sources: [], busy: false, error: '' }
};
const mcpTests = new Map();
let draftOptions = new Map();
let toastTimer;
let dialogAction;
const small = matchMedia('(max-width: 1180px)');

const doneStatuses = new Set(['completed', 'succeeded', 'failed', 'cancelled', 'closed', 'unknown', 'timeout']);
const busyStatuses = new Set(['created', 'queued', 'running', 'submitting', 'submitted', 'processing', 'waitingApproval', 'downloading', 'validating']);
const safeChars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => safeChars[m]);
const token = (v) => esc(String(v || '').replace(/[^a-zA-Z0-9-]/g, ''));
const icon = (v) => '<svg aria-hidden="true"><use href="#i-' + v + '"/></svg>';

function t(key, values = {}) {
  const pair = i18n[key];
  const text = pair ? pair[locale === 'en-US' ? 1 : 0] : key;
  return text.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(values, name) ? String(values[name]) : match);
}

function h(key, values) { return esc(t(key, values)); }

function nativeMessage(value) {
  window.chrome?.webview?.postMessage(value);
}

function localPrefs(extra = {}) {
  const prefs = { ...locallyStored(), ...extra, theme, locale };
  try { localStorage.setItem(uiPrefsKey, JSON.stringify(prefs)); } catch { /* startup works without storage */ }
}

function translate(node = document) {
  node.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  node.querySelectorAll('[data-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.placeholder); });
  node.querySelectorAll('[data-label]').forEach((el) => {
    const name = t(el.dataset.label);
    el.setAttribute('aria-label', name);
    if (el.matches('button')) el.title = name;
  });
}

function applyPreferences() {
  root.lang = locale;
  root.dataset.theme = theme;
  translate();
  messageSignature = null;
  renderAll();
}

function asId(v) { return encodeURIComponent(String(v || '')); }

async function api(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch('/api' + path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.error?.message || data?.error || response.statusText || ('HTTP ' + response.status)), { status: response.status, details: data?.details });
  return data;
}

// 界面报错和反复请求同一接口（会让界面卡住）都写进后台运行日志 data/logs/ikun.log，出问题时有据可查
(() => {
  let sent = 0;
  const report = (level, message, detail = '') => {
    if (++sent > 40) return;
    try { void baseFetch('/api/client-log', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level, message: String(message).slice(0, 600), detail: String(detail).slice(0, 1200) }) }).catch(() => {}); } catch { /* 日志发不出去不影响使用 */ }
  };
  const baseFetch = window.fetch.bind(window);
  let windowStart = Date.now();
  let counts = new Map();
  let lastStorm = 0;
  window.fetch = (input, init) => {
    const path = String(typeof input === 'string' ? input : input?.url || '').replace(location.origin, '').split('?')[0];
    if (path.startsWith('/api/') && path !== '/api/client-log') {
      if (Date.now() - windowStart > 10000) { windowStart = Date.now(); counts = new Map(); }
      counts.set(path, (counts.get(path) || 0) + 1);
      const total = [...counts.values()].reduce((a, b) => a + b, 0);
      if (total > 150 && Date.now() - lastStorm > 60000) {
        lastStorm = Date.now();
        report('error', '10 秒内请求了 ' + total + ' 次接口，界面可能卡住', [...counts].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => k + '×' + v).join('，') + ' · 页面 ' + (typeof page === 'string' ? page : ''));
      }
    }
    return baseFetch(input, init);
  };
  window.addEventListener('error', (event) => report('error', event.message || '脚本错误', (event.filename || '').replace(location.origin, '') + ':' + (event.lineno || '') + ' ' + (event.error?.stack || '')));
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    if (reason?.name === 'AbortError' || reason?.status) return;
    report('warn', '未处理的错误：' + (reason?.message || reason), reason?.stack || '');
  });
  globalThis.ikunReport = report;
})();

function showToast(value, error = false) {
  const box = byId('toast');
  box.textContent = String(value || '');
  box.classList.toggle('error', error);
  box.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { box.hidden = true; }, error ? 6400 : 3200);
}

function storyTitle(entry) { return entry?.title || t('untitled'); }

function assetUrl(value) {
  try {
    const url = new URL(value, location.href);
    if (url.origin === location.origin && /^\/(?:media|api)\//.test(url.pathname)) return url.pathname + url.search;
  } catch { /* no unsafe source rendered */ }
  return '';
}

const records = (v) => Array.isArray(v) ? v : [];
const capabilityLabels = [
  ['vision', 'vision'], ['tools', 'functionCalling'], ['streaming', 'streaming'],
  ['reasoning', 'reasoningAbility'], ['structuredOutput', 'structuredOutput']
];

function capabilityNames(value) {
  return capabilityLabels.filter(([name]) => hasCapability(value, name))
    .map(([, label]) => t(label));
}

function hasCapability(value, name) {
  return Array.isArray(value) ? value.includes(name) : value?.[name] === true;
}

function findAsset(id) { return summary.assets.find((asset) => asset.id === id); }

function dateTime(value, includeDate = false) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const options = includeDate ? { dateStyle: 'short', timeStyle: 'short' } : { hour: '2-digit', minute: '2-digit' };
  return new Intl.DateTimeFormat(locale, options).format(date);
}

function taskElapsed(task) {
  const a = Date.parse(task.createdAt);
  if (!Number.isFinite(a)) return '';
  const end = doneStatuses.has(task.status) ? Date.parse(task.updatedAt || task.createdAt) : Date.now();
  const seconds = Math.max(0, Math.floor((end - a) / 1000));
  if (!Number.isFinite(seconds)) return '';
  if (seconds >= 60) return Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's';
  return seconds + 's';
}

function statusHtml(status) {
  return '<span class="status ' + token(status) + '">' + h(status || 'unknown') + '</span>';
}

function action(label, name, id, { variant = 'micro', iconName, disabled = false } = {}) {
  return '<button type="button" class="button ' + variant + '" data-action="' + name + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + (disabled ? ' disabled' : '') + '>' + (iconName ? icon(iconName) : '') + h(label) + '</button>';
}

function readParams(m) {
  return m?.parameters || {};
}

function currentModel() {
  const type = mode === 'agent' ? 'chat' : mode;
  const available = models.models.filter((m) => m.type === type && m.enabled !== false);
  const agent = mode === 'agent' && summary.agents.find((value) => value.id === selectedAgent);
  const picked = modeModels[mode];
  const preferred = globalThis.ikunApp?.settings?.creative?.models?.[type];
  const found = available.find((m) => m.id === picked) ||
    (agent && available.find((m) => m.connectionId === agent.connectionId || m.id === agent.modelId)) ||
    (preferred && available.find((m) => m.id === preferred)) ||
    available.find((m) => m.id === models.defaults[type] || m.connectionId === models.defaults[type]) || available[0];
  if (found && !draftOptions.has(found.id) && globalThis.ikunApp?.defaultOptions) {
    const seeded = globalThis.ikunApp.defaultOptions(found);
    if (seeded) draftOptions.set(found.id, seeded);
  }
  return found;
}

function modeEnabled(kind) {
  const aliases = { agent: 'agents', chat: 'chat', image: 'image', video: 'video' };
  const alt = aliases[kind];
  return summary.features[kind] !== false && summary.features[alt] !== false;
}

function activeTask() {
  return summary.tasks.find((job) => job.conversationId === conversationId && busyStatuses.has(job.status));
}

/** 上下文用量：显示在输入框下方，点开可以压缩或清空。 */
function renderContextMeter() {
  const meter = byId('ctxMeter');
  if (!meter) return;
  const c = conversationId && contextInfo;
  meter.hidden = !c || !c.messages;
  if (meter.hidden) return;
  const pct = Math.min(100, Math.round(c.tokens / c.budget * 100));
  meter.className = 'ctx-meter' + (pct >= 75 ? ' high' : '');
  meter.innerHTML = '<span class="ctx-bar"><i style="width:' + Math.max(3, pct) + '%"></i></span>' + h('ctxUsage', { pct }) + (c.summarized ? ' · ' + h('ctxSummarized') : c.cleared ? ' · ' + h('ctxCleared') : '');
  meter.title = t('ctxHint', { tokens: c.tokens, budget: c.budget });
}

function composerHint() {
  renderContextMeter();
  const box = byId('composerStatus');
  box.classList.remove('error');
  if (!online) box.textContent = t('offline');
  else if (uploading) box.textContent = t('uploading');
  else if (sent) box.textContent = t('sending');
  else box.textContent = t(globalThis.ikunApp?.settings?.ui?.sendKey === 'ctrlEnter' ? 'pasteHintCtrl' : 'pasteHint');
}

function renderTitle() {
  const map = { chat: 'workspace', projects: 'projects', assets: 'assets', tasks: 'tasks', agents: 'agents', mcp: 'mcpServices', skills: 'skillsPlaza', settings: 'settings' };
  const library = page !== 'chat';
  byId('shell').classList.toggle('library-open', library);
  byId('toggleProperties').hidden = library;
  const custom = globalThis.ikunWorkbench?.title(page);
  const section = byId('sectionTitle');
  section.textContent = custom ? custom.section || '' : page === 'chat' ? t('workspace') : '';
  section.dataset.action = custom?.back || '';
  section.classList.toggle('crumb-link', Boolean(custom?.back));
  if (custom?.back) section.setAttribute('role', 'link'); else section.removeAttribute('role');
  section.tabIndex = custom?.back ? 0 : -1;
  byId('currentTitle').textContent = custom ? custom.title : page === 'chat' ? storyTitle(conversation) : t(map[page]);
  byId('crumbSeparator').hidden = custom ? !custom.section : page !== 'chat';
  byId('renameChat').hidden = page !== 'chat' || !conversation;
  const navPage = page === 'plan' ? 'plans' : page;
  for (const item of document.querySelectorAll('.side-item[data-page]')) {
    const match = item.dataset.page === navPage;
    item.classList.toggle('current', match);
    if (match) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
    if (item.dataset.page === 'agents') item.hidden = !modeEnabled('agent');
    if (['mcp', 'skills'].includes(item.dataset.page)) item.hidden = summary.features[item.dataset.page] === false;
  }
  if (['connect', 'apis', 'mcp', 'skills', 'agents'].includes(navPage)) byId('sideExtend').open = true;
}

function renderHistory() {
  const query = byId('historyQuery').value.trim().toLocaleLowerCase(locale);
  const filtered = summary.conversations.filter((entry) => Boolean(entry.archived) === archived && (!query || storyTitle(entry).toLocaleLowerCase(locale).includes(query)));
  byId('showArchived').dataset.label = archived ? 'hideArchived' : 'showArchived';
  byId('showArchived').setAttribute('aria-pressed', String(archived));
  const entries = filtered.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  // 状态点：进行中 / 等待确认；有项目时按项目分组
  const state = new Map();
  for (const task of summary.tasks) {
    if (!task.conversationId || !busyStatuses.has(task.status)) continue;
    state.set(task.conversationId, task.status === 'waitingApproval' ? 'waiting' : state.get(task.conversationId) || 'busy');
  }
  const item = (entry) => '<button type="button" class="history-item' + (state.has(entry.id) ? ' ' + state.get(entry.id) : '') + (entry.id === conversationId ? ' current" aria-current="true' : '') + '" data-action="open-chat" data-id="' + esc(entry.id) + '" title="' + esc(storyTitle(entry)) + '">' + icon('chat') + '<span>' + esc(storyTitle(entry)) + '</span></button>';
  const grouped = summary.projects.length && entries.some((entry) => entry.projectId);
  let content = grouped
    ? [...summary.projects.map((project) => [project.name, entries.filter((entry) => entry.projectId === project.id)]), [t('noProject'), entries.filter((entry) => !entry.projectId || !summary.projects.some((project) => project.id === entry.projectId))]]
      .filter(([, list]) => list.length).map(([name, list]) => '<p class="history-group">' + esc(name) + '</p>' + list.map(item).join('')).join('')
    : entries.map(item).join('');
  if (query) {
    const media = summary.assets.filter((asset) => String(asset.name || '').toLocaleLowerCase(locale).includes(query)).slice(0, 12);
    if (media.length) content += '<p class="history-empty">' + h('assets') + '</p>' + media.map((asset) => '<button type="button" class="history-item" data-action="preview-asset" data-id="' + esc(asset.id) + '">' + icon('file') + '<span>' + esc(asset.name) + '</span></button>').join('');
  }
  byId('historyList').innerHTML = content || '<p class="history-empty">' + h(query ? 'noMatches' : 'noHistory') + '</p>';
  const jobs = summary.tasks.filter((entry) => busyStatuses.has(entry.status)).length;
  byId('jobCount').hidden = jobs === 0;
  byId('jobCount').textContent = String(jobs);
  const pill = byId('jobPill');
  pill.hidden = jobs === 0 || page === 'tasks';
  pill.lastElementChild.textContent = t('jobsRunning', { count: jobs });
  translate(byId('sidebar'));
}

function mediaType(asset) {
  const mime = String(asset?.mime || '');
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'customAttachment';
}

function mediaCard(asset, { inMessage = false } = {}) {
  const source = assetUrl(asset.url);
  if (!source) return '';
  const type = mediaType(asset);
  const name = esc(asset.name || t(type));
  const id = esc(asset.id);
  const url = esc(source);
  let preview;
  if (type === 'image') {
    preview = '<a class="preview" href="' + url + '" data-action="preview-asset" data-id="' + id + '" aria-label="' + h('preview') + ': ' + name + '"><img loading="lazy" src="' + url + '" alt="' + name + '"></a>';
  } else if (type === 'video') {
    preview = '<video controls preload="metadata" playsinline src="' + url + '" aria-label="' + name + '"></video>';
  } else if (type === 'audio') {
    preview = '<audio controls preload="metadata" src="' + url + '" aria-label="' + name + '"></audio>';
  } else {
    preview = '<div class="file-preview">' + icon('file') + '</div>';
  }
  const use = type === 'image' && inMessage ? action('turnToImage', 'to-image', asset.id) : action('reference', 'reference-asset', asset.id);
  const video = type === 'image' && modeEnabled('video') ? action('toVideo', 'to-video', asset.id) : '';
  const download = '<a class="button micro" download="' + name + '" href="' + url + '">' + icon('download') + h('download') + '</a>';
  const more = globalThis.ikunWorkbench ? '<button type="button" class="icon-button inline" data-action="wb-asset-menu" data-id="' + id + '" title="' + h('wbMore') + '" aria-label="' + h('wbMore') + '">' + icon('more') + '</button>' : '';
  return '<figure class="media-card">' + preview + '<figcaption><strong>' + name + '</strong><div class="button-row">' + download + use + video + more + '</div></figcaption></figure>';
}

function taskActions(task, inline = false) {
  const id = task.id;
  const buttons = [];
  if (task.status === 'waitingApproval' && task.canApprove !== false) {
    buttons.push(action('approve', 'approve-task', id, { variant: 'micro primary' }), action('reject', 'reject-task', id));
  } else if (task.canCancel === true || (task.canCancel === undefined && busyStatuses.has(task.status))) {
    buttons.push(action('cancel', 'cancel-task', id));
  } else if (task.canRetry === true) {
    buttons.push(action('retry', 'retry-task', id));
  }
  if (!inline && task.conversationId) buttons.push(action('reopen', 'open-chat', task.conversationId));
  if (!inline || task.error || task.remoteId) buttons.push(action('executionLog', 'task-details', id));
  return buttons.join('');
}

/** 模型对话还没开始回复时的「思考中」：三个篮球依次拍地，文字按用时换阶段。 */
const THINK_PHASES = { chat: [[0, 'thinkRead'], [2500, 'thinkPlan'], [6000, 'thinkWrite'], [14000, 'thinkLong']], agent: [[0, 'thinkRead'], [2500, 'thinkSteps'], [7000, 'thinkWrite'], [16000, 'thinkLong']] };
function thinkPhase(kind, since) {
  const ms = Date.now() - Date.parse(since || '') || 0;
  const phases = THINK_PHASES[kind] || THINK_PHASES.chat;
  return [...phases].reverse().find(([at]) => ms >= at)[1];
}
function thinkingHtml(task) {
  // 任务刚建好时会短暂处于「排队」状态，对用户来说就是开始思考，不单独区分
  const phase = thinkPhase(task.kind, task.createdAt);
  const name = esc(globalThis.ikunApp?.settings?.assistant?.name || t('assistant'));
  return '<article class="message assistant thinking" data-think="' + esc(task.id) + '" data-kind="' + esc(task.kind) + '" data-since="' + esc(task.createdAt) + '">' +
    '<span class="avatar think-avatar" aria-hidden="true"><img src="/icon.png" alt=""></span><div class="message-body">' +
    '<header class="message-meta"><strong>' + name + '</strong><time class="think-time">' + esc(thinkClock(task.createdAt)) + '</time></header>' +
    '<div class="think-line" role="status"><span class="think-balls" aria-hidden="true"><i></i><i></i><i></i></span>' +
    '<span class="think-text" data-phase="' + phase + '">' + h(phase) + '</span>' +
    (task.canCancel ? '<button type="button" class="think-stop" data-action="cancel-task" data-id="' + esc(task.id) + '">' + h('thinkStop') + '</button>' : '') +
    '</div>' + (task.model ? '<p class="think-model">' + esc(task.model) + '</p>' : '') + '</div></article>';
}
function thinkClock(since) {
  const s = Math.max(0, (Date.now() - Date.parse(since || '')) / 1000) || 0;
  return s < 60 ? s.toFixed(1) + 's' : Math.floor(s / 60) + 'm ' + String(Math.floor(s % 60)).padStart(2, '0') + 's';
}
// 思考中的计时和阶段文字每 0.2 秒更新，不重绘整条消息
setInterval(() => {
  for (const box of document.querySelectorAll('.thinking[data-since]')) {
    box.querySelector('.think-time').textContent = thinkClock(box.dataset.since);
    const phase = thinkPhase(box.dataset.kind, box.dataset.since);
    const label = box.querySelector('.think-text');
    if (label.dataset.phase !== phase) { label.dataset.phase = phase; label.textContent = t(phase); }
  }
}, 200);

function taskInline(task) {
  const label = task.kind ? h(task.kind) + ' · ' : '';
  const model = task.model ? ' · ' + esc(task.model) : '';
  const error = task.error ? '<p class="row-error">' + esc(task.error) + '</p>' : '';
  const note = task.status === 'waitingApproval' ? '<p class="hint">' + h('approvalNote') + '</p>' : '';
  return '<div class="task-inline">' + label + statusHtml(task.status) + model + error + note + '<div class="button-row">' + taskActions(task, true) + '</div></div>';
}

function toolProposal(proposal) {
  if (!proposal) return '';
  const label = proposal.code === 'assistant' ? proposal.title || proposal.name : ({ 'image.generate': t('flowImage'), 'video.generate': t('flowVideo'), mcp: t('mcpTool') })[proposal.code] || proposal.code;
  const info = [label, proposal.serverName, proposal.name].filter(Boolean).join(' · ');
  const args = proposal.args && Object.keys(proposal.args).length ? '<details class="tool-args"><summary>' + h('toolArguments') + '</summary><pre>' + esc(JSON.stringify(proposal.args, null, 2)) + '</pre></details>' : '';
  const asset = proposal.assetId && findAsset(proposal.assetId);
  const details = [asset?.name, proposal.duration ? String(proposal.duration) + 's' : ''].filter(Boolean);
  const provider = [proposal.provider, proposal.model].filter(Boolean).join(' · ');
  return '<div class="tool-preview"><strong>' + esc(info) + '</strong>' + (proposal.prompt ? '<p class="message-text">' + esc(proposal.prompt) + '</p>' : '') +
    (provider ? '<p class="hint">' + h('model') + ' · ' + esc(provider) + '</p>' : '') +
    (details.length ? '<p class="hint">' + esc(details.join(' · ')) + '</p>' : '') + args + '</div>';
}

/** 助手调用工具的记录：折叠成一行，点开看参数和结果。 */
function toolCallHtml(message) {
  let result = null;
  try { result = JSON.parse(message.text); } catch { /* 原文显示 */ }
  const failed = message.failed || Boolean(result?.error);
  const title = t('tool_' + message.toolName) !== 'tool_' + message.toolName ? t('tool_' + message.toolName) : message.toolName;
  const brief = failed ? String(result?.error || '') : result?.status ? t(result.status) : '';
  const args = message.toolCall?.args && Object.keys(message.toolCall.args).length ? JSON.stringify(message.toolCall.args, null, 2) : '';
  return '<details class="tool-call' + (failed ? ' failed' : '') + '"><summary>' + icon(failed ? 'alert' : 'check') + '<span>' + esc(title) + '</span>' + (brief ? '<span class="muted">' + esc(brief.slice(0, 120)) + '</span>' : '') + '</summary>' +
    (args ? '<p class="hint">' + h('toolArguments') + '</p><pre>' + esc(args) + '</pre>' : '') + '<p class="hint">' + h('toolResult') + '</p><pre>' + esc(result ? JSON.stringify(result, null, 2) : message.text).slice(0, 6000) + '</pre></details>';
}

function messageHtml(message, approvalId) {
  if (message.role === 'tool' && message.toolName) return toolCallHtml(message);
  const isUser = message.role === 'user';
  const isTool = message.role === 'tool' || message.kind === 'tool' || message.kind === 'approval';
  const label = isUser ? 'user' : isTool ? 'tool' : 'assistant';
  const avatar = isUser ? icon('chat') : isTool ? icon('tasks') : '<img src="/icon.png" alt="">';
  const text = (message.text ? '<p class="message-text">' + esc(message.text) + (message.streaming ? '<span class="stream-caret" aria-hidden="true"></span>' : '') + '</p>' : '') +
    (message.reasoning ? '<details class="reasoning"><summary>' + h('reasoning') + '</summary><p class="message-text">' + esc(message.reasoning) + '</p></details>' : '');
  const media = records(message.assetIds).map(findAsset).filter(Boolean).map((asset) => mediaCard(asset, { inMessage: !isUser })).join('');
  const task = summary.tasks.find((entry) => entry.id === message.taskId);
  const toPlan = globalThis.ikunWorkbench && message.kind !== 'error' && !isTool && String(message.text).length >= 20 ? action('wbToPlan', 'wb-message-plan', message.id, { iconName: 'board' }) : '';
  const rated = globalThis.ikunRatings?.get(message.id);
  const feedback = message.text && !isUser && !isTool && message.kind !== 'error'
    ? '<button type="button" class="icon-button inline rate' + (rated === 1 ? ' on' : '') + '" data-action="evo-rate" data-id="' + esc(message.id) + '|1" title="' + h('evoGood') + '" aria-label="' + h('evoGood') + '">👍</button>' +
      '<button type="button" class="icon-button inline rate' + (rated === -1 ? ' on' : '') + '" data-action="evo-rate" data-id="' + esc(message.id) + '|-1" title="' + h('evoBad') + '" aria-label="' + h('evoBad') + '">👎</button>' : '';
  // 有对应任务的回复：复制、存为策划、评价都放到右侧视窗的终端里；没有任务的（少数系统消息）仍在消息下方
  const inPane = Boolean(task) && message.role === 'assistant' && !isTool;
  const actions = message.text && !isUser && !inPane && !message.streaming ? '<div class="button-row message-actions">' + action('copy', 'copy-message', message.id) + toPlan + feedback + '</div>' : '';
  const reveal = inPane && message.text && !message.streaming ? '<button type="button" class="term-reveal" data-action="pane-reveal" data-id="' + esc(task.id) + '" title="' + h('paneReveal') + '" aria-label="' + h('paneReveal') + '">&gt;_</button>' : '';
  const approval = message.kind === 'approval' ? toolProposal(message.tool) : '';
  return '<article class="message ' + token(message.role) + (message.kind === 'error' ? ' error-message' : '') + '"><span class="avatar" aria-hidden="true">' + avatar + '</span><div class="message-body"><header class="message-meta"><strong>' + (label === 'assistant' ? esc(globalThis.ikunApp?.settings?.assistant?.name || t('assistant')) : h(label)) + '</strong><time datetime="' + esc(message.createdAt) + '">' + esc(dateTime(message.createdAt)) + '</time>' + (approval ? '<span>' + h('approval') + '</span>' : '') + reveal + '</header>' + approval + text + (media ? '<div class="message-assets">' + media + '</div>' : '') + (task?.status === 'waitingApproval' && approvalId === message.id ? taskInline(task) : '') + actions + '</div></article>';
}

function renderMessages(force = false) {
  const list = byId('messageList');
  const pending = summary.tasks.filter((task) => task.conversationId === conversationId && !doneStatuses.has(task.status));
  const relevant = messages.map((msg) => [msg.id, msg.kind, msg.text, msg.reasoning, msg.assetIds, msg.taskId, msg.tool, msg.streaming]);
  const signature = JSON.stringify([locale, conversationId, summary.features, relevant, pending.map((task) => [task.id, task.status, task.error]), summary.assets.length]);
  if (!force && messageSignature === signature) return;
  const scroll = byId('messageScroll');
  const atEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 100;
  messageSignature = signature;
  // 助手替用户发起的生成请求不单独显示（对应的工具调用已经显示）
  const visible = messages.filter((msg) => !msg.hidden);
  const wrap = byId('composerWrap');
  if (list.contains(wrap)) byId('chatPage').append(wrap); // 重绘前先把首页里的输入台移出来，避免被清掉
  list.classList.toggle('empty', visible.length === 0 && !pending.length);
  if (visible.length || pending.length) {
    const approvals = new Map(visible.filter((msg) => msg.kind === 'approval').map((msg) => [msg.taskId, msg.id]));
    // 对话 / Agent 任务：还没开始回复时显示思考动画，开始流式回复后只在回复末尾显示光标
    const streamingTasks = new Set(visible.filter((msg) => msg.streaming && msg.text).map((msg) => msg.taskId));
    const pendingHtml = (task) => ['chat', 'agent'].includes(task.kind) && task.status !== 'waitingApproval'
      ? (streamingTasks.has(task.id) ? '' : thinkingHtml(task)) : taskInline(task);
    list.innerHTML = visible.map((msg) => messageHtml(msg, approvals.get(msg.taskId))).join('') + pending.filter((task) => !(task.status === 'waitingApproval' && approvals.has(task.id))).map(pendingHtml).join('');
  } else {
    // 首页：标题、居中的输入台、快捷指令和工作流推荐（输入台节点整体搬进来，事件绑定不受影响）
    const quick = [['chat', 'startChat', 'chat', 'q-blue'], ['image', 'startImage', 'image', 'q-green'], ['video', 'startVideo', 'film', 'q-pink']].filter(([kind]) => modeEnabled(kind));
    const flows = [['film', 'wbFilm', 'wbFilmCard', 'clapper', 'f-peach'], ['plans', 'wbPlans', 'wbPlansCard', 'board', 'f-blue'], ['canvas', 'wbCanvas', 'wbCanvasCard', 'canvas', 'f-lilac'], ['editor', 'wbEditor', 'wbEditorCard', 'scissors', 'f-mint']];
    const chips = quick.map(([kind, label, glyph, tone]) => '<button type="button" class="quick-chip ' + tone + '" data-action="fill-prompt" data-id="' + kind + '">' + icon(glyph) + '<span>' + h(label) + '</span></button>').join('') +
      (globalThis.ikunWorkbench ? '<button type="button" class="quick-chip q-amber" data-action="go-page" data-id="film">' + icon('clapper') + '<span>' + h('wbFilm') + '</span></button>' : '') +
      '<button type="button" class="quick-chip" data-action="open-palette">' + icon('more') + '<span>' + h('homeMore') + '</span></button>';
    const workflows = globalThis.ikunWorkbench ? '<section class="home-flows" aria-labelledby="homeFlowsTitle"><header><h3 id="homeFlowsTitle">' + h('homeFlows') + '</h3></header><div class="flow-cards">' +
      flows.map(([target, label, text, glyph, tone]) => '<button type="button" class="flow-card" data-action="go-page" data-id="' + target + '"><span class="flow-art ' + tone + '" aria-hidden="true"><i></i><i></i><i></i>' + icon(glyph) + '</span><strong>' + h(label) + '</strong><span>' + h(text) + '</span></button>').join('') + '</div></section>' : '';
    list.innerHTML = '<div class="welcome"><h2>' + h('homeTitle') + '</h2><div class="home-composer" id="homeComposer"></div><div class="quick-chips">' + chips + '</div>' + workflows + '</div>';
  }
  const home = list.classList.contains('empty');
  byId('chatPage').classList.toggle('home', home);
  if (home) byId('homeComposer').append(wrap);
  else if (wrap.parentElement !== byId('chatPage')) byId('chatPage').append(wrap);
  if (force || atEnd) scroll.scrollTop = scroll.scrollHeight;
}

function opts(values, current) {
  return values.map(({ value, label, group }) => '<option value="' + esc(value) + '"' + (String(value) === String(current) ? ' selected' : '') + (group ? ' data-group="' + esc(group) + '"' : '') + '>' + esc(label) + '</option>').join('');
}

function renderAttachments() {
  const area = byId('attachments');
  const assets = draftAssets.map(findAsset).filter(Boolean);
  area.hidden = assets.length === 0;
  area.innerHTML = assets.map((asset) => '<span class="attachment">' + icon(mediaType(asset) === 'image' ? 'image' : 'file') + '<span title="' + esc(asset.name) + '">' + esc(asset.name) + '</span><button type="button" class="icon-button" data-action="remove-asset" data-id="' + esc(asset.id) + '" data-label="removeAsset">' + icon('close') + '</button></span>').join('');
  translate(area);
}

function modelInputValues(current) {
  const type = mode === 'agent' ? 'chat' : mode;
  const query = modelQuery.trim().toLocaleLowerCase(locale);
  const candidates = models.models.filter((model) => model.type === type && model.enabled !== false && (!query || [model.name, model.model, model.provider].some((v) => String(v || '').toLocaleLowerCase(locale).includes(query))));
  if (current && !candidates.some((item) => item.id === current.id)) candidates.unshift(current);
  return candidates;
}

function renderComposer() {
  if (page !== 'chat') return;
  if (!modeEnabled(mode)) mode = ['chat', 'agent', 'image', 'video'].find(modeEnabled) || 'chat';
  const model = currentModel();
  const kinds = ['chat', 'agent', 'image', 'video'].filter(modeEnabled);
  // 不再单独选「模式」：所有接入的模型放在一个列表里，按探测到的能力分组；选生图模型就生图，选视频模型就生视频，选 Agent 就用 Agent
  byId('modeSelect').closest('label').hidden = true;
  const picker = byId('modelSelect');
  const current = mode === 'agent' ? 'agent|' + selectedAgent : mode + '|' + (model?.id || '');
  const label = (entry) => (entry.name || entry.model || entry.id) + (entry.name && entry.model && entry.name !== entry.model ? ' · ' + entry.model : '') + (entry.configured === false ? ' · ' + t('notConfigured') : '');
  const groups = kinds.map((kind) => {
    const items = kind === 'agent'
      ? summary.agents.map((agent) => ({ value: 'agent|' + agent.id, label: agent.name }))
      : models.models.filter((entry) => entry.type === kind && entry.enabled !== false && (entry.configured !== false || kind + '|' + entry.id === current)).map((entry) => ({ value: kind + '|' + entry.id, label: label(entry) }));
    return items.length ? '<optgroup label="' + esc(t('pick_' + kind)) + '">' + opts(items, current) + '</optgroup>' : '';
  }).join('');
  // 选项没变就不重建：每次输入、每次刷新都重建会让下拉框合上，模型多时也很卡
  const pickerHtml = groups || opts([{ value: '', label: t('noModel') }], '');
  if (renderComposer.pickerHtml !== pickerHtml || !picker.options.length) { picker.innerHTML = pickerHtml; renderComposer.pickerHtml = pickerHtml; }
  else if (picker.value !== current && [...picker.options].some((option) => option.value === current)) picker.value = current;
  picker.setAttribute('aria-label', t('model'));
  picker.title = mode === 'agent' ? t('pick_agent') : t('pick_' + mode);
  if (byId('composerText').dataset.mode !== mode) {
    byId('composerText').dataset.mode = mode;
    byId('composerText').dataset.placeholder = { chat: 'writeMessage', agent: 'agentPlaceholder', image: 'imagePlaceholder', video: 'videoPlaceholder' }[mode];
  }
  byId('composerText').placeholder = t(byId('composerText').dataset.placeholder);
  const active = activeTask();
  byId('stopSend').hidden = !active;
  byId('stopSend').dataset.id = active?.id || '';
  byId('send').disabled = !online || !modeEnabled(mode) || uploading || sent || !byId('composerText').value.trim() || !model || model.configured === false || (mode === 'agent' && !selectedAgent) || conversation?.archived === true;
  renderAttachments();
  composerHint();
}

function enumField(label, key, source, options) {
  if (!Array.isArray(source) || source.length === 0) return '';
  const values = source.map((item) => typeof item === 'object' ? { value: item.value, label: item.label || item.value } : { value: item, label: item });
  return '<label class="field"><span>' + h(label) + '</span><select data-param="' + key + '">' + opts([{ value: '', label: t('ratioDefault') }, ...values], options[key] || '') + '</select></label>';
}

function renderProperties() {
  const target = byId('propertyBody');
  if (page !== 'chat') {
    target.innerHTML = '<p class="empty-state">' + h('noProperties') + '</p>';
    return;
  }
  const model = currentModel();
  const parameters = readParams(model);
  const options = draftOptions.get(model?.id) || {};
  const referenceGuide = draftAssets.length > 1 && ['image', 'video'].includes(mode) ? '<p class="hint">' + h('onlyOneReference') + '</p>' : '';
  if (!model) {
    target.innerHTML = '<div class="property-group"><h3>' + h('model') + '</h3><p class="hint">' + h('unconfigured') + '</p>' + action('configureModel', 'model-settings', '', { variant: '' }) + '</div>';
    return;
  }
  const known = capabilityNames(model.capabilities);
  const unsupported = capabilityNames(Object.keys(model.capabilityFlags || {}).filter((key) => model.capabilityFlags[key] === false));
  const capabilityNote = [known.join(' · '), unsupported.length ? t('capabilitiesUnavailable', { value: unsupported.join(', ') }) : '',
    model.capabilityStatus === 'unknown' ? t('capabilitiesUnknown') : ''].filter(Boolean).map(esc).join(' · ');
  const identity = '<div class="property-group"><h3>' + h(mode === 'agent' ? 'agent' : 'model') + '</h3><div><div class="provider-name">' + esc(model.name || model.model) + '</div><p class="hint">' + esc(model.provider || '') + '</p></div>' +
    (capabilityNote ? '<p class="hint">' + capabilityNote + '</p>' : '') +
    (model.configured === false ? '<p class="hint row-error">' + h('unconfigured') + '</p>' : '');
  const filter = mode === 'agent' ? '' : '<label class="field"><span>' + h('searchModel') + '</span><input id="modelQuery" type="search" value="' + esc(modelQuery) + '"></label>';
  const setting = icon('settings') + h('modelAccess');
  const link = '<button type="button" class="button" data-action="model-settings">' + setting + '</button>';
  const capabilities = parameters.reference === true || hasCapability(model.capabilities, 'vision');
  const detail = enumField('size', 'size', parameters.size, options) + enumField('duration', 'duration', parameters.duration, options) + enumField('aspect', 'aspect_ratio', parameters.aspect_ratio, options) +
    enumField('quantity', 'n', Array.isArray(parameters.n) ? parameters.n : parameters.n === true ? [1, 2, 3, 4] : [], options) +
    (parameters.negative_prompt ? '<label class="field"><span>' + h('negative') + '</span><textarea data-param="negative_prompt" rows="2">' + esc(options.negative_prompt) + '</textarea></label>' : '');
  const reference = capabilities ? '<div class="property-group"><h3>' + h('references') + '</h3>' + referenceGuide + (draftAssets.length ? '<ul class="hint">' + draftAssets.map(findAsset).filter(Boolean).map((asset) => '<li>' + esc(asset.name) + '</li>').join('') + '</ul>' : '<p class="hint">' + h('noAttachments') + '</p>') + action('referenceAsset', 'pick-assets', '', { variant: '', iconName: 'image' }) + '</div>' : '';
  target.innerHTML = identity + filter + link + '</div>' + (detail ? '<div class="property-group"><h3>' + h('properties') + '</h3>' + detail + '</div>' : '') + reference;
}

function listRow(title, note, buttons, extra = '', mark = '') {
  return '<div class="list-row"><div class="row-main"><div class="row-title' + (mark ? ' mcp-row-title' : '') + '">' + mark + esc(title) + '</div>' +
    (note ? '<p class="row-meta">' + esc(note) + '</p>' : '') + extra + '</div><div class="button-row row-actions">' + buttons + '</div></div>';
}

function pageHeading(title, text, actionHtml = '') {
  return '<div class="page-heading"><div><h2>' + h(title) + '</h2><p>' + h(text) + '</p></div>' + actionHtml + '</div>';
}

function mediaGrid() {
  const query = assetQuery.trim().toLocaleLowerCase(locale);
  const visible = summary.assets.filter((asset) => (!assetType || mediaType(asset) === assetType) && (!assetProject || assetProject === asset.projectId) && (!query || String(asset.name || '').toLocaleLowerCase(locale).includes(query)));
  return visible.length ? '<div class="media-grid">' + visible.map((asset) => mediaCard(asset)).join('') + '</div>' : '<p class="empty-state">' + h(summary.assets.length ? 'noMatches' : 'assetEmpty') + '</p>';
}

function renderAssets() {
  const types = ['image', 'video', 'audio', 'customAttachment'].map((key) => ({ value: key, label: t(key) }));
  const projects = summary.projects.map((entry) => ({ value: entry.id, label: entry.name }));
  return pageHeading('assets', 'assetGuide', action('attachFile', 'upload-file', '', { variant: 'primary', iconName: 'plus' })) +
    '<div class="filter-bar"><input id="assetQuery" type="search" value="' + esc(assetQuery) + '" data-label="searchAssets" data-placeholder="searchAssets"><select id="assetType" data-label="allTypes">' +
    opts([{ value: '', label: t('allTypes') }, ...types], assetType) + '</select><select id="assetProject" data-label="project">' +
    opts([{ value: '', label: t('allProjects') }, ...projects], assetProject) + '</select></div><div id="assetResults">' + mediaGrid() + '</div>';
}

function renderProjects() {
  const list = summary.projects.map((entry) => {
    const chats = summary.conversations.filter((chat) => chat.projectId === entry.id).length;
    const assets = summary.assets.filter((asset) => asset.projectId === entry.id).length;
    return listRow(entry.name || t('noProject'), t('projectSummary', { chats, assets }), action('newChat', 'project-chat', entry.id) + action('openProject', 'project-assets', entry.id));
  }).join('');
  return pageHeading('projects', 'projectGuide', action('createProject', 'new-project', '', { variant: 'primary', iconName: 'plus' })) + '<div class="list-table">' + (list || '<p class="empty-state">' + h('projectEmpty') + '</p>') + '</div>';
}

function renderTasks() {
  const list = summary.tasks.map((task) => {
    const model = [task.provider, task.model].filter(Boolean).join(' · ');
    const time = [dateTime(task.createdAt, true), taskElapsed(task)].filter(Boolean).join(' · ');
    const error = task.error ? '<p class="row-error">' + esc(task.error) + '</p>' : '';
    const progress = typeof task.progress === 'number' && task.progress >= 0 && task.progress <= 100 ?
      '<progress max="100" value="' + Number(task.progress) + '" aria-label="' + h('activeTask') + '"></progress>' : '';
    return listRow(t(task.kind || 'activeTask'), [model, time].filter(Boolean).join(' · '), taskActions(task), statusHtml(task.status) + progress + error);
  }).join('');
  return pageHeading('tasks', 'taskGuide') + '<div class="list-table">' + (list || '<p class="empty-state">' + h('noTasks') + '</p>') + '</div>' + (globalThis.ikunWorkbench?.renderList() || '');
}

function renderAgents() {
  const list = summary.agents.map((agent) => {
    const tools = records(agent.tools).map((name) => ({ 'image.generate': t('flowImage'), 'video.generate': t('flowVideo'), mcp: t('mcpTool') }[name] || name)).join(' · ');
    const model = models.models.find((m) => m.connectionId === agent.connectionId || m.id === agent.modelId);
    return listRow(agent.name, [model?.name || model?.model, tools || t('noTools')].filter(Boolean).join(' · '),
      action('chat', 'start-agent', agent.id) + action('editAgent', 'edit-agent', agent.id) + action('removeAgent', 'delete-agent', agent.id, { variant: 'micro danger' }));
  }).join('');
  return pageHeading('agents', 'agentsGuide', '<div class="button-row">' + action('agentsFolder', 'st-open-folder', 'agents', { iconName: 'folder' }) + action('newAgent', 'new-agent', '', { variant: 'primary', iconName: 'plus' }) + '</div>') + '<div class="list-table">' + (list || '<p class="empty-state">' + h('agentEmpty') + '</p>') + '</div>';
}

function preferencesPanel() {
  return '<div class="setting-group"><h3>' + h('preferences') + '</h3><label class="field"><span>' + h('appearance') + '</span><select id="themeSelect" data-label="switchTheme">' +
    opts(['light', 'dark', 'system'].map((value) => ({ value, label: t(value) })), theme) +
    '</select></label><label class="field"><span>' + h('language') + '</span><select id="languageSelect" data-label="switchLanguage">' +
    opts([{ value: 'zh-CN', label: '简体中文' }, { value: 'en-US', label: 'English (US)' }], locale) + '</select></label></div>';
}

function desktopPanel() {
  const options = [['closeToTray', 'close-to-tray'], ['launchAtLogin', 'launch-at-login']];
  return '<div class="setting-group"><h3>' + h('desktop') + '</h3>' + (browserWithoutDesktop ? '<p class="hint">' + h('desktopOnly') + '</p>' :
    options.map(([field, command]) => '<label class="checkbox"><input type="checkbox" data-desktop="' + command + '"' + (desktopSettings[field] ? ' checked' : '') + '>' + h(field) + '</label>').join('')) + '</div>';
}

function providerPanel() {
  const groups = ['text', 'image', 'video'];
  const rows = providerSettings ? groups.map((kind) => {
    const connections = records(providerSettings.connections?.[kind]);
    const entries = connections.map((entry) => {
      const ref = kind + ':' + entry.id;
      const model = models.models.find((value) => value.connectionId === entry.id && value.model === entry.model);
      const modelCount = new Set([entry.model, ...records(entry.extraModels)].filter(Boolean)).size;
      const note = [entry.model, modelCount > 1 ? t('connectionModelCount', { count: modelCount }) : '',
        model?.configured === false ? t('notConfigured') : '', providerSettings.defaults?.[kind] === entry.id ? t('defaultModel') : ''].filter(Boolean).join(' · ');
      const edit = action('editConnection', 'edit-provider', ref);
      const check = action('testConnection', 'test-provider', ref);
      const remove = !entry.id.startsWith('legacy-') ? action('removeConnection', 'remove-provider', ref, { variant: 'micro danger' }) : '';
      return listRow(entry.name || entry.preset, note, edit + check + remove);
    }).join('');
    return '<div class="setting-group"><h3>' + h(kind === 'text' ? 'chat' : kind) + '</h3>' + action('addConnection', 'new-provider', kind, { variant: '', iconName: 'plus' }) + (entries ? '<div class="list-table provider-list">' + entries + '</div>' : '') + '</div>';
  }).join('') : '<div class="setting-group"><h3>' + h('providers') + '</h3><p class="hint">' + h('providerGuide') + '</p>' + action('loadConnections', 'load-providers', '', { variant: '' }) + '</div>';
  return rows + '<div class="setting-group"><h3>' + h('legacy') + '</h3><p class="hint">' + h('legacyGuide') + '</p><a class="button" href="/legacy.html">' + h('legacy') + icon('arrow') + '</a></div>';
}

async function loadProviders() {
  providerSettings = await api('/settings');
  await populateModels();
  if (page === 'settings' && settingsTab === 'providers') renderPage();
}

function providerEditor(ref, discoveredModel) {
  const [kind, entryId] = ref.split(':', 2);
  const presets = providerSettings?.presets?.[kind];
  if (!presets || !Object.keys(presets).length) return;
  const current = records(providerSettings.connections?.[kind]).find((entry) => entry.id === entryId);
  const first = Object.keys(presets)[0];
  const selected = Object.hasOwn(presets, current?.preset) ? current.preset : first;
  const preset = presets[selected];
  const isText = kind === 'text';
  const selectedModel = discoveredModel || current?.model || preset.model;
  const extraModels = [...new Set([...(current ? records(current.extraModels) : records(preset.extraModels)), current?.model])]
    .filter((model) => model && model !== selectedModel);
  const capabilityMode = discoveredModel && discoveredModel !== current?.model ? 'auto'
    : current?.capabilityMode || (Array.isArray(current?.capabilities) ? 'manual' : 'auto');
  const textSettings = '<label class="field"><span>' + h('extraModelIds') + '</span><textarea name="extraModels" rows="3" spellcheck="false" placeholder="' + h('extraModelsHint') + '">' + esc(extraModels.join('\n')) + '</textarea></label>' +
    '<div id="providerModelsPath"><label class="field"><span>' + h('modelsPath') + '</span><input name="modelsPath" value="' + esc(current?.modelsPath || '') + '" placeholder="/models" spellcheck="false"></label><p class="hint">' + h('modelsPathHint') + '</p></div>' +
    '<div id="providerCapabilities" class="stack"><label class="field"><span>' + h('capabilities') + '</span><select name="capabilityMode">' +
    opts([{ value: 'auto', label: t('capabilityAuto') }, { value: 'manual', label: t('capabilityManual') }], capabilityMode) +
    '</select></label><p class="hint">' + h('capabilityGuide') + '</p><div id="providerManualCapabilities" class="stack">' +
    capabilityLabels.map(([name, label]) => '<label class="checkbox"><input type="checkbox" name="capabilities" value="' + name + '"' +
      (hasCapability(current?.capabilities, name) ? ' checked' : '') + '>' + h(label) + '</label>').join('') + '</div></div>';
  const chatTemplate = JSON.stringify({ submitPath: '/chat', body: { model: '{{model}}', messages: '{{messages}}' }, resultPath: 'output.text' }, null, 2);
  showDialog(current ? 'editConnection' : 'addConnection',
    '<label class="field"><span>' + h('provider') + '</span><select name="preset" id="providerPreset">' + opts(Object.entries(presets).map(([value, data]) => ({ value, label: data.name })), selected) + '</select></label>' +
    '<label class="field"><span>' + h('connectionName') + '</span><input name="name" maxlength="100" value="' + esc(current?.name || preset.name) + '"></label>' +
    '<label class="field"><span>' + h('baseUrl') + '</span><input type="url" name="baseURL" value="' + esc(current?.baseURL || preset.baseURL) + '" required></label>' +
    '<label class="field"><span>' + h('modelId') + '</span><input name="model" value="' + esc(selectedModel) + '"></label>' +
    (isText ? '<p class="hint">' + h('modelIdDiscoveryHint') + '</p>' : '') +
    '<label class="field"><span>' + h('authentication') + '</span><select name="auth" id="providerAuth"></select></label>' +
    '<div id="providerKey" class="stack"><label class="field"><span>API Key</span><input type="password" name="apiKey" autocomplete="new-password" placeholder="' + h(current?.hasKey ? 'retainSecret' : 'apiKey') + '"></label></div>' +
    '<div id="providerJwt" class="stack"><label class="field"><span>Access Key</span><input name="accessKey" autocomplete="off" value="' + esc(current?.accessKey) + '"></label><label class="field"><span>API Secret</span><input type="password" name="apiSecret" autocomplete="new-password" placeholder="' + h(current?.hasSecret ? 'retainSecret' : 'apiKey') + '"></label></div>' +
    '<div id="providerCustom" class="stack"><label class="field"><span>' + h('protocolJson') + '</span><textarea name="custom" rows="7" spellcheck="false">' +
    esc(current?.custom ? JSON.stringify(current.custom, null, 2) : isText && selected === 'custom' ? chatTemplate : '') +
    '</textarea></label>' + (isText ? '<p class="hint">' + h('customChatGuide') + '</p>' : '') + '</div>' +
    (isText ? textSettings : '') +
    '<label class="checkbox"><input type="checkbox" name="setDefault"' + (providerSettings.defaults?.[kind] === entryId ? ' checked' : '') + '>' + h('setDefault') + '</label>',
    async (values) => {
      const body = {
        kind, id: entryId, preset: values.get('preset'), name: values.get('name').trim(), baseURL: values.get('baseURL').trim(), model: values.get('model').trim(),
        auth: values.get('auth'), apiKey: values.get('apiKey') || '', accessKey: values.get('accessKey') || '', apiSecret: values.get('apiSecret') || '',
        setDefault: values.has('setDefault')
      };
      if (isText) {
        body.extraModels = [...new Set(String(values.get('extraModels') || '').split(/\r?\n/).map((model) => model.trim()).filter(Boolean))]
          .filter((model) => model !== body.model);
        body.modelsPath = String(values.get('modelsPath') || '').trim();
        if (body.preset !== 'custom') {
          body.capabilityMode = values.get('capabilityMode') || 'auto';
          body.capabilities = values.getAll('capabilities');
        }
      }
      if (body.preset === 'custom') {
        try { body.custom = JSON.parse(values.get('custom')); } catch { throw new Error(t('invalidJson')); }
      }
      await api('/connections', { method: 'PUT', body });
      showToast(t('saved'));
      await loadProviders();
    }
  );
  const form = byId('dialogForm');
  const choose = byId('providerPreset');
  const authSelect = byId('providerAuth');
  const names = { bearer: 'Bearer', 'api-key': 'API Key header', none: t('noAuth'), 'kling-jwt': 'JWT' };
  const toggleInputs = (id, show) => {
    const group = byId(id);
    group.hidden = !show;
    group.querySelectorAll('input, textarea, select').forEach((field) => { field.disabled = !show; });
  };
  const changeCapabilities = () => {
    if (!isText) return;
    const compatible = choose.value !== 'custom';
    toggleInputs('providerModelsPath', true);
    toggleInputs('providerCapabilities', compatible);
    toggleInputs('providerManualCapabilities', compatible && form.elements.capabilityMode.value === 'manual');
  };
  const changeAuth = () => {
    toggleInputs('providerKey', ['bearer', 'api-key'].includes(authSelect.value));
    toggleInputs('providerJwt', authSelect.value === 'kling-jwt');
    toggleInputs('providerCustom', choose.value === 'custom');
    form.elements.model.required = !isText && choose.value !== 'custom';
    changeCapabilities();
  };
  const setAuth = (value) => {
    const options = ['bearer', 'api-key', 'none', ...(choose.value === 'kling-cn' ? ['kling-jwt'] : [])];
    authSelect.innerHTML = opts(options.map((id) => ({ value: id, label: names[id] })), value);
    changeAuth();
  };
  authSelect.addEventListener('change', changeAuth);
  if (isText) form.elements.capabilityMode.addEventListener('change', changeCapabilities);
  choose.addEventListener('change', () => {
    const next = presets[choose.value];
    for (const name of ['name', 'baseURL', 'model']) form.elements[name].value = next[name] || '';
    if (isText) {
      form.elements.extraModels.value = records(next.extraModels).join('\n');
      form.elements.modelsPath.value = next.modelsPath || '';
      form.elements.capabilityMode.value = 'auto';
      form.querySelectorAll('[name="capabilities"]').forEach((field) => { field.checked = false; });
      if (choose.value === 'custom' && !form.elements.custom.value.trim()) form.elements.custom.value = chatTemplate;
    }
    setAuth(next.auth);
  });
  setAuth(current?.auth || preset.auth);
}

async function testProvider(ref) {
  const [kind, id] = ref.split(':', 2);
  showToast(t('testingConnection'));
  const result = await api('/test', { method: 'POST', body: { kind, connectionId: id } });
  const catalog = Array.isArray(result.catalog) ? result.catalog : records(result.ids).map((id) => ({ id }));
  const present = records(providerSettings?.connections?.[kind]).find((entry) => entry.id === id);
  const saved = new Set([present?.model, ...records(present?.extraModels)].filter(Boolean));
  const selectable = catalog.filter((entry) => entry.selectable !== false);
  const canImport = kind === 'text' && selectable.some((entry) => !saved.has(entry.id));
  const list = catalog.map((entry) => foundModelRow(ref, kind, entry, saved)).join('');
  const explanation = result.verified === false ? t('connectionUnchecked') : t('connectionPassed', { count: catalog.length, time: result.ms ?? 0 });
  showDialog('testConnection',
    '<p>' + esc(explanation) + '</p>' +
    (result.hint ? '<p class="hint">' + esc(result.hint) + '</p>' : '') +
    (canImport ? '<p class="hint">' + h('importModelGuide') + '</p>' : '') +
    (list ? '<div class="list-table provider-list">' + list + '</div>' : ''),
    canImport ? async (values) => {
      const ids = values.getAll('discoveredModels');
      if (!ids.length) throw new Error(t('selectModelsToImport'));
      await api('/connections/text/' + asId(id) + '/models', { method: 'POST', body: { ids } });
      await loadProviders();
      showToast(t('importedModels', { count: ids.length }));
    } : undefined,
    { confirm: 'importModels' }
  );
}

function foundModelRow(ref, kind, entry, saved) {
  const capabilities = capabilityNames(entry.capabilities);
  const unsupported = capabilityNames(Object.keys(entry.capabilities || {}).filter((key) => entry.capabilities[key] === false));
  const title = entry.name && entry.name !== entry.id ? entry.name + ' · ' + entry.id : entry.id;
  const formatModalities = (values) => records(values).map((value) =>
    Object.hasOwn(i18n, 'modality_' + value) ? t('modality_' + value) : String(value)).join(', ');
  const input = formatModalities(entry.inputModalities);
  const output = formatModalities(entry.outputModalities);
  const note = [
    capabilities.length ? capabilities.join(', ') : unsupported.length ? '' : t('capabilitiesUnknown'),
    unsupported.length ? t('capabilitiesUnavailable', { value: unsupported.join(', ') }) : '',
    Number.isInteger(entry.contextWindow) && entry.contextWindow > 0
      ? t('contextWindow', { count: new Intl.NumberFormat(locale).format(entry.contextWindow) }) : '',
    input ? t('modelInputModalities', { value: input }) : '',
    output ? t('modelOutputModalities', { value: output }) : '',
    saved.has(entry.id) ? t('modelAlreadyAdded') : '',
    entry.selectable === false ? t('modelNotSelectable') : ''
  ].filter(Boolean).join(' · ');
  if (entry.selectable === false) return listRow(title, note, '');
  const makeDefault = action('chooseModelDefault', 'choose-found-model', ref + ':' + entry.id);
  const toImport = kind === 'text' && !saved.has(entry.id)
    ? '<label class="checkbox"><input type="checkbox" name="discoveredModels" value="' + esc(entry.id) + '">' + h('selectModel') + '</label>' : '';
  return listRow(title, note, toImport + makeDefault);
}

function featuresPanel() {
  const flags = [['agent', 'agents'], ['image', 'image'], ['video', 'video'], ['skills', 'skills'], ['mcp', 'mcp']];
  return '<div class="setting-group"><h3>' + h('featureSwitches') + '</h3>' +
    flags.map(([name, label]) => '<label class="checkbox"><input type="checkbox" data-feature="' + name + '"' + (summary.features[name] !== false ? ' checked' : '') + '> ' + h(label) + '</label>').join('') + '</div>';
}

function remoteLink(value, label, variant = 'micro') {
  let href;
  try { href = new URL(value); } catch { return ''; }
  if (href.protocol !== 'https:' || href.username || href.password) return '';
  return '<a class="button ' + variant + '" href="' + esc(href.href) + '" rel="noopener noreferrer" target="_blank">' + esc(label) + icon('arrow') + '</a>';
}

function catalogName(entry) {
  return locale === 'en-US' ? entry.enName || entry.name : entry.name || entry.enName;
}

function catalogDescription(entry) {
  return locale === 'en-US' ? entry.enDescription || entry.description : entry.description || entry.enDescription;
}

function categoryLabel(kind, value) {
  const key = (kind === 'mcp' ? 'serviceCategory_' : 'skillCategory_') + value;
  return i18n[key] ? t(key) : value || t('categoryOther');
}

function matchesCatalog(entry, query, extra = []) {
  const needle = query.trim().normalize('NFKC').toLocaleLowerCase(locale);
  if (!needle) return true;
  const metadata = [entry.name, entry.enName, entry.description, entry.enDescription, entry.id, entry.dir, ...extra]
    .filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase(locale);
  return metadata.includes(needle);
}

function catalogCategories(kind) {
  const state = catalog[kind];
  const rows = state.rows || [];
  const scopedRows = kind === 'skills' && state.source ? rows.filter((row) => row.source === state.source) : rows;
  return Array.from(new Set(scopedRows.map((entry) => entry.category).filter(Boolean)))
    .map((value) => ({ value, label: categoryLabel(kind, value) }));
}

function catalogCategoryOptions(kind) {
  const state = catalog[kind];
  const options = catalogCategories(kind);
  if (!options.some(({ value }) => value === state.category)) state.category = '';
  return opts([{ value: '', label: t('allCategories') }, ...options], state.category);
}

function catalogFilters(kind, selectKey, choices) {
  const state = catalog[kind];
  const keys = { mcp: 'searchMcp', skills: 'searchSkills' };
  const availability = [['', 'mcpAnyAvailability'], ['oauth', 'mcpOAuthAvailable'], ['configure', 'mcpConfigurable'], ['guide', 'mcpGuideOnly']];
  return '<div class="catalog-filters">' +
    '<label class="catalog-search">' + icon('search') + '<input id="' + kind + 'CatalogQuery" type="search" value="' + esc(state.query) + '" data-label="' + keys[kind] + '" data-placeholder="' + keys[kind] + '"></label>' +
    '<select id="' + kind + 'CatalogCategory" data-label="allCategories">' + catalogCategoryOptions(kind) + '</select>' +
    '<select id="' + kind + 'CatalogScope" data-label="' + selectKey + '">' + opts(choices.map(([value, label]) => ({ value, label: t(label) })), kind === 'mcp' ? state.region : state.source) + '</select>' +
    (kind === 'mcp' ? '<select id="mcpCatalogAvailability" data-label="mcpAnyAvailability">' +
      opts(availability.map(([value, label]) => ({ value, label: t(label) })), state.availability) + '</select>' : '') + '</div>';
}

function catalogMessage(kind, emptyKey) {
  const state = catalog[kind];
  if (state.busy || state.rows === null && !state.error) return '<p class="empty-state" role="status">' + h('catalogLoading') + '</p>';
  if (state.error) return '<div class="empty-state catalog-empty"><p class="row-error" role="status">' + esc(state.error) + '</p>' + action('catalogRetry', 'retry-catalog', kind, { variant: '' }) + '</div>';
  return '<p class="empty-state">' + h(emptyKey) + '</p>';
}

const mcpProviderMarks = {
  bailian: '百炼', zhipu: 'GLM', baidu: '百度', amap: '高德', tencent: '腾讯',
  fal: 'fal', exa: 'Exa', tavily: 'Ta', perplexity: 'Px', firecrawl: 'Fc',
  openai: 'OA', microsoft: 'MS', context7: 'C7', runway: 'RW', elevenlabs: '11',
  figma: 'Fi', notion: 'N', canva: 'Ca', google: 'G', minimax: 'MM',
  volcengine: '火山', lark: '飞书', kimi: 'Ki', deepseek: 'DS'
};

function mcpMark(id) {
  const family = String(id || '').split('-')[0];
  if (family === 'github') return '<span class="catalog-icon catalog-icon--github" aria-hidden="true">' + icon('github') + '</span>';
  const mark = Object.hasOwn(mcpProviderMarks, family) ? mcpProviderMarks[family] : '';
  return mark
    ? (typeof serviceIcon === 'function' ? serviceIcon(family, mark) : '<span class="catalog-icon catalog-icon--service" aria-hidden="true">' + esc(mark) + '</span>')
    : '<span class="catalog-icon catalog-icon--mcp" aria-hidden="true">' + icon('mcp') + '</span>';
}

function mcpEntryMode(entry) {
  if (entry.guideOnly) return 'guide';
  if (entry.oauthAvailable === true) return 'oauth';
  return entry.auth === 'oauth' ? 'guide' : 'configure';
}

function renderMcpConnections() {
  const enabled = summary.features.mcp !== false;
  const transportKeys = { stdio: 'mcpStdio', http: 'mcpHttp', sse: 'mcpSse' };
  const items = summary.mcpServers.map((entry) => {
    const check = entry.enabled === false ? { status: 'disabled' } : mcpTests.get(entry.id) || { status: 'mcpUntested' };
    const badgeType = { mcpReachable: 'completed', mcpUnreachable: 'failed', discovering: 'running' }[check.status];
    const badge = '<span class="status ' + (badgeType || '') + '" aria-live="polite">' + h(check.status, { count: check.count }) + '</span>';
    const error = check.error ? '<p class="row-error">' + esc(check.error) + '</p>' : '';
    const note = [t(transportKeys[entry.transport] || 'mcpHttp'), entry.transport === 'stdio' ? entry.command : entry.url].filter(Boolean).join(' · ');
    const settings = entry.auth === 'oauth'
      ? (entry.presetId ? action('mcpOAuthAgain', 'mcp-oauth', entry.presetId, { disabled: !enabled }) : '')
      : action('editMcp', 'edit-mcp', entry.id, { disabled: !enabled });
    const controls = action('mcpFindTools', 'mcp-tools', entry.id, { disabled: !enabled || entry.enabled === false || check.status === 'discovering' }) +
      settings + action('removeMcp', 'remove-mcp', entry.id, { variant: 'micro danger' });
    const oauthBadge = entry.oauthAuthorized ? '<span class="status completed">' + h('mcpOAuthConnected') + '</span>' : '';
    return listRow(entry.name, note, controls, oauthBadge + badge + error, mcpMark(entry.presetId));
  }).join('');
  return '<div class="list-table catalog-connections">' + (items || '<p class="empty-state">' + h('mcpEmpty') + '</p>') + '</div>';
}

function mcpResults() {
  const { rows, query, region, category, availability } = catalog.mcp;
  if (!rows) return catalogMessage('mcp', 'mcpCatalogueEmpty');
  const found = rows.filter((entry) => (!region || entry.region === region) && (!category || entry.category === category) &&
    (!availability || mcpEntryMode(entry) === availability) &&
    matchesCatalog(entry, query, [categoryLabel('mcp', entry.category), entry.url]));
  if (!found.length) return catalogMessage('mcp', rows.length ? 'noMatches' : 'mcpCatalogueEmpty');
  const auth = { bearer: 'mcpAuthBearer', none: 'noAuth', oauth: 'mcpAuthOAuth', query: 'mcpAuthKey', header: 'mcpAuthHeader', manual: 'mcpAuthManual' };
  return '<div class="catalog-grid">' + found.map((entry) => {
    const id = entry.id;
    const name = catalogName(entry);
    const installed = summary.mcpServers.find((connection) => connection.presetId === entry.id);
    const metadata = [t(entry.region === 'cn' ? 'regionChina' : 'regionGlobal'), categoryLabel('mcp', entry.category), t(auth[entry.auth] || 'mcpAuthManual')];
    const docs = remoteLink(entry.docs, t('officialDocs'));
    const mode = mcpEntryMode(entry);
    let use = '';
    if (mode === 'oauth') use = action(installed?.oauthAuthorized ? 'mcpOAuthAgain' : 'mcpOAuthLogin', 'mcp-oauth', id, { variant: 'micro primary' });
    else if (mode === 'configure') use = installed
      ? action('editMcp', 'edit-mcp', installed.id)
      : action('useService', 'use-mcp-preset', id, { variant: 'micro primary' });
    return '<article class="catalog-card"><div class="catalog-card-head">' + mcpMark(id) + '<div><h3>' + esc(name) + '</h3>' +
      '<p class="catalog-meta">' + metadata.map(esc).join(' · ') + '</p></div></div><p class="catalog-description">' + esc(catalogDescription(entry)) + '</p>' +
      (mode === 'guide' ? '<p class="hint">' + h('mcpGuideOnly') + '</p>' : '') + '<div class="button-row catalog-actions">' + use + docs + '</div></article>';
  }).join('') + '</div>';
}

function renderMcpServices() {
  const enabled = summary.features.mcp !== false;
  return pageHeading('mcpServices', enabled ? 'mcpServicesGuide' : 'featureDisabled',
    action('newMcp', 'new-mcp', '', { variant: 'primary', iconName: 'plus', disabled: !enabled })) +
    '<section class="catalog-section" aria-labelledby="connectionsHeading"><h3 id="connectionsHeading">' + h('yourConnections') + '</h3>' + renderMcpConnections() + '</section>' +
    (enabled ? '<section class="catalog-section" aria-labelledby="mcpCatalogueHeading"><div class="catalog-section-heading"><h3 id="mcpCatalogueHeading">' + h('mcpCatalogue') + '</h3><p>' + h('mcpCatalogueGuide') + '</p></div>' +
      catalogFilters('mcp', 'allRegions', [['', 'allRegions'], ['cn', 'regionChina'], ['global', 'regionGlobal']]) + '<div id="mcpCatalogResults">' + mcpResults() + '</div></section>' : '');
}

function mcpPanel() {
  return '<div class="setting-group"><h3>' + h('mcpServices') + '</h3><p class="hint">' + h('mcpServicesGuide') + '</p>' +
    action('openMcpServices', 'open-mcp-services', '', { variant: '', iconName: 'arrow' }) + '</div>';
}

function skillsResults() {
  const { rows, query, category, source } = catalog.skills;
  if (!rows) return catalogMessage('skills', 'skillsEmpty');
  const sourceKey = { github: 'skillGithub', builtin: 'skillBuiltin', local: 'skillLocal' };
  const found = rows.filter((entry) => (!source || entry.source === source) && (!category || entry.category === category) &&
    matchesCatalog(entry, query, [categoryLabel('skills', entry.category), entry.category, entry.repo, entry.sourceRepo, t(sourceKey[entry.source] || 'skillLocal')]));
  if (!found.length) return catalogMessage('skills', source === 'local' && !query && !category ? 'skillsEmpty' : 'noMatches');
  return '<div class="catalog-grid">' + found.map((skill) => {
    const github = skill.source === 'github';
    const badge = '<span class="catalog-icon' + (github ? ' catalog-icon--github' : '') + '">' + icon(github ? 'github' : 'skills') + '</span>';
    const meta = [github ? skill.repo : t(sourceKey[skill.source] || 'skillLocal'), categoryLabel('skills', skill.category), skill.sourceRepo].filter(Boolean);
    const controls = github
      ? action('previewGithubSkill', 'preview-github-skill', skill.id) + remoteLink(skill.url, t('viewGithubSkill'))
      : action('openSkill', 'preview-skill', skill.dir);
    return '<article class="catalog-card"><div class="catalog-card-head">' + badge + '<div><h3>' + esc(catalogName(skill)) + '</h3><p class="catalog-meta">' +
      meta.map(esc).join(' · ') + '</p></div></div><p class="catalog-description">' + esc(catalogDescription(skill)) +
      '</p><div class="button-row catalog-actions">' + controls + '</div></article>';
  }).join('') + '</div>';
}

function renderSkillsPlaza() {
  const enabled = summary.features.skills !== false;
  const sources = catalog.skills.sources.map((source) =>
    '<li><div><strong>' + esc(catalogName(source)) + '</strong><p>' + esc(catalogDescription(source)) + '</p></div>' + remoteLink(source.url, t('openSkillSource')) + '</li>'
  ).join('');
  return pageHeading('skillsPlaza', enabled ? 'skillsPlazaGuide' : 'featureDisabled',
    action('importSkill', 'import-skill', '', { variant: 'primary', iconName: 'plus', disabled: !enabled })) +
    (enabled ? catalogFilters('skills', 'allSources', [['github', 'skillGithub'], ['builtin', 'skillBuiltin'], ['local', 'skillLocal'], ['', 'allSources']]) +
      '<div id="skillsCatalogResults">' + skillsResults() + '</div>' +
      (sources ? '<section class="catalog-section catalog-sources"><h3>' + h('skillSources') + '</h3><ul>' + sources + '</ul></section>' : '') : '');
}

function refreshCatalogueResults(kind) {
  const results = byId(kind + 'CatalogResults');
  if (results) results.innerHTML = kind === 'mcp' ? mcpResults() : skillsResults();
}

async function loadCatalogue(kind, force = false) {
  const state = catalog[kind];
  if (!state || state.busy || (state.rows !== null && !force) || summary.features[kind] === false) return;
  state.busy = true;
  state.error = '';
  refreshCatalogueResults(kind);
  try {
    const result = await api(kind === 'mcp' ? '/studio/mcp/presets' : '/skills');
    state.rows = kind === 'mcp' ? records(result?.presets) : [...records(result?.github), ...records(result?.skills)];
    if (kind === 'skills') state.sources = records(result?.sources);
    if (state.category && !state.rows.some((entry) => entry.category === state.category)) state.category = '';
  } catch (error) {
    state.rows = null;
    state.error = error.message;
  } finally {
    state.busy = false;
    if (page === kind) {
      const input = byId(kind + 'CatalogQuery');
      const restore = document.activeElement === input;
      const caret = input?.selectionStart;
      renderPage();
      if (restore) {
        const fresh = byId(kind + 'CatalogQuery');
        fresh?.focus({ preventScroll: true });
        if (Number.isInteger(caret)) fresh?.setSelectionRange(caret, caret);
      }
    }
  }
}

function renderSettings() {
  const extra = globalThis.ikunSettings || {};
  const sections = {
    preferences: () => preferencesPanel() + (extra.general?.() || ''),
    desktop: desktopPanel,
    providers: providerPanel,
    tools: mcpPanel,
    featureSwitches: featuresPanel,
    about: () => extra.about?.() || '<div class="setting-group"><img src="/icon.png" width="56" height="56" alt=""><h3>IKUN Studio</h3><p class="hint">' + h('aboutGuide') + '</p></div>',
    ...extra.sections
  };
  const tabs = ['preferences', 'creative', 'providers', 'network', 'editing', 'notifications', 'storage', 'desktop', 'tools', 'featureSwitches', 'about'].filter((tab) => sections[tab]);
  if (!sections[settingsTab]) settingsTab = 'preferences';
  if (extra.renderLayout) return extra.renderLayout(sections, settingsTab);
  return pageHeading('settings', 'settingsGuide') +
    '<div class="settings-layout"><nav class="settings-navigation" aria-label="' + h('settings') + '">' + tabs.map((tab) => '<button type="button" class="nav-item' + (settingsTab === tab ? ' current' : '') + '" data-action="settings-tab" data-id="' + tab + '"' + (settingsTab === tab ? ' aria-current="page"' : '') + '>' + h(tab) + '</button>').join('') + '</nav><div class="settings-content">' + sections[settingsTab]() + '</div></div>';
}

function renderPage() {
  const content = byId('contentPage');
  const chat = page === 'chat';
  byId('chatPage').hidden = !chat;
  content.hidden = chat;
  if (chat) return;
  const views = { assets: renderAssets, projects: renderProjects, tasks: renderTasks, agents: renderAgents, mcp: renderMcpServices, skills: renderSkillsPlaza, settings: renderSettings, ...globalThis.ikunWorkbench?.views };
  if (!views[page]) return;
  content.classList.remove('bleed');
  content.innerHTML = '<div class="content-inner">' + views[page]() + '</div>';
  translate(content);
  globalThis.ikunWorkbench?.mounted(page, content);
}

function renderService() {
  const status = byId('serviceStatus');
  status.classList.toggle('online', online);
  status.classList.toggle('offline', !online);
  status.lastElementChild.dataset.i18n = online ? 'online' : 'offline';
  status.lastElementChild.textContent = t(online ? 'online' : 'offline');
  status.title = t(online ? 'online' : 'offline');
}

function renderAll() {
  renderTitle();
  renderService();
  renderHistory();
  renderPage();
  renderComposer();
  renderMessages();
  renderProperties();
}

function hydrateSummary(value) {
  if (!value) return;
  summary = {
    projects: records(value.projects), conversations: records(value.conversations), assets: records(value.assets), tasks: records(value.tasks),
    agents: records(value.agents), features: value.features || {}, mcpServers: records(value.mcpServers)
  };
  if (selectedAgent && !summary.agents.some((agent) => agent.id === selectedAgent)) selectedAgent = '';
}

async function populateModels() {
  const value = await api('/models');
  models = { models: records(value?.models), defaults: value?.defaults || {} };
}

async function refresh({ all = false } = {}) {
  if (refreshBusy) return;
  refreshBusy = true;
  const before = {
    history: JSON.stringify(summary.conversations), tasks: JSON.stringify(summary.tasks), assets: JSON.stringify(summary.assets),
    agents: JSON.stringify(summary.agents), projects: JSON.stringify(summary.projects), mcp: JSON.stringify(summary.mcpServers), online,
    features: JSON.stringify(summary.features)
  };
  try {
    const value = await api('/studio');
    hydrateSummary(value);
    online = true;
    if (all) {
      if (['zh-CN', 'en-US'].includes(value?.settings?.locale)) locale = value.settings.locale;
      if (['light', 'dark', 'system'].includes(value?.settings?.theme)) theme = value.settings.theme;
      localPrefs();
      syncDesktopAppearance();
      await populateModels();
    } else if (!models.models.length) {
      await populateModels();
    }
    if (conversationId && page === 'chat') {
      const id = conversationId;
      const result = await api('/studio/conversations/' + asId(id));
      if (id === conversationId) {
        conversation = result.conversation;
        messages = records(result.messages);
        contextInfo = result.context || null;
        renderContextMeter();
      }
    }
    if (all) applyPreferences();
    else {
      renderService();
      if (JSON.stringify(summary.conversations) !== before.history || JSON.stringify(summary.tasks) !== before.tasks || JSON.stringify(summary.assets) !== before.assets) renderHistory();
      if (page === 'chat') {
        renderTitle();
        renderMessages();
        if (!before.online || JSON.stringify(summary.features) !== before.features) {
          renderComposer();
          renderProperties();
        }
        byId('stopSend').hidden = !activeTask();
        byId('stopSend').dataset.id = activeTask()?.id || '';
      } else if (page === 'tasks' && JSON.stringify(summary.tasks) !== before.tasks ||
        page === 'assets' && JSON.stringify(summary.assets) !== before.assets ||
        page === 'agents' && JSON.stringify(summary.agents) !== before.agents ||
        page === 'projects' && JSON.stringify(summary.projects) !== before.projects ||
        (page === 'mcp' || page === 'settings' && settingsTab === 'tools') && JSON.stringify(summary.mcpServers) !== before.mcp) renderPage();
    }
  } catch (error) {
    online = false;
    renderService();
  if (page === 'chat') renderComposer();
    if (all) showToast(error.message || t('offline'), true);
  } finally {
    refreshBusy = false;
  }
}

function selectPage(target) {
  if (target === 'agents' && !modeEnabled('agent')) return;
  if (page !== target) globalThis.ikunWorkbench?.leave(page);
  page = target;
  renderTitle();
  byId('jobPill').hidden = target === 'tasks' || byId('jobCount').hidden;
  renderPage();
  renderComposer();
  renderProperties();
  if (['mcp', 'skills'].includes(target)) void loadCatalogue(target);
  void globalThis.ikunWorkbench?.enter(target);
}

function setDraft(text) {
  byId('composerText').value = text;
  draftRetry = null;
  renderComposer();
}

function selectMode(value) {
  if (!modeEnabled(value)) return;
  mode = value;
  modelQuery = '';
  if (mode === 'agent' && !selectedAgent) selectedAgent = summary.agents[0]?.id || '';
  draftRetry = null;
  renderComposer();
  renderProperties();
}

function beginDraft({ project = globalThis.ikunApp?.settings?.creative?.projectId || '', preserveMode = true } = {}) {
  selectionVersion += 1;
  conversationId = null;
  conversation = null;
  messages = [];
  projectId = project;
  draftAssets = [];
  draftRetry = null;
  if (!preserveMode) mode = 'chat';
  selectPage('chat');
  setDraft('');
  renderHistory();
  renderMessages(true);
  renderProperties();
  byId('composerText').focus();
}

async function loadConversation(id, { keepDraft = false } = {}) {
  const version = ++selectionVersion;
  const result = await api('/studio/conversations/' + asId(id));
  if (version !== selectionVersion) return;
  conversationId = id;
  conversation = result.conversation;
  messages = records(result.messages);
  contextInfo = result.context || null;
  projectId = conversation?.projectId || '';
  if (!keepDraft) {
    draftAssets = [];
    setDraft('');
  }
  selectPage('chat');
  renderHistory();
  renderMessages(true);
}

function appendAsset(id) {
  if (!id || !findAsset(id) || draftAssets.includes(id)) return;
  draftAssets.push(id);
  draftRetry = null;
  selectPage('chat');
  renderComposer();
  renderProperties();
  byId('composerText').focus();
}

function showDialog(title, html, handler, { confirm = 'save', rawTitle = false } = {}) {
  const dialog = byId('dialog');
  if (dialog.open) dialog.close();
  dialog.classList.remove('wide');
  byId('dialogTitle').textContent = rawTitle ? title : t(title);
  byId('dialogBody').innerHTML = html;
  const button = byId('dialogConfirm');
  button.hidden = !handler;
  button.disabled = false;
  button.dataset.i18n = confirm;
  dialogAction = handler;
  translate(dialog);
  dialog.showModal();
}

function closeDialog() {
  const dialog = byId('dialog');
  if (dialog.open) dialog.close();
}

function taskDetails(id) {
  const task = summary.tasks.find((value) => value.id === id);
  if (!task) return;
  const pairs = [
    ['taskId', task.id], ['taskProviderId', task.remoteId], ['provider', task.provider], ['model', task.model],
    ['taskCreated', dateTime(task.createdAt, true)], ['taskUpdated', dateTime(task.updatedAt, true)], ['elapsed', taskElapsed(task)]
  ];
  const detail = pairs.filter(([, v]) => v).map(([key, value]) => '<div><strong>' + h(key) + '</strong><p class="hint" style="overflow-wrap:anywhere">' + esc(value) + '</p></div>').join('');
  showDialog('executionLog', statusHtml(task.status) + detail + (task.error ? '<p class="row-error">' + esc(task.error) + '</p>' : ''));
}

function pickAssets() {
  const options = summary.assets.map((asset) => '<button type="button" data-action="dialog-asset" data-id="' + esc(asset.id) + '"><span>' + esc(asset.name || t(mediaType(asset))) + '</span><span class="muted">' + h(mediaType(asset)) + '</span></button>').join('');
  showDialog('referenceAsset', options ? '<div class="dialog-list">' + options + '</div>' : '<p class="empty-state">' + h('assetEmpty') + '</p>');
}

function previewAsset(id) {
  const asset = findAsset(id);
  if (!asset) return;
  const url = assetUrl(asset.url);
  if (mediaType(asset) === 'image' && url) {
    const source = esc(url);
    showDialog(asset.name || t('preview'), '<img class="preview-image" src="' + source + '" alt="' + esc(asset.name || '') + '"><div class="button-row"><a class="button" download="' + esc(asset.name) + '" href="' + source + '">' + h('download') + '</a>' + action('reference', 'dialog-asset', id) + action('toVideo', 'to-video', id) + '</div>', undefined, { rawTitle: true });
  } else showDialog(asset.name || t('preview'), mediaCard(asset), undefined, { rawTitle: true });
}

function projectEditor() {
  showDialog('createProject', '<label class="field"><span>' + h('projectName') + '</span><input name="name" required maxlength="120" autofocus></label>', async (data) => {
    await api('/studio/projects', { method: 'POST', body: { name: data.get('name').trim() } });
    await refresh();
    renderPage();
  });
}

function editConversation() {
  if (!conversation) return;
  const title = storyTitle(conversation);
  const values = [{ value: '', label: t('noProject') }, ...summary.projects.map((entry) => ({ value: entry.id, label: entry.name }))];
  showDialog('conversationOptions', '<label class="field"><span>' + h('conversationName') + '</span><input name="title" value="' + esc(title) + '" maxlength="160" required autofocus></label><label class="field"><span>' + h('project') + '</span><select name="project">' + opts(values, conversation.projectId || '') + '</select></label><div class="button-row">' +
    action(conversation.archived ? 'restore' : 'archive', 'archive-chat', conversation.id) + action('delete', 'delete-chat', conversation.id, { variant: 'micro danger' }) + '</div>', async (data) => {
    const next = await api('/studio/conversations/' + asId(conversation.id), { method: 'PATCH', body: { title: data.get('title').trim(), projectId: data.get('project') } });
    if (next?.id) conversation = next;
    await refresh();
    projectId = conversation?.projectId || '';
    renderTitle();
  });
}

async function agentEditor(id) {
  const current = summary.agents.find((agent) => agent.id === id);
  const chatModels = models.models.filter((value) => value.type === 'chat');
  const values = [{ value: '', label: t('ratioDefault') }, ...chatModels.map((value) => ({ value: value.connectionId || value.id, label: value.name || value.model }))];
  const tools = [['image.generate', 'flowImage'], ['video.generate', 'flowVideo'], ['mcp', 'mcpTool']];
  const available = tools.filter(([tool]) => summary.features[tool.split('.')[0]] !== false);
  const skillsResult = summary.features.skills === false ? null : await api('/skills').catch(() => null);
  const skills = records(skillsResult?.skills);
  const allowedSkills = [...new Map(skills.filter((skill) => skill.dir).map((skill) => [skill.dir, skill])).values()];
  const skillControl = allowedSkills.length ? '<div class="stack"><strong>' + h('skills') + '</strong><p class="hint">' + h('skillLimit') + '</p><label class="field"><span class="sr-only">' + h('skills') + '</span><select multiple name="skills" size="5">' +
    allowedSkills.map((skill) => '<option value="' + esc(skill.dir) + '"' + (current?.skills?.includes(skill.dir) ? ' selected' : '') + '>' + esc(skill.name || skill.dir) + '</option>').join('') + '</select></label></div>' : '';
  showDialog(current ? 'editAgent' : 'newAgent', '<label class="field"><span>' + h('agentName') + '</span><input name="name" required maxlength="100" value="' + esc(current?.name) + '" autofocus></label>' +
    '<label class="field"><span>' + h('agentPrompt') + '</span><textarea name="system" rows="6" required>' + esc(current?.system) + '</textarea></label>' +
    '<label class="field"><span>' + h('model') + '</span><select name="connectionId">' + opts(values, current?.connectionId || '') + '</select></label>' +
    '<div class="stack"><strong>' + h('agentTools') + '</strong>' + available.map(([name, key]) => '<label class="checkbox"><input type="checkbox" name="tools" value="' + name + '"' + (current?.tools?.includes(name) ? ' checked' : '') + '>' + h(key) + '</label>').join('') + '</div>' + skillControl, async (data) => {
      const selectedSkills = allowedSkills.length ? data.getAll('skills') : records(current?.skills);
      if (selectedSkills.length > 4) throw new Error(t('skillLimit'));
      const body = { name: data.get('name').trim(), system: data.get('system'), connectionId: data.get('connectionId') || undefined, tools: data.getAll('tools'), skills: selectedSkills };
      if (current) body.id = current.id;
      await api('/studio/agents', { method: 'PUT', body });
      await refresh();
      renderPage();
    });
}

function mcpEditor(id, presetId) {
  if (summary.features.mcp === false) return;
  const current = summary.mcpServers.find((mcp) => mcp.id === id);
  if (current?.auth === 'oauth') return startMcpOauth(current.presetId);
  const preset = catalog.mcp.rows?.find((entry) => entry.id === (presetId || current?.presetId));
  if (preset && mcpEntryMode(preset) !== 'configure' && !current) return;
  const header = current ? current.tokenHeader : preset?.tokenHeader;
  const query = current ? current.tokenQuery : preset?.tokenQuery;
  const keepSecret = current?.hasToken ? 'retainSecret' : 'optional';
  const auth = query || !current && preset?.auth === 'query' ? 'query' :
    header ? 'header' : current?.hasToken || !current && preset?.auth === 'bearer' ? 'bearer' : 'none';
  const authChoices = [['none', 'noAuth'], ['bearer', 'mcpAuthBearer'], ['header', 'mcpAuthHeader'], ['query', 'mcpAuthKey']];
  const transports = [['http', 'mcpHttp'], ['sse', 'mcpSse'], ['stdio', 'mcpStdio']];
  const credentialName = preset && (locale === 'en-US' ? preset.enCredential || preset.credential : preset.credential || preset.enCredential);
  const intro = preset ? '<div class="catalog-editor-intro"><p class="hint">' + esc(catalogDescription(preset)) + '</p>' + remoteLink(preset.docs, t('officialDocs')) + '</div>' : '';
  showDialog(current ? 'editMcp' : 'newMcp', intro + '<label class="field"><span>' + h('mcpName') + '</span><input name="name" required maxlength="100" value="' + esc(current?.name || (preset ? catalogName(preset) : '')) + '" autofocus></label>' +
    '<label class="field"><span>' + h('mcpTransport') + '</span><select id="mcpTransport" name="transport">' + opts(transports.map(([value, label]) => ({ value, label: t(label) })), current?.transport || preset?.transport || 'http') + '</select></label>' +
    '<div id="mcpHttpFields" class="stack"><label class="field"><span>' + h('mcpUrl') + '</span><input type="url" name="url" value="' + esc(current?.url || preset?.url) + '" placeholder="http://127.0.0.1:8765/mcp"></label>' +
    '<label class="field"><span>' + h('authentication') + '</span><select id="mcpAuth" name="mcpAuth">' + opts(authChoices.map(([value, label]) => ({ value, label: t(label) })), auth) + '</select></label>' +
    '<label id="mcpTokenHeader" class="field"><span>' + h('mcpHeaderName') + '</span><input name="tokenHeader" spellcheck="false" value="' + esc(header) + '" placeholder="X-API-Key"></label>' +
    '<label id="mcpTokenQuery" class="field"><span>' + h('mcpQueryName') + '</span><input name="tokenQuery" spellcheck="false" value="' + esc(query) + '" placeholder="key"></label>' +
    '<label id="mcpToken" class="field"><span>' + esc(credentialName || t('mcpCredential')) + '</span><input type="password" name="token" autocomplete="new-password" placeholder="' + h(keepSecret) + '"></label><p class="hint">' + h('mcpSecretGuide') + '</p></div>' +
    '<div id="mcpStdioFields" class="stack"><label class="field"><span>' + h('mcpCommand') + '</span><input name="command" value="' + esc(current?.command) + '" placeholder="C:\\Tools\\server.exe"></label><label class="field"><span>' + h('mcpArgs') + '</span><textarea name="args" rows="4">' + esc(records(current?.args).join('\n')) + '</textarea></label></div>' +
    '<label class="checkbox"><input type="checkbox" name="enabled"' + (current?.enabled !== false ? ' checked' : '') + '>' + h('mcpEnabled') + '</label>', async (data) => {
      const transport = data.get('transport');
      const body = { name: data.get('name').trim(), transport, enabled: data.has('enabled') };
      if (preset?.id || current?.presetId) body.presetId = preset?.id || current.presetId;
      if (current) body.id = current.id;
      if (transport !== 'stdio') {
        const method = data.get('mcpAuth');
        body.url = data.get('url').trim();
        body.token = data.get('token')?.trim() || '';
        body.tokenHeader = method === 'header' ? data.get('tokenHeader').trim() : '';
        body.tokenQuery = method === 'query' ? data.get('tokenQuery').trim() : '';
        if (method === 'none') body.clearToken = true;
      } else {
        body.command = data.get('command').trim();
        body.args = data.get('args').split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
      }
      const saved = await api('/studio/mcp', { method: 'PUT', body });
      const entry = saved?.connection || saved;
      if (entry?.id) {
        mcpTests.delete(entry.id);
        summary.mcpServers = [entry, ...summary.mcpServers.filter((item) => item.id !== entry.id)];
      }
      await refresh();
      renderPage();
    });
  updateMcpFields();
}

function updateMcpFields() {
  const kind = byId('mcpTransport')?.value;
  if (!kind) return;
  const remote = kind !== 'stdio';
  const auth = byId('mcpAuth').value;
  byId('mcpHttpFields').hidden = !remote;
  byId('mcpStdioFields').hidden = remote;
  byId('mcpTokenHeader').hidden = !remote || auth !== 'header';
  byId('mcpTokenQuery').hidden = !remote || auth !== 'query';
  byId('mcpToken').hidden = !remote || auth === 'none';
  for (const [name, active, required] of [
    ['url', remote, true], ['mcpAuth', remote, true], ['tokenHeader', remote && auth === 'header', true],
    ['tokenQuery', remote && auth === 'query', true], ['token', remote && auth !== 'none', false], ['command', !remote, true], ['args', !remote, false]
  ]) {
    const input = byId('dialogForm').elements[name];
    input.disabled = !active;
    input.required = active && required;
  }
}

async function startMcpOauth(presetId) {
  if (summary.features.mcp === false) return;
  const preset = catalog.mcp.rows?.find((entry) => entry.id === presetId);
  if (!preset || mcpEntryMode(preset) !== 'oauth') return showToast(t('mcpOAuthUnavailable'), true);

  showDialog(t('mcpOAuthTitle', { name: catalogName(preset) }),
    '<div id="mcpOAuthContent" class="stack"><p role="status">' + h('mcpOAuthStarting') + '</p></div>',
    undefined, { rawTitle: true });
  const content = byId('mcpOAuthContent');
  const isOpen = () => byId('dialog').open && byId('mcpOAuthContent') === content;
  const showFailure = (message) => {
    if (!isOpen()) return;
    content.innerHTML = '<p class="row-error" role="alert">' + esc(message) + '</p><div class="button-row">' +
      action('mcpOAuthAgain', 'mcp-oauth', presetId, { variant: 'micro primary' }) + remoteLink(preset.docs, t('officialDocs')) + '</div>';
  };
  try {
    const result = await api('/studio/mcp/oauth/start', { method: 'POST', body: { presetId } });
    if (!isOpen()) return;
    const link = remoteLink(result?.authorizationUrl, t('mcpOAuthContinue'), 'micro primary');
    if (!link || !result?.requestId) throw new Error(t('mcpOAuthInvalid'));
    content.innerHTML = '<p class="hint">' + h('mcpOAuthInstructions') + '</p><div class="button-row">' + link +
      '</div><p role="status">' + h('mcpOAuthWaiting') + '</p>';
    if (!browserWithoutDesktop) nativeMessage('ikun:desktop:open-oauth:' + result.authorizationUrl);

    const deadline = Date.now() + 5 * 60 * 1000;
    while (isOpen() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (!isOpen()) return;
      const state = await api('/studio/mcp/oauth/status/' + asId(result.requestId));
      if (!isOpen()) return;
      if (state?.status === 'pending') continue;
      if (state?.status !== 'connected') throw new Error(state?.message || t('mcpOAuthFailed'));
      if (state.connectionId) mcpTests.delete(state.connectionId);
      content.innerHTML = '<p role="status">' + h('mcpOAuthConnected') + '</p>';
      await refresh();
      return;
    }
    showFailure(t('mcpOAuthTimeout'));
  } catch (error) {
    showFailure(error.message || t('mcpOAuthFailed'));
  }
}

const mcpToolCategories = ['search', 'creative', 'development', 'productivity', 'data', 'files', 'other'];

function showMcpTools(tools) {
  const groups = new Map(mcpToolCategories.map((key) => [key, []]));
  const labels = { data: 'mcpToolData', files: 'mcpToolFiles', other: 'categoryOther' };
  const labelFor = (key) => t(Object.hasOwn(labels, key) ? labels[key] : 'serviceCategory_' + key);
  for (const tool of tools) {
    groups.get(groups.has(tool.category) ? tool.category : 'other').push(tool);
  }
  const categories = [...groups].filter(([, entries]) => entries.length);
  const controls = '<div class="catalog-filters">' +
    '<label class="catalog-search">' + icon('search') + '<input type="search" id="mcpToolQuery" data-label="mcpSearchTools" data-placeholder="mcpSearchTools"></label>' +
    '<select id="mcpToolCategory" data-label="mcpToolCategory">' +
    opts([{ value: '', label: t('allCategories') }, ...categories.map(([key]) => ({ value: key, label: labelFor(key) }))], '') +
    '</select></div><div id="mcpToolResults" class="mcp-tool-results"></div>';
  showDialog(t('mcpToolCount', { count: tools.length }), tools.length ? controls : '<p class="empty-state">' + h('noTools') + '</p>',
    undefined, { rawTitle: true });
  if (!tools.length) return;

  const query = byId('mcpToolQuery');
  const select = byId('mcpToolCategory');
  const result = byId('mcpToolResults');
  const renderTools = () => {
    result.innerHTML = categories.map(([key, entries]) => {
      if (select.value && select.value !== key) return '';
      const filtered = entries.filter((tool) => matchesCatalog(tool, query.value, [labelFor(key)]));
      if (!filtered.length) return '';
      return '<section><h3>' + esc(labelFor(key)) + '</h3><ul>' + filtered.map((tool) =>
        '<li><strong>' + esc(tool.name) + '</strong>' +
        (tool.description ? '<p class="hint">' + esc(tool.description) + '</p>' : '') + '</li>').join('') + '</ul></section>';
    }).join('') || '<p class="empty-state" role="status">' + h('noMatches') + '</p>';
  };
  query.addEventListener('input', renderTools);
  select.addEventListener('change', renderTools);
  renderTools();
}

async function discoverTools(id) {
  if (mcpTests.get(id)?.status === 'discovering') return;
  mcpTests.set(id, { status: 'discovering' });
  if (page === 'mcp') renderPage();
  try {
    const response = await api('/studio/mcp/' + asId(id) + '/tools');
    const tools = records(response?.tools);
    mcpTests.set(id, { status: 'mcpReachable', count: tools.length });
    if (page !== 'mcp') return;
    showMcpTools(tools);
  } catch (error) {
    mcpTests.set(id, { status: 'mcpUnreachable', error: error.message });
    throw error;
  } finally {
    if (page === 'mcp') renderPage();
  }
}

async function previewSkill(dir) {
  const skill = catalog.skills.rows?.find((entry) => entry.source !== 'github' && entry.dir === dir);
  if (!skill) return;
  const result = await api('/skills/' + asId(dir));
  if (page !== 'skills') return;
  const content = String(result?.content || '');
  const source = t(skill.source === 'builtin' ? 'skillBuiltin' : 'skillLocal');
  const metadata = [source, categoryLabel('skills', skill.category), skill.sourceRepo, 'SKILL.md'].filter(Boolean).map(esc).join(' · ');
  showDialog(catalogName(skill), '<p class="catalog-meta">' + metadata + '</p><pre class="skill-markdown" tabindex="0" aria-label="SKILL.md">' + esc(content) + '</pre>', async () => {
    await navigator.clipboard.writeText(content);
    showToast(t('skillCopied'));
  }, { rawTitle: true, confirm: 'copyMarkdown' });
}

async function previewGithubSkill(id) {
  const skill = catalog.skills.rows?.find((entry) => entry.source === 'github' && entry.id === id);
  if (!skill || summary.features.skills === false) return;
  const path = '/skills/github/' + asId(id);
  const preview = await api(path);
  if (page !== 'skills') return;
  if (typeof preview?.content !== 'string' || !preview.content.trim()) throw new Error(t('skillPreviewUnavailable'));
  const metadata = [skill.repo, categoryLabel('skills', skill.category), 'SKILL.md'].filter(Boolean).map(esc).join(' · ');
  const source = remoteLink(preview.url || skill.url, t('viewGithubSkill'));
  showDialog(preview.name || catalogName(skill), '<div class="catalog-editor-intro"><p class="catalog-meta">' + metadata + '</p>' + source +
    '</div><p class="hint">' + h('githubSkillImportGuide') + '</p><pre class="skill-markdown" tabindex="0" aria-label="SKILL.md">' +
    esc(preview.content) + '</pre>', async () => {
    await api(path, { method: 'POST', body: {} });
    Object.assign(catalog.skills, { source: 'local', query: '', category: '' });
    await loadCatalogue('skills', true);
    showToast(t('skillImported'));
  }, { rawTitle: true, confirm: 'importGithubSkill' });
}

function importSkill() {
  if (summary.features.skills === false) return;
  showDialog('importSkill', '<p class="hint">' + h('importSkillGuide') + '</p><label class="field"><span>SKILL.md</span><input name="skillFile" type="file" accept=".md,.markdown,text/markdown,text/plain" required></label>' +
    '<label class="field"><span>' + h('skillDirectory') + '</span><input name="skillDir" maxlength="80" spellcheck="false" placeholder="' + h('optional') + '"></label>', async (data) => {
    const file = data.get('skillFile');
    if (!file?.size) throw new Error(t('skillFileMissing'));
    if (file.size > 512 * 1024) throw new Error(t('skillFileTooLarge'));
    const dir = data.get('skillDir').trim() || undefined;
    const content = await file.text();
    await api('/skills/import', { method: 'POST', body: { content, dir } });
    Object.assign(catalog.skills, { source: 'local', query: '', category: '' });
    await loadCatalogue('skills', true);
    showToast(t('skillImported'));
  }, { confirm: 'importSkill' });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const value = String(reader.result || '');
      const comma = value.indexOf(',');
      if (comma < 0) reject(new Error(t('invalidFile', { name: file.name })));
      else resolve(value.slice(comma + 1));
    });
    reader.addEventListener('error', () => reject(new Error(t('invalidFile', { name: file.name }))));
    reader.readAsDataURL(file);
  });
}

async function uploadFiles(files) {
  if (uploading || !files?.length) return;
  uploading = true;
  const attachToDraft = page === 'chat';
  const uploadProject = attachToDraft ? projectId : assetProject;
  const version = selectionVersion;
  try {
    renderComposer();
    let count = 0;
    for (const file of Array.from(files)) {
      try {
        const streamed = globalThis.ikunWorkbench?.importable(file);
        if (!streamed && file.size > 10 * 1024 * 1024) throw new Error(t('tooLarge', { name: file.name }));
        const asset = streamed ? await globalThis.ikunWorkbench.importFile(file, uploadProject || '') : await api('/studio/assets', {
          method: 'POST',
          body: { name: file.name, mime: file.type || 'application/octet-stream', data: await fileToBase64(file), projectId: uploadProject || undefined }
        });
        const item = asset?.asset || asset;
        if (!item?.id) continue;
        count += 1;
        summary.assets = [item, ...summary.assets.filter((entry) => entry.id !== item.id)];
        if (attachToDraft && version === selectionVersion && !draftAssets.includes(item.id)) draftAssets.push(item.id);
      } catch (error) { showToast(error.message, true); }
    }
    if (count) showToast(t('uploaded', { count }));
    if (page === 'assets') renderPage();
    await refresh();
  } finally {
    uploading = false;
    draftRetry = null;
    renderComposer();
    renderProperties();
  }
}

function stableRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function selectedParameters(model) {
  const values = draftOptions.get(model?.id) || {};
  const supported = readParams(model);
  const output = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === '' || !supported[key]) continue;
    output[key] = ['n', 'duration'].includes(key) ? Number(value) : value;
  }
  return output;
}

async function sendMessage() {
  const text = byId('composerText').value.trim();
  if (!text || sent || uploading || !online || conversation?.archived === true) return;
  const model = currentModel();
  if (!model || model.configured === false) return showToast(t('unconfigured'), true);
  if (mode === 'agent' && !selectedAgent) return showToast(t('chooseAgentFirst'), true);
  const version = selectionVersion;
  const fromMode = mode;
  const parameters = selectedParameters(model);
  const payload = {
    mode: fromMode, text, connectionId: model.connectionId || undefined, model: model.model || undefined,
    agentId: fromMode === 'agent' ? selectedAgent : undefined, assetIds: draftAssets.slice(), parameters
  };
  const signature = JSON.stringify([conversationId, projectId, payload]);
  const requestId = draftRetry?.signature === signature ? draftRetry.requestId : stableRequestId();
  draftRetry = { signature, requestId };
  sent = true;
  renderComposer();
  try {
    let id = conversationId;
    if (!id) {
      const title = Array.from(text.split('\n')[0]).slice(0, 72).join('');
      const result = await api('/studio/conversations', { method: 'POST', body: { title, projectId: projectId || undefined } });
      const created = result?.conversation || result;
      id = created.id;
      if (version === selectionVersion) {
        conversationId = id;
        conversation = created;
        summary.conversations.unshift(created);
        draftRetry = { signature: JSON.stringify([id, projectId, payload]), requestId };
      }
    }
    const post = (extra = {}) => api('/studio/conversations/' + asId(id) + '/send', { method: 'POST', body: { ...payload, requestId, ...extra } });
    let result;
    try { result = await post(); }
    catch (error) {
      // 预估费用超过单次确认金额：确认后带 budgetApproved 重发
      if (!error.details?.budget?.needsApproval) throw error;
      if (!await confirmBudget(error.details.budget)) return;
      result = await post({ budgetApproved: true });
    }
    const task = result?.task;
    if (task) summary.tasks = [task, ...summary.tasks.filter((entry) => entry.id !== task.id)];
    if (version === selectionVersion) {
      if (Array.isArray(result?.messages)) {
        const combined = new Map(messages.map((message) => [message.id, message]));
        for (const message of result.messages) combined.set(message.id, message);
        messages = [...combined.values()];
      }
      draftAssets = [];
      setDraft('');
      messageSignature = null;
      renderMessages(true);
      renderHistory();
      renderTitle();
      renderProperties();
    }
    await refresh();
  } catch (error) {
    showToast(error.message, true);
    await refresh();
  } finally {
    sent = false;
    renderComposer();
  }
}

/** 预算确认框：返回 true 表示继续生成。 */
function confirmBudget(b) {
  return new Promise((resolve) => {
    const unit = t('budgetUnit_' + (b.unit || 'call'));
    showDialog('budgetConfirmTitle', '<p>' + h('budgetConfirmText', { amount: b.estimate, currency: b.currency, units: b.units ?? 1, unit, model: b.model }) + '</p>' +
      '<p class="hint">' + h('budgetConfirmMonth', { spent: b.spent, limit: b.monthlyLimit > 0 ? b.monthlyLimit + ' ' + b.currency : t('budgetNoLimit'), currency: b.currency }) + '</p>',
      async () => resolve(true), { confirm: 'budgetConfirmGo' });
    byId('dialog').addEventListener('close', () => resolve(false), { once: true });
  });
}

async function mutateTask(id, operation, payload) {
  const result = await api('/studio/tasks/' + asId(id) + '/' + operation, { method: 'POST', body: payload || {} });
  const updated = result?.task || result;
  if (updated?.id) summary.tasks = [updated, ...summary.tasks.filter((task) => task.id !== updated.id)];
  await refresh();
  renderComposer();
  renderMessages();
  if (page === 'tasks') renderPage();
}

async function updateAppearance() {
  localPrefs();
  applyPreferences();
  syncDesktopAppearance();
  await api('/studio/preferences', { method: 'PUT', body: { theme, locale } });
}

function syncDesktopAppearance() {
  nativeMessage('ikun:desktop:locale:' + locale);
  nativeMessage('ikun:desktop:theme:' + theme);
}

function setPanel(pane, open, persist = true) {
  const shell = byId('shell');
  shell.classList.toggle(pane + '-closed', !open);
  if (pane === 'sidebar') {
    byId('expandSidebar').hidden = open;
    byId('toggleSidebar').setAttribute('aria-expanded', String(open));
    byId('expandSidebar').setAttribute('aria-expanded', String(open));
  } else {
    byId('toggleProperties').setAttribute('aria-expanded', String(open));
    shell.classList.toggle('properties-popup', open && small.matches);
  }
  if (persist && !small.matches) localPrefs({ [pane + 'Closed']: !open });
}

function updateBreakpoints() {
  if (small.matches) {
    setPanel('properties', false, false);
    if (matchMedia('(max-width: 560px)').matches) setPanel('sidebar', false, false);
  } else {
    setPanel('sidebar', !locallyStored().sidebarClosed, false);
    setPanel('properties', !locallyStored().propertiesClosed, false);
  }
}

function installResize(id, side, initial) {
  const separator = byId(id);
  const lower = Number(separator.getAttribute('aria-valuemin'));
  const upper = Number(separator.getAttribute('aria-valuemax'));
  const preference = side + 'Width';
  let width = Number(initialPrefs[preference]) || initial;
  function apply(value, save = false) {
    const maxForWindow = Math.min(upper, Math.max(lower, Math.floor(window.innerWidth * .34)));
    width = Math.round(Math.min(maxForWindow, Math.max(lower, value)));
    root.style.setProperty('--' + side + '-width', width + 'px');
    separator.setAttribute('aria-valuenow', String(width));
    if (save) localPrefs({ [preference]: width });
  }
  apply(width);
  separator.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    separator.setPointerCapture(event.pointerId);
    const original = width;
    const start = event.clientX;
    root.classList.add('resize-active');
    const direction = side === 'sidebar' ? 1 : -1;
    const move = (current) => apply(original + (current.clientX - start) * direction);
    const end = () => {
      separator.removeEventListener('pointermove', move);
      root.classList.remove('resize-active');
      localPrefs({ [preference]: width });
    };
    separator.addEventListener('pointermove', move);
    separator.addEventListener('lostpointercapture', end, { once: true });
  });
  separator.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const step = (event.key === 'ArrowRight' ? 1 : -1) * (side === 'sidebar' ? 1 : -1) * 10;
    apply(event.key === 'Home' ? lower : event.key === 'End' ? upper : width + step, true);
  });
}

const actions = {
  'open-chat': (id) => loadConversation(id),
  'project-chat': (id) => beginDraft({ project: id }),
  'project-assets': (id) => { assetProject = id; selectPage('assets'); },
  'new-project': projectEditor,
  'preview-asset': previewAsset,
  'reference-asset': appendAsset,
  'dialog-asset': (id) => { closeDialog(); appendAsset(id); },
  'to-video': (id) => { closeDialog(); selectMode('video'); appendAsset(id); },
  'to-image': (id) => { closeDialog(); selectMode('image'); appendAsset(id); },
  'remove-asset': (id) => {
    draftAssets = draftAssets.filter((value) => value !== id);
    draftRetry = null;
    renderComposer();
    renderProperties();
  },
  'pick-assets': pickAssets,
  'upload-file': () => byId('fileInput').click(),
  'fill-prompt': (kind) => {
    selectMode(kind);
    setDraft(t({ chat: 'seedChat', image: 'seedImage', video: 'seedVideo' }[kind]));
    byId('composerText').focus();
  },
  'ctx-menu': () => {
    const c = contextInfo;
    if (!c) return;
    const pct = Math.min(100, Math.round(c.tokens / c.budget * 100));
    const summaryText = conversation?.context?.summary;
    showDialog('ctxTitle', '<p>' + h('ctxExplain', { pct, tokens: c.tokens, budget: c.budget, messages: c.messages }) + '</p>' +
      (summaryText ? '<p class="hint">' + h('ctxSummaryLabel') + '</p><pre class="ctx-summary">' + esc(summaryText) + '</pre>' : '') +
      '<div class="button-row">' + action('ctxCompact', 'ctx-do', 'compact', { iconName: 'spark' }) + action('ctxClear', 'ctx-do', 'clear') +
      (conversation?.context ? action('ctxRestore', 'ctx-do', 'restore') : '') + '</div><p class="hint">' + h('ctxSettingsHint') + '</p>');
  },
  'ctx-do': async (kind) => {
    closeDialog();
    const chatModel = currentModel();
    const ref = chatModel?.type === 'chat' ? { connectionId: chatModel.connectionId, model: chatModel.model } : {};
    showToast(t(kind === 'compact' ? 'ctxCompacting' : 'saved'));
    contextInfo = await api('/studio/conversations/' + asId(conversationId) + '/context', { method: 'POST', body: { action: kind, ...ref } });
    await loadConversation(conversationId, { keepDraft: true });
    showToast(t(kind === 'compact' ? 'ctxCompacted' : kind === 'clear' ? 'ctxClearedToast' : 'ctxRestored'));
  },
  'copy-message': async (id) => {
    const value = messages.find((message) => message.id === id);
    if (!value?.text) return;
    await navigator.clipboard.writeText(value.text);
    showToast(t('copied'));
  },
  'archive-chat': async (id) => {
    const entry = summary.conversations.find((value) => value.id === id) || conversation;
    if (!entry) return;
    await api('/studio/conversations/' + asId(id), { method: 'PATCH', body: { archived: !entry.archived } });
    closeDialog();
    beginDraft();
    await refresh();
  },
  'delete-chat': (id) => {
    const entry = summary.conversations.find((value) => value.id === id) || conversation;
    showDialog('delete', '<p>' + h('deleteConfirm', { title: storyTitle(entry) }) + '</p>', async () => {
      await api('/studio/conversations/' + asId(id), { method: 'DELETE' });
      beginDraft();
      await refresh();
      showToast(t('deleted'));
    }, { confirm: 'delete' });
  },
  'task-details': taskDetails,
  'cancel-task': (id) => mutateTask(id, 'cancel'),
  'retry-task': (id) => {
    const task = summary.tasks.find((value) => value.id === id);
    if (!task || task.status === 'unknown') return showToast(t('retryUnsafe'), true);
    showDialog('retry', '<p>' + h('retryConfirm') + '</p>', () => mutateTask(id, 'retry'), { confirm: 'retry' });
  },
  'approve-task': (id) => mutateTask(id, 'approval', { approved: true }),
  'reject-task': (id) => mutateTask(id, 'approval', { approved: false }),
  'model-settings': async () => { settingsTab = 'providers'; selectPage('settings'); await loadProviders(); },
  'settings-tab': async (id) => {
    settingsTab = id;
    renderPage();
    if (id === 'providers') await loadProviders();
  },
  'load-providers': loadProviders,
  'new-provider': providerEditor,
  'edit-provider': providerEditor,
  'test-provider': testProvider,
  'choose-found-model': (ref) => {
    const [kind, id, ...model] = ref.split(':');
    providerEditor(kind + ':' + id, model.join(':'));
  },
  'remove-provider': (ref) => {
    const [kind, id] = ref.split(':', 2);
    const model = records(providerSettings?.connections?.[kind]).find((entry) => entry.id === id);
    if (!model || id.startsWith('legacy-')) return;
    showDialog('removeConnection', '<p>' + h('removeConnectionConfirm', { name: model.name || model.model }) + '</p>', async () => {
      await api('/connections/' + asId(kind) + '/' + asId(id), { method: 'DELETE' });
      await loadProviders();
    }, { confirm: 'removeConnection' });
  },
  'new-agent': () => agentEditor(''),
  'edit-agent': agentEditor,
  'delete-agent': (id) => {
    const item = summary.agents.find((agent) => agent.id === id);
    if (!item) return;
    showDialog('removeAgent', '<p>' + h('deleteAgentConfirm', { name: item.name }) + '</p>', async () => {
      await api('/studio/agents/' + asId(id), { method: 'DELETE' });
      await refresh();
      renderPage();
    }, { confirm: 'removeAgent' });
  },
  'start-agent': (id) => {
    beginDraft();
    selectedAgent = id;
    selectMode('agent');
    byId('composerText').focus();
  },
  'open-mcp-services': () => selectPage('mcp'),
  'retry-catalog': (kind) => loadCatalogue(kind, true),
  'use-mcp-preset': (id) => mcpEditor('', id),
  'mcp-oauth': startMcpOauth,
  'new-mcp': () => mcpEditor(''),
  'edit-mcp': mcpEditor,
  'mcp-tools': discoverTools,
  'preview-skill': previewSkill,
  'preview-github-skill': previewGithubSkill,
  'import-skill': importSkill,
  'remove-mcp': (id) => {
    const entry = summary.mcpServers.find((value) => value.id === id);
    if (!entry) return;
    showDialog('removeMcp', '<p>' + h('removeConnectionConfirm', { name: entry.name }) + '</p>', async () => {
      await api('/studio/mcp/' + asId(id), { method: 'DELETE' });
      mcpTests.delete(id);
      summary.mcpServers = summary.mcpServers.filter((connection) => connection.id !== id);
      await refresh();
      renderPage();
    }, { confirm: 'removeMcp' });
  }
};

function bindEvents() {
  document.addEventListener('click', async (event) => {
    const handler = event.target.closest('[data-action]');
    if (handler) {
      const fn = actions[handler.dataset.action];
      if (!fn) return;
      event.preventDefault();
      try { await fn(handler.dataset.id || ''); } catch (error) { showToast(error.message, true); }
      return;
    }
    const nav = event.target.closest('[data-page]');
    if (nav) {
      selectPage(nav.dataset.page);
      if (matchMedia('(max-width: 560px)').matches) setPanel('sidebar', false, false);
    }
  });
  document.addEventListener('input', (event) => {
    const { target } = event;
    if (target.id === 'historyQuery') renderHistory();
    else if (target.id === 'mcpCatalogQuery' || target.id === 'skillsCatalogQuery') {
      const kind = target.id === 'mcpCatalogQuery' ? 'mcp' : 'skills';
      catalog[kind].query = target.value;
      refreshCatalogueResults(kind);
    }
    else if (target.id === 'assetQuery') {
      assetQuery = target.value;
      byId('assetResults').innerHTML = mediaGrid();
    } else if (target.id === 'modelQuery') {
      modelQuery = target.value;
      renderComposer();
    } else if (target.id === 'composerText') {
      draftRetry = null;
      const model = currentModel();
      byId('send').disabled = !online || sent || uploading || !target.value.trim() || !model || model.configured === false || (mode === 'agent' && !selectedAgent) || conversation?.archived === true;
    } else if (target.dataset.param) {
      const model = currentModel();
      if (model) {
        const options = draftOptions.get(model.id) || {};
        options[target.dataset.param] = target.value;
        draftOptions.set(model.id, options);
        draftRetry = null;
      }
    }
  });
  document.addEventListener('change', async ({ target }) => {
    try {
      if (target.id === 'modeSelect') selectMode(target.value);
      else if (target.id === 'modelSelect') {
        // 值是「能力|模型」：能力决定这次是对话、生图、生视频还是 Agent
        const [kind, ...rest] = target.value.split('|');
        const id = rest.join('|');
        if (kind && kind !== mode && modeEnabled(kind)) { mode = kind; modelQuery = ''; }
        if (mode === 'agent') selectedAgent = id;
        else modeModels[mode] = id;
        draftRetry = null;
        renderComposer();
        renderProperties();
      } else if (target.id === 'assetProject' || target.id === 'assetType') {
        if (target.id === 'assetProject') assetProject = target.value;
        else assetType = target.value;
        byId('assetResults').innerHTML = mediaGrid();
      } else if (target.id === 'themeSelect') {
        theme = target.value;
        await updateAppearance();
      } else if (target.id === 'languageSelect') {
        locale = target.value;
        await updateAppearance();
      } else if (target.id === 'mcpTransport' || target.id === 'mcpAuth') updateMcpFields();
      else if (target.id === 'mcpCatalogAvailability') {
        catalog.mcp.availability = target.value;
        refreshCatalogueResults('mcp');
      }
      else if (/^(mcp|skills)Catalog(Category|Scope)$/.test(target.id)) {
        const [, kind, field] = /^(mcp|skills)Catalog(Category|Scope)$/.exec(target.id);
        catalog[kind][field === 'Category' ? 'category' : kind === 'mcp' ? 'region' : 'source'] = target.value;
        if (kind === 'skills' && field === 'Scope') byId('skillsCatalogCategory').innerHTML = catalogCategoryOptions(kind);
        refreshCatalogueResults(kind);
      }
      else if (target.dataset.feature) {
        try {
          const result = await api('/studio/preferences', { method: 'PUT', body: { features: { [target.dataset.feature]: target.checked } } });
          summary.features = result.features || summary.features;
          renderAll();
        } catch (error) {
          target.checked = !target.checked;
          throw error;
        }
      }
      else if (target.dataset.desktop) nativeMessage('ikun:desktop:' + target.dataset.desktop + ':' + target.checked);
    } catch (error) { showToast(error.message, true); }
  });
  byId('newChat').addEventListener('click', () => beginDraft({ project: projectId }));
  byId('toggleSidebar').addEventListener('click', () => setPanel('sidebar', false));
  byId('expandSidebar').addEventListener('click', () => setPanel('sidebar', true));
  byId('hideProperties').addEventListener('click', () => setPanel('properties', false));
  byId('toggleProperties').addEventListener('click', () => setPanel('properties', byId('shell').classList.contains('properties-closed')));
  byId('showArchived').addEventListener('click', () => { archived = !archived; renderHistory(); });
  byId('renameChat').addEventListener('click', editConversation);
  byId('attachFile').addEventListener('click', () => byId('fileInput').click());
  byId('pickAsset').addEventListener('click', pickAssets);
  byId('fileInput').addEventListener('change', async (event) => {
    await uploadFiles(Array.from(event.target.files || []));
    event.target.value = '';
  });
  byId('stopSend').addEventListener('click', () => mutateTask(byId('stopSend').dataset.id, 'cancel').catch((error) => showToast(error.message, true)));
  byId('dialogForm').addEventListener('submit', async (event) => {
    if (event.submitter?.value === 'cancel' || !dialogAction) return;
    event.preventDefault();
    const button = byId('dialogConfirm');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await dialogAction(new FormData(byId('dialogForm')));
      closeDialog();
    } catch (error) { showToast(error.message, true); }
    finally { button.disabled = false; }
  });
  const composer = byId('composer');
  composer.addEventListener('submit', (event) => { event.preventDefault(); void sendMessage(); });
  byId('composerText').addEventListener('paste', (event) => {
    const files = Array.from(event.clipboardData?.files || []);
    if (!files.length) return;
    event.preventDefault();
    void uploadFiles(files);
  });
  composer.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      composer.classList.add('dragging');
    }
  });
  composer.addEventListener('dragleave', (event) => {
    if (!composer.contains(event.relatedTarget)) composer.classList.remove('dragging');
  });
  document.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  document.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    composer.classList.remove('dragging');
    if (page === 'chat' || page === 'assets') void uploadFiles(Array.from(event.dataTransfer.files));
  });
  document.addEventListener('keydown', (event) => {
    if (event.isComposing || byId('dialog').open) return;
    const ctrlSend = globalThis.ikunApp?.settings?.ui?.sendKey === 'ctrlEnter';
    if (event.key === 'Enter' && !event.shiftKey && event.target.id === 'composerText' && (!ctrlSend || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!byId('send').disabled) composer.requestSubmit();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      beginDraft({ project: projectId });
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (globalThis.ikunPalette) globalThis.ikunPalette.open();
      else { selectPage('chat'); setPanel('sidebar', true); byId('historyQuery').focus(); }
    }
  });
  if (!browserWithoutDesktop) {
    window.chrome.webview.addEventListener('message', (event) => {
      let state = event.data;
      try { if (typeof state === 'string') state = JSON.parse(state); } catch { return; }
      if (state?.type !== 'ikun:desktop:settings') return;
      desktopSettings = { closeToTray: !!state.closeToTray, launchAtLogin: !!state.launchAtLogin, monitor: !!state.monitor };
      if (page === 'monitor') renderPage();
      if (page === 'settings' && settingsTab === 'desktop') renderPage();
      if (state.error) showToast(state.error, true);
    });
    nativeMessage('ikun:desktop:get');
  }
}

let bootSplashFinished = false;

function hideBootSplash() {
  if (bootSplashFinished) return;
  bootSplashFinished = true;
  const splash = byId('bootSplash');
  const removeSplash = () => {
    splash?.remove();
    byId('bootStyle')?.remove();
  };

  if (window.__ikunNativeSplash === true) {
    try {
      window.chrome?.webview?.postMessage('ikun:desktop:boot-ready');
    } finally {
      removeSplash();
    }
    return;
  }
  if (!splash) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => {
    if (!reducedMotion) {
      const ball = splash.querySelector('.boot-ball');
      if (ball) ball.style.setProperty('--boot-launch-transform', getComputedStyle(ball).transform);
    }
    splash.setAttribute('aria-hidden', 'true');
    splash.classList.add('done');
    setTimeout(removeSplash, reducedMotion ? 140 : 520);
  }, reducedMotion ? 0 : Math.max(0, 650 - performance.now()));
}

function boot() {
  bindEvents();
  installResize('sideResize', 'sidebar', 230);
  installResize('propertyResize', 'properties', 286);
  small.addEventListener('change', updateBreakpoints);
  updateBreakpoints();
  applyPreferences();
  const splashTimeout = setTimeout(hideBootSplash, 8000);
  void refresh({ all: true }).finally(() => { clearTimeout(splashTimeout); hideBootSplash(); });
  window.setInterval(() => {
    if (!document.hidden || summary.tasks.some((job) => busyStatuses.has(job.status))) void refresh();
  }, 2250);
}

boot();
