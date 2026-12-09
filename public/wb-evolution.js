'use strict';
// 自我进化页：助手从反馈、任务结果和对话里学到的经验；可以立即复盘、修改、停用、删除、撤销。对话消息下的 👍 / 👎 也在这里处理。
(() => {
  Object.assign(IKUN_I18N, {
    evoTitle: ['自我进化', 'Self-evolution'],
    evoGuide: ['助手会从你的 👍 / 👎、对话里的要求和纠正、生成任务的成败中总结经验，之后的对话、Agent 和写分镜都会自动用上。经验用得好会加分，被否定会减分，分数太低自动停用。每次变化都可以撤销。', 'The assistant learns from your 👍 / 👎, what you ask for and correct in chats, and which generations succeed or fail. Lessons are used in later chats, agents and storyboards; good ones gain score, rejected ones lose it and retire automatically. Every change can be undone.'],
    evoOpen: ['查看学到的经验', 'View lessons'], evoReflect: ['现在复盘', 'Reflect now'], evoReflecting: ['正在复盘…', 'Reflecting…'],
    evoAdd: ['手动添加', 'Add lesson'], evoSettings: ['设置', 'Settings'],
    evoStatLessons: ['在用的经验', 'Active lessons'], evoStatPending: ['待复盘的新内容', 'New since last reflection'], evoStatFeedback: ['反馈', 'Feedback'], evoStatLast: ['上次复盘', 'Last reflection'],
    evoNever: ['还没有', 'Never'], evoOff: ['自我进化已关闭，可以在「设置 → AI 助手」里打开。', 'Self-evolution is off. Turn it on in Settings → Assistant.'],
    evoEmpty: ['还没有经验。多聊几次、给回复点 👍 / 👎，或者点「现在复盘」。', 'No lessons yet. Chat a bit, rate replies with 👍 / 👎, or reflect now.'],
    evoKind_preference: ['你的偏好', 'Your preferences'], evoKind_technique: ['有效做法', 'What works'], evoKind_pitfall: ['要避开的坑', 'Pitfalls'], evoKind_workflow: ['工作流程', 'Workflow'],
    evoStatus_active: ['在用', 'Active'], evoStatus_pending: ['待采纳', 'Pending'], evoStatus_retired: ['已停用', 'Retired'],
    evoScore: ['得分 {score} · 用过 {uses} 次', 'Score {score} · used {uses}×'],
    evoAdopt: ['采纳', 'Adopt'], evoRetire: ['停用', 'Retire'], evoRestore: ['重新启用', 'Re-enable'], evoEdit: ['修改', 'Edit'], evoDelete: ['删除', 'Delete'],
    evoChanges: ['最近的变化', 'Recent changes'], evoUndo: ['撤销', 'Undo'], evoUndone: ['已撤销', 'Undone'],
    evoChange_add: ['新学到', 'Learned'], evoChange_reinforce: ['再次印证', 'Reinforced'], evoChange_update: ['改写', 'Revised'], evoChange_retire: ['停用', 'Retired'], evoChange_edit: ['手动修改', 'Edited'], evoChange_remove: ['删除', 'Removed'],
    evoResult: ['复盘完成：新增 {added}，改写 {updated}，停用 {retired}', 'Reflection done: {added} added, {updated} revised, {retired} retired'],
    evoGood: ['这个回复好', 'Good reply'], evoBad: ['这个回复不好', 'Bad reply'], evoThanks: ['收到，会记住的', 'Thanks, noted'],
    evoBadTitle: ['哪里不好？', 'What was wrong?'], evoBadHint: ['写一句原因能学得更准（可以不写），例如「太长了」「我要竖屏」「语气太正式」。', 'A short reason helps it learn (optional), e.g. “too long”, “I want vertical”.'],
    evoLessonText: ['经验内容', 'Lesson'], evoLessonKind: ['类型', 'Type'], evoLastError: ['上次复盘失败：{error}', 'Last reflection failed: {error}'],
    stAssistantIdentity: ['助手与自我进化', 'Assistant & self-evolution'], stAssistantName: ['助手的名字', 'Assistant name'], stAssistantNameHint: ['打招呼和自我介绍时用这个名字', 'Used when it greets you and introduces itself'],
    stEvolve: ['自我进化', 'Self-evolution'], stEvolveHint: ['从反馈、对话和任务结果中总结经验，之后自动用上', 'Learn from feedback, chats and task results, and apply it later'],
    stEvolveAuto: ['新经验直接采纳', 'Adopt new lessons automatically'], stEvolveAutoHint: ['关掉后新经验先放在「待采纳」，你确认后才生效', 'When off, new lessons wait for your approval'],
    stEvolveEvery: ['多久复盘一次', 'Reflect after'], stEvolveEveryHint: ['攒够这么多条新对话或反馈后，在后台自动复盘', 'Reflect in the background after this many new messages or ratings'], stEvolveEveryN: ['{n} 条新内容', '{n} new items']
  });

  globalThis.ikunRatings ||= new Map();
  const ev = { data: null, loading: false, error: '', busy: false };
  const KINDS = ['preference', 'technique', 'pitfall', 'workflow'];
  async function load() {
    if (ev.loading) return;
    ev.loading = true;
    try { ev.data = await api('/evolution'); ev.error = ''; } catch (error) { ev.error = error.message || 'HTTP'; }
    finally { ev.loading = false; }
    if (page === 'evolution' && !isTyping()) renderPage();
  }

  function lessonRow(l) {
    const buttons = [
      l.status === 'pending' ? action('evoAdopt', 'evo-status', l.id + '|active', { variant: 'micro primary' }) : '',
      l.status === 'active' ? action('evoRetire', 'evo-status', l.id + '|retired') : '',
      l.status === 'retired' ? action('evoRestore', 'evo-status', l.id + '|active') : '',
      action('evoEdit', 'evo-edit', l.id), action('evoDelete', 'evo-delete', l.id, { variant: 'micro danger' })
    ].join('');
    return '<div class="list-row evo-row evo-' + esc(l.status) + '"><div><p class="evo-text">' + esc(l.text) + '</p><p class="hint">' +
      '<span class="wb-badge">' + h('evoStatus_' + l.status) + '</span> ' + h('evoScore', { score: l.score, uses: l.uses }) + (l.tags?.length ? ' · ' + esc(l.tags.join('、')) : '') + '</p></div>' +
      '<div class="button-row">' + buttons + '</div></div>';
  }
  function render() {
    if (!ev.data) {
      if (ev.error) return pageHeading('evoTitle', 'evoGuide') + '<p class="row-error">' + esc(ev.error) + '</p>' + action('stRetry', 'evo-retry', '');
      if (!ev.loading) void load();
      return pageHeading('evoTitle', 'evoGuide') + '<p class="hint">' + h('budgetLoading') + '</p>';
    }
    const d = ev.data;
    const active = d.lessons.filter((l) => l.status === 'active').length;
    const kpi = (key, value) => '<div><span>' + h(key) + '</span><strong>' + esc(String(value)) + '</strong></div>';
    const head = pageHeading('evoTitle', 'evoGuide', '<div class="button-row">' + action('evoSettings', 'settings-go', 'assistant', { iconName: 'settings' }) + action('evoAdd', 'evo-edit', '', { iconName: 'plus' }) +
      action(ev.busy || d.thinking ? 'evoReflecting' : 'evoReflect', 'evo-reflect', '', { variant: 'primary', iconName: 'spark', disabled: ev.busy || d.thinking }) + '</div>');
    const notice = (!d.enabled ? '<p class="hint row-error">' + h('evoOff') + '</p>' : '') + (d.lastError ? '<p class="row-error">' + h('evoLastError', { error: d.lastError }) + '</p>' : '');
    const stats = '<div class="st-hero evo-hero">' + kpi('evoStatLessons', active) + kpi('evoStatPending', d.pending) + kpi('evoStatFeedback', '👍 ' + d.feedback.good + ' · 👎 ' + d.feedback.bad) +
      kpi('evoStatLast', d.lastReflectAt ? dateTime(d.lastReflectAt, true) : t('evoNever')) + '</div>';
    const groups = KINDS.map((kind) => {
      const list = d.lessons.filter((l) => l.kind === kind).sort((a, b) => ({ pending: 0, active: 1, retired: 2 }[a.status] - { pending: 0, active: 1, retired: 2 }[b.status]) || b.score - a.score);
      return list.length ? '<section class="evo-group"><h3 class="wb-subhead">' + h('evoKind_' + kind) + '<span class="count">' + list.length + '</span></h3><div class="list-table">' + list.map(lessonRow).join('') + '</div></section>' : '';
    }).join('');
    const changes = d.changes.length ? '<section class="evo-group"><h3 class="wb-subhead">' + h('evoChanges') + '</h3><div class="list-table">' + d.changes.slice(0, 15).map((c) => {
      const body = (c.after || c.before)?.text || '';
      return '<div class="list-row evo-change"><div><p><span class="wb-badge">' + h('evoChange_' + c.type) + '</span> ' + esc(body) + '</p><p class="hint">' + esc(dateTime(c.at, true)) + (c.reason ? ' · ' + esc(c.reason) : '') + '</p></div>' +
        (c.undone ? '<span class="hint">' + h('evoUndone') + '</span>' : action('evoUndo', 'evo-undo', c.id)) + '</div>';
    }).join('') + '</div></section>' : '';
    return head + notice + stats + (groups || '<p class="empty-state">' + h('evoEmpty') + '</p>') + changes;
  }

  function editDialog(id) {
    const l = id ? ev.data?.lessons.find((x) => x.id === id) : null;
    showDialog(l ? 'evoEdit' : 'evoAdd', '<label class="field"><span>' + h('evoLessonKind') + '</span><select name="kind">' + KINDS.map((k) => '<option value="' + k + '"' + ((l?.kind || 'preference') === k ? ' selected' : '') + '>' + h('evoKind_' + k) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>' + h('evoLessonText') + '</span><textarea name="text" rows="3" maxlength="300" required autofocus>' + esc(l?.text || '') + '</textarea></label>', async (data) => {
      const body = { kind: data.get('kind'), text: data.get('text') };
      await api(l ? '/evolution/lessons/' + asId(l.id) : '/evolution/lessons', { method: l ? 'PATCH' : 'POST', body });
      await load();
    });
  }
  async function rate(ref) {
    const [messageId, value] = ref.split('|');
    const rating = Number(value);
    const message = messages.find((m) => m.id === messageId);
    const send = async (note = '') => {
      await api('/evolution/feedback', { method: 'POST', body: { rating, note, conversationId: conversationId || '', messageId, excerpt: String(message?.text || '').slice(0, 400) } });
      globalThis.ikunRatings.set(messageId, rating);
      showToast(t('evoThanks'));
      renderMessages(true);
    };
    if (rating > 0) return send();
    showDialog('evoBadTitle', '<p class="hint">' + h('evoBadHint') + '</p><label class="field"><span class="sr-only">' + h('evoBadTitle') + '</span><textarea name="note" rows="3" maxlength="500" autofocus></textarea></label>',
      async (data) => send(String(data.get('note') || '').trim()), { confirm: 'evoBad' });
  }
  const call = (path, method, body) => async () => { try { await api(path, { method, body }); } catch (error) { showToast(error.message, true); } await load(); };
  Object.assign(actions, {
    'evo-retry': () => { ev.error = ''; return load(); },
    'evo-rate': (ref) => rate(ref).catch((error) => showToast(error.message, true)),
    'evo-edit': (id) => editDialog(id),
    'evo-status': (ref) => { const [id, status] = ref.split('|'); return call('/evolution/lessons/' + asId(id), 'PATCH', { status })(); },
    'evo-delete': (id) => showDialog('evoDelete', '<p>' + esc(ev.data?.lessons.find((l) => l.id === id)?.text || '') + '</p>', call('/evolution/lessons/' + asId(id), 'DELETE'), { confirm: 'evoDelete' }),
    'evo-undo': (id) => call('/evolution/changes/' + asId(id) + '/undo', 'POST', {})(),
    'evo-reflect': async () => {
      ev.busy = true;
      renderPage();
      try {
        const out = await api('/evolution/reflect', { method: 'POST', body: {} });
        showToast(out.note || t('evoResult', { added: out.added, updated: out.updated, retired: out.retired }));
      } catch (error) { showToast(error.message, true); }
      ev.busy = false;
      await load();
    }
  });
  if (!actions['settings-go']) actions['settings-go'] = async (tab) => { settingsTab = tab; selectPage('settings'); await actions['settings-tab'](tab); };

  WB.views.evolution = render;
  WB.titles.evolution = () => ({ title: t('evoTitle') });
  WB.enters.evolution = async () => { ev.error = ''; await load(); };
  WB.polls.evolution = async () => { if (ev.data?.thinking) await load(); };
})();
