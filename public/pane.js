'use strict';
// 右侧「视窗」：当前进程（这段对话里每个生成任务和工具调用的请求、结果、耗时）、文件（对话里出现过的素材）、参数（原「创作属性」）。
// 参考 MiniMax Agent 的视窗：Agent 工作时在右侧实时看到每一步，而不是只看最终回复。
(() => {
  const KEY = 'ikun.pane.tab';
  let tab = (() => { try { return localStorage.getItem(KEY) || 'process'; } catch { return 'process'; } })();
  if (!['process', 'files', 'params'].includes(tab)) tab = 'process';
  let signature = '';
  let knownBusy = new Set();

  Object.assign(IKUN_I18N, {
    paneEmptyProcess: ['开始一次对话或生成后，这里会实时显示每一步：用了哪个模型、提交了什么、用了多久、结果如何。', 'Start a chat or a generation and every step shows up here: model, request, time and result.'],
    paneEmptyFiles: ['这段对话里还没有图片、视频或附件。', 'No images, videos or attachments in this chat yet.'],
    paneNoChat: ['打开一段对话后，这里显示它的进程和文件。', 'Open a chat to see its process and files here.'],
    paneRequest: ['请求', 'Request'], paneResponse: ['结果', 'Result'], paneModel: ['模型', 'Model'], panePrompt: ['提示词', 'Prompt'],
    paneRunning: ['进行中', 'Running'], paneStep: ['工具调用', 'Tool call'], paneElapsed: ['用时 {value}', '{value}'],
    paneOpenAsset: ['查看素材', 'Open asset'],
    paneTrace: ['和模型的交互（{count} 步）', 'Model exchange ({count} steps)'], paneTraceLoading: ['正在读取…', 'Loading…'],
    paneTraceEmpty: ['这一步没有记录到交互内容。', 'Nothing recorded for this step.'], paneCopyTrace: ['复制记录', 'Copy log'],
    termOutput: ['输出', 'output'], termWaiting: ['等待模型回复…', 'waiting for the model…']
  });
  // ---------- 终端：「当前进程」整个就是一个终端，按时间往下滚，像命令行一样记录每次调用 ----------
  const cmd = (label, actionName, id, extra = '') => '<button type="button" class="term-cmd' + extra + '" data-action="' + actionName + '" data-id="' + esc(id) + '"><span aria-hidden="true">$</span> ' + label + '</button>';
  function replyLines(task) {
    const replies = messages.filter((msg) => msg.taskId === task.id && msg.role === 'assistant' && msg.text && msg.kind !== 'error' && !msg.hidden);
    const name = globalThis.ikunApp?.settings?.assistant?.name || t('assistant');
    return replies.map((msg) => {
      const rated = globalThis.ikunRatings?.get(msg.id);
      const cmds = msg.streaming ? '' : '<div class="term-cmds">' +
        cmd(h('copy'), 'copy-message', msg.id) +
        (globalThis.ikunWorkbench && String(msg.text).length >= 20 ? cmd(h('wbToPlan'), 'wb-message-plan', msg.id) : '') +
        cmd('👍<span class="sr-only">' + h('evoGood') + '</span>', 'evo-rate', msg.id + '|1', rated === 1 ? ' on' : '') +
        cmd('👎<span class="sr-only">' + h('evoBad') + '</span>', 'evo-rate', msg.id + '|-1', rated === -1 ? ' on' : '') + '</div>';
      return '<div class="term-line term-prompt">❯ ' + esc(name) + '</div><div class="term-text">' + esc(msg.text) +
        (msg.streaming ? '<span class="term-caret" aria-hidden="true"></span>' : '') + '</div>' + cmds;
    }).join('');
  }
  // 聊天里点回复旁的「>_」：打开视窗，滚到对应任务并闪一下
  actions['pane-reveal'] = (taskId) => {
    setPanel('properties', true);
    select('process');
    signature = '';
    renderPane();
    requestAnimationFrame(() => {
      const card = [...document.querySelectorAll('#paneProcess [data-task-card]')].find((el) => el.dataset.taskCard === taskId);
      if (!card) return;
      card.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      card.classList.remove('flash');
      void card.offsetWidth;
      card.classList.add('flash');
    });
  };
  // ---------- 和模型的交互记录：像命令行一样逐步显示发了什么、收到了什么 ----------
  const traces = new Map(); // taskId → { key, steps }
  const openTraces = new Set();
  function traceText(steps) {
    return steps.map((step, i) => {
      const lines = ['$ ikun ' + (i + 1) + '/' + steps.length + '  POST ' + (step.endpoint || '') + '  model=' + (step.model || '') + (step.protocol ? '  protocol=' + step.protocol : '')]
      const req = step.request || {};
      if (req.system) lines.push('> system (' + req.systemChars + ' 字)', indent(req.system));
      if (req.total > req.messages?.length) lines.push('> …… 更早的 ' + (req.total - req.messages.length) + ' 条消息');
      for (const m of req.messages || []) lines.push('> ' + m.role, indent(m.text));
      if (req.tools?.length) lines.push('> tools: ' + req.tools.join(', '));
      lines.push('< ' + (step.error ? 'error' : 'ok') + '  ' + (step.ms != null ? (step.ms / 1000).toFixed(1) + 's' : ''));
      if (step.error) lines.push(indent('✗ ' + step.error));
      if (step.response?.reasoning) lines.push('< reasoning', indent(step.response.reasoning));
      if (step.response?.text) lines.push('< assistant', indent(step.response.text));
      for (const c of step.response?.calls || []) lines.push('< tool_call ' + c.name + ' ' + c.args);
      return lines.join('\n');
    }).join('\n\n');
  }
  const indent = (value) => String(value || '').split('\n').map((line) => '  ' + line).join('\n');
  function traceBlock(task) {
    if (!task.traced) return '';
    const cached = traces.get(task.id);
    const open = openTraces.has(task.id);
    return '<details class="term-trace" data-trace="' + esc(task.id) + '"' + (open ? ' open' : '') + '><summary>' + h('paneTrace', { count: task.traced }) + '</summary>' +
      '<pre class="term-pre">' + esc(cached ? (cached.steps.length ? traceText(cached.steps) : t('paneTraceEmpty')) : t('paneTraceLoading')) + '</pre>' +
      (cached?.steps.length ? '<div class="term-cmds">' + cmd(h('paneCopyTrace'), 'pane-copy-trace', task.id) + '</div>' : '') + '</details>';
  }

  // 同一时间每个任务只读一次；任务还在跑时最多每 2 秒读一次（流式回复时视窗会频繁重绘）
  const loading = new Map(); // taskId → 开始读取的时间
  async function loadTrace(task) {
    const key = task.traced + ':' + task.status;
    const cached = traces.get(task.id);
    if (cached?.key === key || loading.has(task.id)) return;
    if (cached && busyStatuses.has(task.status) && Date.now() - cached.at < 2000) return;
    loading.set(task.id, Date.now());
    try {
      const { trace } = await api('/studio/tasks/' + asId(task.id) + '/trace');
      traces.set(task.id, { key, steps: Array.isArray(trace) ? trace : [], at: Date.now() });
    } catch { traces.set(task.id, { key, steps: cached?.steps || [], at: Date.now() }); }
    finally { loading.delete(task.id); }
    signature = '';
    renderPane();
  }
  actions['pane-copy-trace'] = async (id) => {
    const cached = traces.get(id);
    if (!cached) return;
    try { await navigator.clipboard.writeText(traceText(cached.steps)); showToast(t('copied')); } catch { showToast(t('copied') === 'copied' ? 'copy failed' : '复制失败', true); }
  };

  const elapsed = (from, to) => {
    const ms = Math.max(0, (to ? Date.parse(to) : Date.now()) - Date.parse(from));
    if (!Number.isFinite(ms)) return '';
    const s = ms / 1000;
    if (s < 60) return s.toFixed(s < 10 ? 1 : 0) + 's';
    const m = Math.floor(s / 60);
    return m + 'm ' + String(Math.round(s % 60)).padStart(2, '0') + 's';
  };
  const clock = (value) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); };
  const statusLine = (task) => {
    const busy = busyStatuses.has(task.status);
    const took = elapsed(task.createdAt, busy ? '' : task.endedAt || task.updatedAt);
    if (busy) return '<div class="term-line term-busy"><span class="term-spin" aria-hidden="true"></span>' + h(task.status === 'waitingApproval' ? 'waitingApproval' : task.status === 'queued' ? 'queued' : 'running') +
      ' <span class="term-dim" data-since="' + esc(task.createdAt) + '">' + esc(took) + '</span></div>';
    const ok = task.status === 'completed' || task.status === 'succeeded';
    return '<div class="term-line ' + (ok ? 'term-ok' : 'term-bad') + '">' + (ok ? '✓ ' : '✗ ') + esc(t(task.status) !== task.status ? t(task.status) : task.status) + ' <span class="term-dim">' + esc(took) + '</span></div>';
  };
  function taskBlock(task) {
    const prompt = task.kind === 'chat' || task.kind === 'agent' ? '' : task.generation?.prompt || task.proposal?.prompt || '';
    const command = 'ikun ' + (task.kind || 'task') + (task.model ? ' --model ' + task.model : '');
    const via = task.provider ? '<span class="term-dim"> @ ' + esc(task.provider) + '</span>' : '';
    const actionsHtml = taskActions(task, true);
    return '<section class="term-block" data-task-card="' + esc(task.id) + '">' +
      '<div class="term-line term-cmdline"><span class="term-time">' + esc(clock(task.createdAt)) + '</span><span class="term-dollar">$</span> ' + esc(command) + via + '</div>' +
      (prompt ? '<div class="term-text term-dim">' + esc(prompt.length > 400 ? prompt.slice(0, 400) + '…' : prompt) + '</div>' : '') +
      replyLines(task) +
      (busyStatuses.has(task.status) && ['chat', 'agent'].includes(task.kind) && !messages.some((msg) => msg.taskId === task.id && msg.role === 'assistant' && msg.streaming && msg.text)
        ? '<div class="term-line term-dim">' + h('termWaiting') + '<span class="term-caret" aria-hidden="true"></span></div>' : '') +
      (task.error ? '<div class="term-line term-bad">✗ ' + esc(task.error) + '</div>' : '') +
      statusLine(task) + traceBlock(task) +
      (actionsHtml ? '<div class="term-cmds term-task-actions">' + actionsHtml + '</div>' : '') + '</section>';
  }
  function toolBlock(message) {
    let result = null;
    try { result = JSON.parse(message.text); } catch { /* 原文 */ }
    const failed = message.failed || Boolean(result?.error);
    const name = t('tool_' + message.toolName) !== 'tool_' + message.toolName ? t('tool_' + message.toolName) : message.toolName;
    const args = message.toolCall?.args && Object.keys(message.toolCall.args).length ? JSON.stringify(message.toolCall.args, null, 2) : '';
    const response = result ? JSON.stringify(result, null, 2) : String(message.text || '');
    return '<section class="term-block term-tool"><div class="term-line term-cmdline"><span class="term-time">' + esc(clock(message.createdAt)) + '</span><span class="term-dollar">→</span> ' + esc(message.toolName) +
      '<span class="term-dim"> · ' + esc(name) + '</span></div>' +
      (args ? '<pre class="term-pre term-dim">' + esc(args.slice(0, 2000)) + '</pre>' : '') +
      '<details class="term-trace"' + (failed ? ' open' : '') + '><summary>' + h('paneResponse') + '</summary><pre class="term-pre">' + esc(response.slice(0, 3000)) + '</pre></details>' +
      '<div class="term-line ' + (failed ? 'term-bad">✗ ' + h('failed') : 'term-ok">✓ ' + h('completed')) + '</div></section>';
  }

  function processHtml() {
    const bar = '<div class="term-head" aria-hidden="true"><i></i><i></i><i></i><span>ikun — ' + h('paneProcess') + '</span></div>';
    if (!conversationId) return bar + '<div class="term-log"><div class="term-line term-dim">' + h('paneNoChat') + '</div></div>';
    const tasks = summary.tasks.filter((task) => task.conversationId === conversationId).map((task) => ({ at: task.createdAt, html: taskBlock(task) }));
    const tools = messages.filter((msg) => msg.role === 'tool' && msg.toolName).map((msg) => ({ at: msg.createdAt, html: toolBlock(msg) }));
    const rows = [...tasks, ...tools].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return bar + '<div class="term-log">' + (rows.length ? rows.map((row) => row.html).join('') : '<div class="term-line term-dim">' + h('paneEmptyProcess') + '</div>') +
      '<div class="term-line term-idle"><span class="term-dollar">$</span> <span class="term-caret" aria-hidden="true"></span></div></div>';
  }
  function conversationAssets() {
    const ids = new Set();
    for (const msg of messages) for (const id of records(msg.assetIds)) ids.add(id);
    for (const id of draftAssets) ids.add(id);
    return [...ids].map(findAsset).filter(Boolean).reverse();
  }
  function filesHtml() {
    if (!conversationId && !draftAssets.length) return '<p class="pane-empty">' + h('paneNoChat') + '</p>';
    const assets = conversationAssets();
    if (!assets.length) return '<p class="pane-empty">' + h('paneEmptyFiles') + '</p>';
    return '<div class="pane-files">' + assets.map((asset) => '<button type="button" class="pane-file" data-action="preview-asset" data-id="' + esc(asset.id) + '" title="' + h('paneOpenAsset') + '">' +
      (typeof assetThumb === 'function' ? assetThumb(asset) : '') + '<span>' + esc(asset.name || '') + '</span><small>' + h(typeKey ? typeKey(mediaType(asset)) : mediaType(asset)) + '</small></button>').join('') + '</div>';
  }

  function select(next, focus = false) {
    tab = next;
    try { localStorage.setItem(KEY, tab); } catch { /* 可选 */ }
    for (const button of document.querySelectorAll('.pane-tab')) {
      const on = button.dataset.pane === tab;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      if (on && focus) button.focus();
    }
    byId('paneProcess').hidden = tab !== 'process';
    byId('paneFiles').hidden = tab !== 'files';
    byId('propertyBody').hidden = tab !== 'params';
    signature = '';
    renderPane();
  }

  function renderPane() {
    if (page !== 'chat') return;
    const mine = summary.tasks.filter((task) => task.conversationId === conversationId);
    const busy = mine.filter((task) => busyStatuses.has(task.status));
    byId('paneBusy').hidden = busy.length === 0;
    // 新任务开始时自动切到「当前进程」
    const fresh = busy.some((task) => !knownBusy.has(task.id));
    knownBusy = new Set(busy.map((task) => task.id));
    if (fresh && tab !== 'process') return select('process');
    // 最新一个有交互记录的任务默认展开；展开的任务读取记录
    const latest = [...mine].filter((task) => task.traced).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (latest && !openTraces.has('seen:' + latest.id)) { openTraces.add('seen:' + latest.id); openTraces.add(latest.id); }
    if (tab === 'process') for (const task of mine) if (task.traced && openTraces.has(task.id)) void loadTrace(task);
    const sig = JSON.stringify([tab, locale, conversationId, mine.map((task) => [task.id, task.status, task.error, task.endedAt, task.traced, traces.get(task.id)?.key, openTraces.has(task.id)]),
      messages.filter((msg) => msg.role === 'tool' || records(msg.assetIds).length).map((msg) => [msg.id, msg.assetIds]), draftAssets, summary.assets.length,
      messages.filter((msg) => msg.role === 'assistant').map((msg) => [msg.id, msg.text?.length, msg.streaming, globalThis.ikunRatings?.get(msg.id)])]);
    if (sig === signature) return;
    signature = sig;
    if (tab === 'process') {
      // 像终端一样停在最新输出；用户往上翻看时不打断
      const box = byId('paneProcess');
      const atEnd = !box.dataset.rendered || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      box.innerHTML = processHtml();
      box.dataset.rendered = '1';
      if (atEnd) box.scrollTop = box.scrollHeight;
    }
    else if (tab === 'files') byId('paneFiles').innerHTML = filesHtml();
    translate(byId('properties'));
  }

  // 挂到消息和参数的渲染上：对话变化时视窗一起更新
  const baseMessages = renderMessages;
  renderMessages = function (...args) { const out = baseMessages.apply(this, args); renderPane(); return out; };
  const baseProperties = renderProperties;
  renderProperties = function (...args) { const out = baseProperties.apply(this, args); renderPane(); return out; };

  const tabs = document.querySelector('.pane-tabs');
  tabs.addEventListener('click', (event) => {
    const button = event.target.closest('.pane-tab');
    if (button) select(button.dataset.pane);
  });
  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const order = ['process', 'files', 'params'];
    const at = order.indexOf(tab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? order.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
    select(order[next], true);
  });
  // 展开 / 收起交互记录时记住状态，展开时读取
  byId('paneProcess').addEventListener('toggle', (event) => {
    const box = event.target.closest?.('[data-trace]');
    if (!box) return;
    const id = box.dataset.trace;
    if (box.open) {
      openTraces.add(id);
      const task = summary.tasks.find((x) => x.id === id);
      if (task) void loadTrace(task);
    } else openTraces.delete(id);
  }, true);
  // 进行中的任务每秒刷新用时，不重绘卡片（避免打断按钮焦点）
  setInterval(() => {
    for (const el of document.querySelectorAll('#paneProcess [data-since]')) el.textContent = elapsed(el.dataset.since);
  }, 1000);

  select(tab);
  globalThis.ikunPane = { render: renderPane, select };
})();
