'use strict';
// 预算与费用（设置页）：模式、币种、月度上限、单次确认金额、单价规则，以及本月花费和账本。
(() => {
  Object.assign(IKUN_I18N, {
    budget: ['预算与费用', 'Budget'],
    budgetGuide: ['给每个模型填单价，生成前会预估费用：超过单次确认金额要先确认，超过月度上限时按模式提醒或拦截。设置保存在 config/budget.json，也可以直接改文件。', 'Set a price per model and each generation is estimated first: costs above the approval amount need confirmation, and the monthly limit warns or blocks depending on the mode. Saved in config/budget.json.'],
    budgetSpent: ['本月已用', 'Spent this month'], budgetLimit: ['月度上限', 'Monthly limit'], budgetRemaining: ['剩余', 'Remaining'], budgetMode: ['模式', 'Mode'],
    budgetNoLimit: ['不限', 'No limit'],
    budgetMode_off: ['关闭', 'Off'], budgetMode_observe: ['只记账', 'Observe'], budgetMode_warn: ['超额提醒', 'Warn'], budgetMode_cap: ['超额拦截', 'Block'],
    budgetModeHint: ['只记账：不提醒；超额提醒：超过上限时提示，仍可生成；超额拦截：超过上限就不再提交。', 'Observe: record only. Warn: notify above the limit. Block: stop submitting above the limit.'],
    budgetCurrency: ['币种', 'Currency'], budgetLimitHint: ['0 表示不设上限', '0 means no limit'],
    budgetApprovalOver: ['单次确认金额', 'Confirm above'], budgetApprovalHint: ['单次预估超过这个金额时先弹窗确认，0 表示不确认', 'Ask before a single generation estimated above this amount; 0 turns it off'],
    budgetBlockUnpriced: ['没有单价的模型也拦截', 'Block models without a price'], budgetBlockUnpricedHint: ['只在「超额拦截」模式下生效，避免漏记账', 'Only in Block mode, so nothing goes unrecorded'],
    budgetPrices: ['单价规则', 'Prices'], budgetPricesHint: ['按顺序取第一条匹配的规则。模型名可以用 * 通配，例如 kling-* 或 *seedance*。价格以服务商官网为准。', 'The first matching rule wins. Use * as a wildcard, e.g. kling-* or *seedance*. Use the prices on your provider\'s site.'],
    budgetMatch: ['模型名', 'Model'], budgetKind: ['类型', 'Type'], budgetUnitCol: ['计价单位', 'Unit'], budgetPrice: ['单价', 'Price'], budgetNote: ['备注', 'Note'],
    budgetAddRule: ['添加规则', 'Add rule'], budgetSaveRules: ['保存单价', 'Save prices'], budgetRemoveRule: ['删除规则', 'Remove rule'], budgetFillModels: ['填入已接入的模型', 'Add connected models'],
    budgetKind_image: ['图片', 'Image'], budgetKind_video: ['视频', 'Video'], budgetKind_text: ['对话', 'Chat'], budgetKind_audio: ['音频', 'Audio'],
    budgetUnit_image: ['每张', 'per image'], budgetUnit_call: ['每次', 'per call'], budgetUnit_second: ['每秒', 'per second'], budgetUnit_clip: ['每条', 'per clip'], budgetUnit_minute: ['每分钟', 'per minute'], budgetUnit_kchar: ['每千字', 'per 1k chars'],
    budgetByKind: ['按类型', 'By type'], budgetByModel: ['按模型', 'By model'], budgetRecent: ['本月账单', 'This month'], budgetEmpty: ['本月还没有记账。设置单价后，每次生成都会记一笔。', 'Nothing recorded this month. Once prices are set, each generation is recorded.'],
    budgetMonths: ['近几个月', 'Recent months'], budgetSettings: ['预算规则', 'Budget rules'],
    budgetConfirmTitle: ['确认费用', 'Confirm cost'], budgetConfirmGo: ['继续生成', 'Generate'],
    budgetConfirmText: ['这次用 {model} 生成预计花费 {amount} {currency}（{units} × {unit}）。', 'This generation with {model} is estimated at {amount} {currency} ({units} × {unit}).'],
    budgetConfirmMonth: ['本月已用 {spent} {currency}，上限 {limit}。', 'Spent this month: {spent} {currency}; limit: {limit}.'],
    budgetOpenFile: ['打开配置目录', 'Open config folder'], stRetry: ['重试', 'Retry'], budgetLoading: ['正在读取预算…', 'Loading budget…']
  });

  const UNITS = { image: ['image', 'call'], video: ['second', 'clip'], text: ['call'], audio: ['call', 'minute', 'kchar'] };
  const KINDS = Object.keys(UNITS);
  const state = { data: null, rules: null, loading: false, error: '' };
  const rerender = () => { if (page === 'settings' && settingsTab === 'budget') renderPage(); };

  async function load() {
    if (state.loading) return;
    state.loading = true;
    try { state.data = await api('/budget'); state.rules = state.data.settings.prices.map((rule) => ({ ...rule })); state.error = ''; }
    catch (error) { state.error = error.message || 'HTTP'; }
    finally { state.loading = false; }
    rerender();
  }
  async function save(patch) {
    try {
      state.data = await api('/budget', { method: 'PUT', body: patch });
      if (patch.prices) state.rules = state.data.settings.prices.map((rule) => ({ ...rule }));
      showToast(t('stSaved'));
    } catch (error) { showToast(error.message, true); }
    rerender();
  }
  const fmt = (value, currency) => value == null ? '—' : Number(value).toLocaleString(locale, { maximumFractionDigits: 4 }) + (currency ? ' ' + currency : '');

  function section() {
    const ui = globalThis.ikunSettings?.ui;
    if (!ui) return '';
    // 读取失败时不在渲染里反复重试（旧后台没有这个接口时会一直刷新导致卡死），改为显示原因和重试按钮
    if (!state.data) {
      if (state.error) return '<p class="row-error">' + esc(state.error) + '</p>' + action('stRetry', 'budget-retry', '');
      if (!state.loading) void load();
      return '<p class="hint">' + h('budgetLoading') + '</p>';
    }
    const { row, card } = ui;
    const d = state.data;
    const s = d.settings;
    const kpi = (key, value, note = '') => '<div><span>' + h(key) + '</span><strong>' + esc(value) + '</strong>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>';
    const ratio = s.monthlyLimit > 0 ? Math.min(100, d.spent / s.monthlyLimit * 100) : 0;
    const hero = '<div class="st-hero">' + kpi('budgetSpent', fmt(d.spent, s.currency), d.month) + kpi('budgetLimit', s.monthlyLimit > 0 ? fmt(s.monthlyLimit, s.currency) : t('budgetNoLimit')) +
      kpi('budgetRemaining', d.remaining == null ? '—' : fmt(d.remaining, s.currency)) + kpi('budgetMode', t('budgetMode_' + s.mode)) +
      (s.monthlyLimit > 0 ? '<div class="bg-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + ratio.toFixed(0) + '" aria-label="' + h('budgetSpent') + '"><i class="' + (ratio >= 100 ? 'over' : ratio >= 80 ? 'near' : '') + '" style="width:' + ratio.toFixed(1) + '%"></i></div>' : '') + '</div>';
    const modeSelect = '<select data-budget="mode">' + ['off', 'observe', 'warn', 'cap'].map((m) => '<option value="' + m + '"' + (m === s.mode ? ' selected' : '') + '>' + h('budgetMode_' + m) + '</option>').join('') + '</select>';
    const number = (field, value) => '<input type="number" min="0" step="0.01" data-budget="' + field + '" value="' + esc(value) + '" class="bg-num">';
    const settingsCard = card('budgetSettings', row('budgetMode', 'budgetModeHint', modeSelect) +
      row('budgetCurrency', '', '<input data-budget="currency" maxlength="8" value="' + esc(s.currency) + '" class="bg-num">') +
      row('budgetLimit', 'budgetLimitHint', number('monthlyLimit', s.monthlyLimit)) +
      row('budgetApprovalOver', 'budgetApprovalHint', number('approvalOver', s.approvalOver)) +
      row('budgetBlockUnpriced', 'budgetBlockUnpricedHint', '<label class="st-switch"><input type="checkbox" role="switch" data-budget="blockUnpriced"' + (s.blockUnpriced ? ' checked' : '') + ' aria-label="' + h('budgetBlockUnpriced') + '"><i aria-hidden="true"></i></label>'), 'budgetGuide');
    const rules = state.rules || [];
    const rulesTable = '<div class="bg-rules"><div class="bg-rule bg-head"><span>' + h('budgetMatch') + '</span><span>' + h('budgetKind') + '</span><span>' + h('budgetUnitCol') + '</span><span>' + h('budgetPrice') + '</span><span>' + h('budgetNote') + '</span><span></span></div>' +
      rules.map((rule, i) => '<div class="bg-rule" data-rule="' + i + '"><input data-rule-field="match" value="' + esc(rule.match) + '" placeholder="kling-*" aria-label="' + h('budgetMatch') + '" spellcheck="false">' +
        '<select data-rule-field="kind" aria-label="' + h('budgetKind') + '">' + KINDS.map((k) => '<option value="' + k + '"' + (k === rule.kind ? ' selected' : '') + '>' + h('budgetKind_' + k) + '</option>').join('') + '</select>' +
        '<select data-rule-field="unit" aria-label="' + h('budgetUnitCol') + '">' + UNITS[rule.kind].map((u) => '<option value="' + u + '"' + (u === rule.unit ? ' selected' : '') + '>' + h('budgetUnit_' + u) + '</option>').join('') + '</select>' +
        '<input data-rule-field="price" type="number" min="0" step="0.0001" value="' + esc(rule.price) + '" aria-label="' + h('budgetPrice') + '">' +
        '<input data-rule-field="note" value="' + esc(rule.note || '') + '" aria-label="' + h('budgetNote') + '">' +
        '<button type="button" class="icon-button" data-action="budget-rule-remove" data-id="' + i + '" title="' + h('budgetRemoveRule') + '" aria-label="' + h('budgetRemoveRule') + '">' + icon('trash') + '</button></div>').join('') + '</div>' +
      '<div class="button-row bg-actions">' + action('budgetAddRule', 'budget-rule-add', '', { iconName: 'plus' }) + action('budgetFillModels', 'budget-rule-fill', '') +
      action('budgetSaveRules', 'budget-rule-save', '', { variant: 'micro primary' }) + action('budgetOpenFile', 'st-open-folder', 'config', { iconName: 'folder' }) + '</div>';
    const pricesCard = card('budgetPrices', '<div class="st-pad">' + rulesTable + '</div>', 'budgetPricesHint');
    const bars = (list) => {
      const max = Math.max(1e-9, ...list.map((x) => x.amount));
      return list.map((x) => '<div class="st-row st-usage"><div class="st-row-text"><strong>' + esc(KINDS.includes(x.name) ? t('budgetKind_' + x.name) : x.name) + '</strong><div class="st-bar"><i style="width:' + (x.amount / max * 100).toFixed(1) + '%"></i></div></div><div class="st-row-control"><span class="st-num">' + esc(fmt(x.amount)) + '</span></div></div>').join('');
    };
    const spend = d.recent.length ? card('budgetByKind', bars(d.byKind)) + card('budgetByModel', bars(d.byModel)) +
      card('budgetRecent', d.recent.map((e) => '<div class="st-row"><div class="st-row-text"><strong>' + esc(e.model) + '</strong><small>' + esc(new Date(e.at).toLocaleString(locale)) + ' · ' + esc(t('budgetKind_' + e.kind)) + ' · ' + esc(fmt(e.units) + ' × ' + t('budgetUnit_' + e.unit)) + '</small></div><div class="st-row-control"><span class="st-num">' + esc(fmt(e.amount, e.currency)) + '</span></div></div>').join(''))
      : card('budgetRecent', '<p class="hint st-pad">' + h('budgetEmpty') + '</p>');
    const months = d.months.length > 1 ? card('budgetMonths', bars(d.months.map((m) => ({ name: m.month, amount: m.amount })))) : '';
    return hero + settingsCard + pricesCard + spend + months;
  }

  // 读表格里正在编辑的规则（保存或增删前同步一次，避免丢输入）
  function syncRules() {
    for (const el of document.querySelectorAll('.bg-rule[data-rule]')) {
      const rule = state.rules[Number(el.dataset.rule)];
      if (!rule) continue;
      for (const input of el.querySelectorAll('[data-rule-field]')) rule[input.dataset.ruleField] = input.dataset.ruleField === 'price' ? Number(input.value || 0) : input.value;
    }
  }
  document.addEventListener('change', (event) => {
    const field = event.target.dataset?.budget;
    if (field) {
      const value = field === 'blockUnpriced' ? event.target.checked : field === 'mode' || field === 'currency' ? event.target.value : Number(event.target.value || 0);
      void save({ [field]: value });
      return;
    }
    if (event.target.dataset?.ruleField === 'kind') {
      syncRules();
      const rule = state.rules[Number(event.target.closest('.bg-rule').dataset.rule)];
      if (!UNITS[rule.kind].includes(rule.unit)) rule.unit = UNITS[rule.kind][0];
      rerender();
    }
  });
  Object.assign(actions, {
    'budget-retry': () => { state.error = ''; return load(); },
    'budget-rule-add': () => { syncRules(); state.rules.push({ match: '', kind: 'video', unit: 'second', price: 0, note: '' }); rerender(); },
    'budget-rule-remove': (i) => { syncRules(); state.rules.splice(Number(i), 1); rerender(); },
    'budget-rule-save': () => { syncRules(); return save({ prices: state.rules.filter((rule) => rule.match.trim()) }); },
    'budget-rule-fill': () => {
      syncRules();
      const have = new Set(state.rules.map((rule) => rule.kind + ':' + rule.match.toLowerCase()));
      const kindOf = { image: 'image', video: 'video', chat: 'text' };
      for (const m of records(models?.models)) {
        const kind = kindOf[m.type];
        if (!kind || !m.model || have.has(kind + ':' + m.model.toLowerCase())) continue;
        have.add(kind + ':' + m.model.toLowerCase());
        state.rules.push({ match: m.model, kind, unit: UNITS[kind][0], price: 0, note: m.provider || m.name || '' });
      }
      rerender();
    }
  });
  const previous = actions['settings-tab'];
  actions['settings-tab'] = async (id) => { await previous(id); if (id === 'budget') { state.error = ''; await load(); } };
  const register = () => { if (globalThis.ikunSettings?.sections) globalThis.ikunSettings.sections.budget = section; };
  register();
})();
