'use strict';
// 模型接入（官方预设一键接入）与第三方 API / ComfyUI 管理。
(() => {
  Object.assign(IKUN_I18N, {
    wbConnect: ['模型接入', 'Models'],
    wbConnectGuide: ['选一个服务商，粘贴 API Key 就能用。接入地址、模型 ID 和参数已按各家官方文档预设好，接入后会自动读取你账号可用的模型并选好推荐模型。', 'Pick a provider and paste your API key. Endpoints, model IDs and parameters follow each official doc; after connecting, the app reads the models your account can use and picks a recommended one.'],
    wbKindText: ['对话 / 文本', 'Chat / text'], wbKindImage: ['图片生成', 'Image'], wbKindVideo: ['视频生成', 'Video'],
    wbRegionAll: ['全部', 'All'], wbRegionCn: ['国内', 'China'], wbRegionGlobal: ['海外', 'Global'], wbRegionLocal: ['本机', 'Local'],
    wbConnected: ['已接入', 'Connected'], wbConnectedDefault: ['已接入 · 默认', 'Connected · default'], wbNotConnected: ['未接入', 'Not connected'],
    wbConnectBtn: ['接入', 'Connect'], wbSearchProvider: ['搜索服务商或模型', 'Search providers or models'], wbOnlyConnected: ['只看已接入', 'Connected only'], wbUpdateKey: ['更新 Key', 'Update key'], wbGetKey: ['获取 Key', 'Get key'], wbDocs: ['官方文档', 'Docs'],
    wbConnectTitle: ['接入 {name}', 'Connect {name}'], wbApiKey: ['API Key', 'API key'], wbAccessKey: ['Access Key', 'Access key'], wbSecretKey: ['Secret Key', 'Secret key'],
    wbKeyStored: ['Key 只保存在本机，并用 Windows 账户加密。', 'Keys stay on this PC, encrypted with your Windows account.'],
    cnEnvCredentialsTitle: ['找到 {count} 个模型凭据', 'Found {count} model credential(s)'],
    cnEnvCredentialsNone: ['此类型暂无可导入的凭据。可通过系统环境变量或配置目录的环境文件提供。', 'No credentials are available for this model type. Set environment variables or add them to an environment file in the config folder.'],
    cnEnvViewTemplate: ['查看环境配置示例', 'View environment template'],
    cnEnvConfigSource: ['个人环境配置', 'Personal environment file'],
    cnEnvLocalSource: ['本机环境覆盖', 'Local environment overrides'],
    cnEnvTemplatePath: ['示例文件', 'Template'],
    cnEnvPersonalPath: ['个人配置', 'Personal environment file'],
    cnEnvLocalPath: ['本机覆盖（可选）', 'Local overrides (optional)'],
    cnEnvTemplateNote: ['在个人配置或本机覆盖文件中填写变量。保存模型凭据后回到「模型接入」刷新并导入。启动配置和自动接入网关的改动在重启后生效。', 'Set values in the personal environment file or local overrides. Refresh Models and import saved provider credentials. Restart to apply startup settings and automatic gateway connections.'],
    wbSetDefault: ['设为默认', 'Make default'], wbBaseUrlOptional: ['接入地址（可选，留空用官方地址）', 'Endpoint (optional; blank = official)'],
    wbConnectOk: ['已接入 {name}，可用 {count} 个模型', '{name} connected · {count} model(s)'], wbConnectSaved: ['已保存 {name}', 'Saved {name}'],
    wbAdvanced: ['需要中转地址、自定义模型或多个账号？', 'Need a relay endpoint, custom models or several accounts?'], wbAdvancedLink: ['打开高级设置', 'Open advanced settings'],
    wbOllamaHint: ['先在本机安装并启动 Ollama，再点接入。', 'Install and start Ollama on this PC first.'],
    wbNoChatModel: ['还没有接入对话模型。接入一个之后，AI 创作、策划板和节点画布里的 LLM 才能使用。', 'No chat model yet. Connect one to use AI writing, planning and LLM nodes.'],
    wbGoConnect: ['去接入模型', 'Connect a model'],
    wbGateway: ['自建网关 / 中转', 'Your own gateway / relay'],
    wbGatewayHint: ['自己的网关或中转（One API、New API、LiteLLM、自写路由等），按 AI 开放接口协议接入：OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Google Gemini，也可以自动识别。', 'Your own gateway or relay (One API, New API, LiteLLM, a custom router), connected by open AI API protocol: OpenAI Chat Completions, OpenAI Responses, Anthropic Messages or Google Gemini, or detected automatically.'],
    wbGatewayProtocol: ['接入协议', 'API protocol'],
    wbGatewayUpgradeTag: ['需要升级', 'Needs upgrade'], wbGatewayUpgrade: ['升级接入', 'Upgrade'],
    wbGatewayUpgradeHint: ['这是旧版「自定义 HTTP」模板接的网关，模板不符合 AI 接口协议，发不出消息。点「升级接入」按协议重新识别，原 Key 会沿用。', 'Connected with the old custom HTTP template, which matches no AI API protocol. Upgrade to detect the protocol again; the saved key is reused.'], wbProtoAuto: ['自动识别', 'Detect automatically'],
    wbGatewayProtocolHint: ['不确定就选自动识别：依次试 Chat Completions → Responses → Anthropic → Gemini，用最小请求确认。', 'Not sure? Detect automatically tries Chat Completions → Responses → Anthropic → Gemini with a minimal request.'],
    wbGatewayProtocolImage: ['生图走 OpenAI Images 协议（/images/generations）。', 'Image generation uses the OpenAI Images protocol (/images/generations).'],
    wbGatewayAdd: ['接入网关', 'Connect gateway'], wbGatewayTitle: ['接入自建网关 / 中转', 'Connect your gateway / relay'],
    wbGatewayUrl: ['网关地址（Base URL）', 'Gateway URL (Base URL)'], wbGatewayUrlHint: ['例如 http://127.0.0.1:3000/v1；贴完整接口地址也行（/chat/completions、/responses、/messages 会自动截掉）', 'e.g. http://127.0.0.1:3000/v1; full endpoint URLs (/chat/completions, /responses, /messages) are trimmed automatically'],
    wbGatewayKey: ['API Key（网关不需要可留空）', 'API key (leave blank if the gateway has none)'],
    wbGatewayAuth: ['鉴权方式', 'Auth header'], wbAuthAuto: ['自动识别', 'Detect automatically'], wbAuthBearer: ['Authorization: Bearer', 'Authorization: Bearer'], wbAuthXKey: ['x-api-key', 'x-api-key'], wbAuthNone: ['不需要', 'None'],
    wbGatewayModels: ['模型 ID（可选，网关没有 /models 时必填；多个用逗号或换行分隔）', 'Model IDs (optional; required if the gateway has no /models; comma or newline separated)'],
    wbGatewayName: ['名称（可选）', 'Name (optional)'],
    wbGatewayOk: ['已接入 {name}：{protocol}，{count} 个模型（{auth}）', 'Connected {name}: {protocol}, {count} model(s) ({auth})'],
    wbGatewayKind: ['用于', 'Use for'],
    // 第三方 API
    wbApis: ['第三方 API', 'Third-party APIs'],
    wbApisGuide: ['把任意 HTTP 接口保存成节点：写好地址、请求头和请求体，用 {{变量}} 标出输入，指定结果路径。节点画布里的「第三方 API」节点就能调用它。', 'Save any HTTP endpoint as a node: URL, headers, body with {{variables}}, and where the result lives. Then use it from the Third-party API node.'],
    wbNewApi: ['新建 API', 'New API'], wbImportCurl: ['从 cURL 导入', 'Import cURL'], wbNoApis: ['还没有保存的 API。', 'No saved APIs.'],
    wbApiName: ['名称', 'Name'], wbApiDesc: ['说明', 'Description'], wbApiMethod: ['方法', 'Method'], wbApiUrl: ['地址', 'URL'],
    wbApiHeaders: ['请求头（每行 名称: 值）', 'Headers (one "Name: value" per line)'], wbApiBody: ['请求体 JSON（变量写成 "{{prompt}}"，图片用 "{{image}}" 或 "{{image.base64}}"）', 'Body JSON ("{{prompt}}", images as "{{image}}" or "{{image.base64}}")'],
    wbApiInputs: ['输入', 'Inputs'], wbApiInputsHint: ['地址和请求体里的 {{变量}} 会自动成为输入；图片输入会以 data URL 传入。', '{{variables}} in the URL and body become inputs; image inputs are passed as data URLs.'],
    wbApiOutput: ['结果类型', 'Result type'], wbApiPath: ['结果路径（如 data.0.url，留空为整个响应）', 'Result path (e.g. data.0.url; blank = whole response)'],
    wbApiPoll: ['异步任务：提交后轮询查询地址', 'Async task: poll a status URL'], wbPollUrl: ['查询地址（含 {{taskId}}）', 'Status URL (with {{taskId}})'],
    wbPollTask: ['任务编号路径', 'Task ID path'], wbPollStatus: ['状态路径', 'Status path'], wbPollResult: ['完成后的结果路径', 'Result path when done'],
    wbPollDone: ['完成状态（逗号分隔）', 'Done states (comma separated)'], wbPollFailed: ['失败状态（逗号分隔）', 'Failed states (comma separated)'],
    wbPollInterval: ['间隔（秒）', 'Interval (s)'], wbPollTimeout: ['超时（秒）', 'Timeout (s)'],
    wbTestApi: ['测试', 'Test'], wbEdit: ['编辑', 'Edit'], wbDownload: ['下载', 'Download'], wbTestValues: ['填写测试输入', 'Test inputs'], wbTestResult: ['测试结果', 'Result'], wbDeleteApi: ['删除 API', 'Delete API'],
    wbDeleteApiConfirm: ['删除「{name}」？用到它的节点会失效。', 'Delete "{name}"? Nodes using it will stop working.'],
    wbCurlPaste: ['在浏览器开发者工具里对请求「复制为 cURL」，粘贴到这里', 'In browser devtools, "Copy as cURL" and paste here'],
    wbType_text: ['文本', 'Text'], wbType_json: ['JSON', 'JSON'], wbType_image: ['图片', 'Image'], wbType_video: ['视频', 'Video'], wbType_audio: ['音频', 'Audio'],
    wbComfy: ['本机 ComfyUI', 'Local ComfyUI'], wbComfyGuide: ['启动 ComfyUI 后在这里检测连接。工作流请在 ComfyUI 中用「导出 (API)」保存，再粘贴到节点画布的「ComfyUI 工作流」节点。', 'Start ComfyUI and check the connection here. In ComfyUI use Export (API), then paste into the ComfyUI workflow node.'],
    wbComfyCheck: ['检测', 'Check'], wbComfyOk: ['已连接 ComfyUI {version}', 'Connected to ComfyUI {version}']
  });

  const KINDS = [['text', 'wbKindText'], ['image', 'wbKindImage'], ['video', 'wbKindVideo']];
  const REGIONS = [['', 'wbRegionAll'], ['cn', 'wbRegionCn'], ['global', 'wbRegionGlobal'], ['local', 'wbRegionLocal']];
  const ui = { kind: 'text', region: '', guide: null, comfy: null };
  const link = (href, labelKey) => '<a class="button micro" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + h(labelKey) + icon('arrow') + '</a>';

  async function loadGuide() {
    const [guide, env] = await Promise.all([api('/connections/guide'), api('/connections/env').catch(() => null)]);
    ui.guide = guide;
    ui.env = env;
  }
  /** 环境变量里检测到的 API Key：按官方文档的变量名读取，一键导入为连接。 */
  function envPanel() {
    const items = (ui.env?.items || []).filter((item) => item.kind === ui.kind);
    const kindLabel = { text: 'wbKindText', image: 'wbKindImage', video: 'wbKindVideo' };
    const example = '<button type="button" class="link-button" data-action="cn-env-example">' + h('cnEnvViewTemplate') + '</button>';
    if (!items.length) return '<p class="hint cn-env-none">' + h('cnEnvCredentialsNone') + ' ' + example + '</p>';
    const pending = items.filter((item) => !item.connected);
    const origin = (value) => {
      if (value === 'process') return t('cnEnvProcess');
      if (value === 'user') return t('cnEnvUser');
      if (value === 'system') return t('cnEnvSystem');
      if (value && value === ui.env.envLocalFile) return t('cnEnvLocalSource') + ' · ' + value;
      if (value && value === ui.env.envFile) return t('cnEnvConfigSource') + ' · ' + value;
      return value || '';
    };
    return '<section class="cn-env"><header><div><strong>' + h('cnEnvCredentialsTitle', { count: items.length }) + '</strong><p class="hint">' + h('cnEnvHint') + '</p>' + example + '</div>' +
      (pending.length ? action('cnEnvImportAll', 'cn-env-import', 'all', { variant: 'primary', iconName: 'plug' }) : '') + '</header><div class="cn-env-list">' +
      items.map((item) => '<div class="cn-env-row">' + serviceIcon(item.preset, MARKS[item.preset] || item.name.slice(0, 2)) + '<div><strong>' + esc(item.name) + '</strong><span class="hint">' +
        h(kindLabel[item.kind]) + ' · <code>' + esc(item.variables.join(' + ')) + '</code> ' + esc(item.preview || '') + ' · ' + esc(origin(item.origin)) + '</span></div>' +
        (item.connected ? '<span class="status completed">' + h('wbConnected') + '</span>' : action('cnEnvImport', 'cn-env-import', item.kind + ':' + item.preset)) + '</div>').join('') + '</div></section>';
  }

  const MARKS = { openai: 'OA', anthropic: 'An', gemini: 'G', omni: 'G', deepseek: 'DS', 'deepseek-ark': '方舟', 'deepseek-dashscope': '百炼', 'qwen-text': '通义', qwen: '通义',
    doubao: '豆包', seedream: '豆包', seedance: '豆包', moonshot: 'Kimi', zhipu: 'GLM', minimax: 'MM', qianfan: '文心', hunyuan: '混元', spark: '星火', stepfun: '阶跃',
    baichuan: '百川', modelscope: '魔搭', mimo: 'MiMo', 'siliconflow-text': '硅基', siliconflow: '硅基', ollama: 'Ol', 'kling-v4': '可灵', 'kling-cn': '可灵', 'wan-t2v': '万相', 'wan-i2v': '万相' };
  function renderConnect() {
    if (!ui.guide) return pageHeading('wbConnect', 'wbConnectGuide') + '<p class="empty-state">' + h('wbLoading') + '</p>';
    const guide = ui.guide.guide[ui.kind] || {};
    const presets = ui.guide.presets[ui.kind] || {};
    const status = ui.guide.status[ui.kind] || {};
    const q = (ui.query || '').trim().toLocaleLowerCase(locale);
    const ids = Object.keys(guide).filter((id) => presets[id] && (!ui.region || guide[id].region === ui.region) && (!ui.onlyConnected || status[id]?.configured) &&
        (!q || [presets[id].name, presets[id].model, id].join(' ').toLocaleLowerCase(locale).includes(q)))
      .sort((a, b) => Number(Boolean(status[b]?.configured)) - Number(Boolean(status[a]?.configured)));
    const count = (kind) => Object.keys(ui.guide.guide[kind] || {}).filter((id) => ui.guide.status[kind]?.[id]?.configured).length;
    const chip = (attr, value, current, labelKey, extra = '') => '<button type="button" class="wb-chip' + (value === current ? ' on' : '') + '" data-action="' + attr + '" data-id="' + value + '" aria-pressed="' + (value === current) + '">' + h(labelKey) + extra + '</button>';
    const cards = ids.map((id) => {
      const g = guide[id];
      const p = presets[id];
      const s = status[id];
      const state = s?.configured ? '<span class="status completed">' + h(s.default ? 'wbConnectedDefault' : 'wbConnected') + '</span>' : '';
      const links = [g.keyUrl ? '<a href="' + esc(g.keyUrl) + '" target="_blank" rel="noopener noreferrer">' + h(g.noKey ? 'wbDownload' : 'wbGetKey') + '</a>' : '', g.docs ? '<a href="' + esc(g.docs) + '" target="_blank" rel="noopener noreferrer">' + h('wbDocs') + '</a>' : ''].filter(Boolean).join('');
      return '<article class="catalog-card cn-card' + (s?.configured ? ' on' : '') + '"><div class="catalog-card-head">' + serviceIcon(id, MARKS[id] || p.name.slice(0, 2)) +
        '<div class="cn-card-title"><h3>' + esc(p.name) + '</h3><p class="hint">' + h(REGIONS.find(([r]) => r === g.region)?.[1] || 'wbRegionAll') + ' · <code>' + esc(p.model || '—') + '</code></p></div>' + state + '</div>' +
        '<p class="hint cn-hint">' + esc(p.hint || '') + '</p>' +
        '<div class="cn-card-foot">' + action(s?.configured ? 'wbUpdateKey' : 'wbConnectBtn', 'cn-connect', ui.kind + ':' + id, { variant: s?.configured ? 'micro' : 'micro primary' }) + '<span class="cn-links">' + links + '</span></div></article>';
    }).join('');
    return pageHeading('wbConnect', 'wbConnectGuide') +
      '<div class="cn-bar"><div class="wb-chips cn-kinds" role="group">' + KINDS.map(([k, key]) => chip('cn-kind', k, ui.kind, key, count(k) ? ' <span class="cn-count">' + count(k) + '</span>' : '')).join('') + '</div>' +
      '<div class="cn-tools"><label class="catalog-search cn-search">' + icon('search') + '<input id="cnQuery" type="search" value="' + esc(ui.query || '') + '" placeholder="' + h('wbSearchProvider') + '" aria-label="' + h('wbSearchProvider') + '"></label>' +
      '<div class="wb-chips">' + REGIONS.map(([r, key]) => chip('cn-region', r, ui.region, key)).join('') + '</div>' +
      '<label class="checkbox cn-only"><input type="checkbox" id="cnOnly"' + (ui.onlyConnected ? ' checked' : '') + '>' + h('wbOnlyConnected') + '</label></div></div>' +
      envPanel() + '<div class="cn-grid">' + gatewayCards() + (cards || '<p class="empty-state">' + h('noMatches') + '</p>') + '</div>' +
      '<p class="hint cn-foot">' + h('wbAdvanced') + ' <button type="button" class="link-button" data-action="model-settings">' + h('wbAdvancedLink') + '</button></p>';
  }

  /** 自建网关卡片：列出已接入的网关，加一张「接入网关」卡。对话支持 OpenAI / Anthropic / Gemini 协议，生图走 OpenAI Images（视频网关请用高级设置里的自定义模板）。 */
  const PROTOCOL_LABEL = { auto: 'wbProtoAuto', 'chat-completions': 'OpenAI Chat Completions', responses: 'OpenAI Responses', anthropic: 'Anthropic Messages', gemini: 'Google Gemini', images: 'OpenAI Images' }
  const protoName = (id) => id === 'auto' ? t('wbProtoAuto') : PROTOCOL_LABEL[id] || id
  function gatewayCards() {
    if (!['text', 'image'].includes(ui.kind) || ui.onlyConnected && !(ui.guide.gateways?.[ui.kind] || []).length) return '';
    const q = (ui.query || '').trim().toLocaleLowerCase(locale);
    if (q && !['网关', 'gateway', '中转', 'relay', 'openai', 'oneapi', 'newapi', 'litellm', '自建'].some((word) => word.includes(q) || q.includes(word))) return '';
    const mine = records(ui.guide.gateways?.[ui.kind]);
    const connected = mine.map((g) => '<article class="catalog-card cn-card on"><div class="catalog-card-head">' + serviceIcon('gateway', 'GW') + '<div class="cn-card-title"><h3>' + esc(g.name) + '</h3><p class="hint"><code>' + esc(g.baseURL) + '</code></p></div>' +
      (g.upgrade ? '<span class="status failed">' + h('wbGatewayUpgradeTag') + '</span>' : '<span class="status completed">' + h(g.default ? 'wbConnectedDefault' : 'wbConnected') + '</span>') + '</div>' +
      (g.upgrade ? '<p class="hint cn-hint">' + h('wbGatewayUpgradeHint') + '</p>' : '<p class="hint cn-hint"><span class="gn-tag">' + esc(protoName(g.protocol || 'chat-completions')) + '</span> ' + esc(g.model) + (g.models > 1 ? ' · +' + (g.models - 1) : '') + '</p>') +
      '<div class="cn-card-foot">' + action(g.upgrade ? 'wbGatewayUpgrade' : 'wbUpdateKey', 'cn-gateway', ui.kind + ':' + g.id, g.upgrade ? { variant: 'micro primary' } : {}) + '</div></article>').join('');
    return connected + '<article class="catalog-card cn-card cn-gateway"><div class="catalog-card-head">' + serviceIcon('gateway', 'GW') + '<div class="cn-card-title"><h3>' + h('wbGateway') + '</h3><p class="hint">' + h('wbRegionLocal') + ' · ' + (ui.kind === 'text' ? 'OpenAI / Anthropic / Gemini' : 'OpenAI Images') + '</p></div></div>' +
      '<p class="hint cn-hint">' + h('wbGatewayHint') + '</p><div class="cn-card-foot">' + action('wbGatewayAdd', 'cn-gateway', ui.kind + ':', { variant: 'micro primary' }) + '</div></article>';
  }
  function gatewayDialog(ref) {
    const [kind, id] = ref.split(':');
    const existing = records(ui.guide.gateways?.[kind]).find((g) => g.id === id);
    const authOptions = [['auto', 'wbAuthAuto'], ['bearer', 'wbAuthBearer'], ['x-api-key', 'wbAuthXKey'], ['none', 'wbAuthNone']];
    const currentAuth = existing ? ({ bearer: 'bearer', 'api-key': 'x-api-key', none: 'none' })[existing.auth] || 'auto' : 'auto';
    showDialog('wbGatewayTitle', '<label class="field"><span>' + h('wbGatewayUrl') + '</span><input name="baseURL" required spellcheck="false" autocomplete="off" value="' + esc(existing?.baseURL || '') + '" placeholder="http://127.0.0.1:3000/v1" autofocus><small class="hint">' + h('wbGatewayUrlHint') + '</small></label>' +
      '<label class="field"><span>' + h('wbGatewayKey') + '</span><input name="apiKey" type="password" autocomplete="off" spellcheck="false"' + (existing?.hasKey ? ' placeholder="••••（留空保留原 Key）"' : '') + '></label>' +
      '<label class="field"><span>' + h('wbGatewayProtocol') + '</span><select name="protocol">' + (kind === 'image' ? '<option value="images">OpenAI Images</option>'
        : ['auto', 'chat-completions', 'responses', 'anthropic', 'gemini'].map((value) => '<option value="' + value + '"' + (value === (existing?.protocol || 'auto') ? ' selected' : '') + '>' + esc(protoName(value)) + '</option>').join('')) +
        '</select><small class="hint">' + h(kind === 'image' ? 'wbGatewayProtocolImage' : 'wbGatewayProtocolHint') + '</small></label>' +
      '<label class="field"><span>' + h('wbGatewayAuth') + '</span><select name="auth">' + authOptions.map(([value, key]) => '<option value="' + value + '"' + (value === currentAuth ? ' selected' : '') + '>' + h(key) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>' + h('wbGatewayModels') + '</span><textarea name="models" rows="3" spellcheck="false" placeholder="gpt-4o, deepseek-chat, my-route/claude">' + esc(existing?.ids?.join('\n') || '') + '</textarea></label>' +
      '<label class="field"><span>' + h('wbGatewayName') + '</span><input name="name" maxlength="100" value="' + esc(existing?.name || '') + '"></label>' +
      '<label class="field"><span>' + h('wbGatewayKind') + '</span><select name="kind" data-gw-kind><option value="text"' + (kind === 'text' ? ' selected' : '') + '>' + h('wbKindText') + '</option><option value="image"' + (kind === 'image' ? ' selected' : '') + '>' + h('wbKindImage') + '</option></select></label>' +
      '<label class="checkbox"><input type="checkbox" name="setDefault" checked>' + h('wbSetDefault') + '</label><p class="hint">' + h('wbKeyStored') + '</p>', async (data) => {
      const result = await api('/connections/gateway', { method: 'POST', body: {
        kind: data.get('kind'), baseURL: data.get('baseURL'), apiKey: data.get('apiKey') || '', auth: data.get('auth'), models: data.get('models') || '',
        protocol: data.get('kind') === 'image' ? 'auto' : data.get('protocol') === 'images' ? 'auto' : data.get('protocol') || 'auto',
        name: data.get('name') || '', setDefault: data.get('setDefault') === 'on', connectionId: existing?.id || ''
      } });
      const authName = ({ bearer: 'Bearer', 'api-key': 'x-api-key', none: t('wbAuthNone') })[result.auth] || result.auth;
      showToast(result.warning || t('wbGatewayOk', { name: result.connection.name, count: result.models, auth: authName, protocol: result.protocolName || protoName(result.protocol) }), Boolean(result.warning));
      await Promise.all([loadGuide(), populateModels()]);
      if (page === 'connect') renderPage();
    }, { confirm: 'wbGatewayAdd' });
    // 切换「用途」时同步协议选项：生图只有 OpenAI Images
    const form = byId('dialog');
    form.querySelector('[data-gw-kind]')?.addEventListener('change', (event) => {
      const select = form.querySelector('select[name="protocol"]');
      const image = event.target.value === 'image';
      select.innerHTML = image ? '<option value="images">OpenAI Images</option>' : ['auto', 'chat-completions', 'responses', 'anthropic', 'gemini'].map((value) => '<option value="' + value + '">' + esc(protoName(value)) + '</option>').join('');
      select.nextElementSibling.textContent = t(image ? 'wbGatewayProtocolImage' : 'wbGatewayProtocolHint');
    });
  }

  function connectDialog(ref) {
    const [kind, id] = ref.split(':');
    const g = ui.guide.guide[kind][id];
    const p = ui.guide.presets[kind][id];
    const configured = ui.guide.status[kind]?.[id]?.configured;
    const keyField = g.jwt
      ? '<label class="field"><span>' + h('wbAccessKey') + '</span><input name="accessKey" autocomplete="off" spellcheck="false" required></label><label class="field"><span>' + h('wbSecretKey') + '</span><input name="apiSecret" type="password" autocomplete="off" spellcheck="false" required></label>'
      : g.noKey ? '<p class="hint">' + h('wbOllamaHint') + '</p>'
        : '<label class="field"><span>' + esc(g.keyLabel || t('wbApiKey')) + '</span><input name="apiKey" type="password" autocomplete="off" spellcheck="false" required autofocus></label>';
    showDialog(t('wbConnectTitle', { name: p.name }), keyField +
      (g.noKey ? '<label class="field"><span>' + h('wbBaseUrlOptional') + '</span><input name="baseURL" placeholder="' + esc(p.baseURL) + '"></label>' : '') +
      '<label class="checkbox"><input type="checkbox" name="setDefault"' + (configured ? '' : ' checked') + '>' + h('wbSetDefault') + '</label>' +
      '<p class="hint">' + h('wbKeyStored') + (g.keyUrl && !g.noKey ? ' ' + link(g.keyUrl, 'wbGetKey') : '') + '</p>', async (data) => {
      const result = await api('/connections/quick', { method: 'POST', body: {
        kind, preset: id, apiKey: data.get('apiKey') || '', accessKey: data.get('accessKey') || '', apiSecret: data.get('apiSecret') || '',
        baseURL: data.get('baseURL') || '', setDefault: data.get('setDefault') === 'on'
      } });
      showToast(result.warning || (result.verified ? t('wbConnectOk', { name: p.name, count: result.models }) : t('wbConnectSaved', { name: p.name })), Boolean(result.warning));
      await Promise.all([loadGuide(), populateModels()]);
      if (page === 'connect') renderPage();
    }, { confirm: 'wbConnectBtn', rawTitle: true });
  }

  // ---------- 第三方 API ----------
  const headersText = (list) => records(list).map((x) => x.name + ': ' + x.value).join('\n');
  const parseHeaders = (text) => String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const at = line.indexOf(':');
    return at > 0 ? { name: line.slice(0, at).trim(), value: line.slice(at + 1).trim() } : { name: line, value: '' };
  });
  function renderApis() {
    const apis = records(wb.apis);
    const comfy = ui.comfy;
    const comfyState = !comfy ? '' : comfy.ok ? '<span class="status completed">' + h('wbComfyOk', { version: comfy.version || '' }) + '</span>' + (comfy.devices?.length ? ' <span class="hint">' + esc(comfy.devices.join(' / ')) + '</span>' : '')
      : '<span class="status failed">' + esc(comfy.error || t('offline')) + '</span>';
    return pageHeading('wbApis', 'wbApisGuide', '<div class="button-row">' + action('wbImportCurl', 'api-curl', '', { iconName: 'file' }) + action('wbNewApi', 'api-edit', '', { variant: 'primary', iconName: 'plus' }) + '</div>') +
      '<section class="cn-section"><h3>' + h('wbComfy') + '</h3><p class="hint">' + h('wbComfyGuide') + '</p>' +
      '<div class="cn-inline"><input id="cnComfyUrl" value="' + esc(comfy?.url || wb.comfyUrl || 'http://127.0.0.1:8188') + '" aria-label="ComfyUI URL" spellcheck="false">' + action('wbComfyCheck', 'api-comfy-check', '') + '<span id="cnComfyState">' + comfyState + '</span></div></section>' +
      '<section class="cn-section"><h3>' + h('wbApis') + '</h3>' + (apis.length ? '<div class="list-table">' + apis.map((a) => '<div class="list-row cn-api">' +
        '<div><strong>' + esc(a.name) + '</strong><p class="hint"><code>' + esc(a.method) + '</code> ' + esc(a.url) + '</p>' +
        '<p class="hint">' + a.inputs.map((i) => '<span class="gn-tag t-' + i.type + '">' + esc(i.name) + '</span>').join(' ') + ' → <span class="gn-tag t-' + a.output.type + '">' + h('wbType_' + a.output.type) + '</span>' + (a.poll?.enabled ? ' · ' + h('wbApiPoll').split('：')[0] : '') + '</p>' +
        (a.description ? '<p class="hint">' + esc(a.description) + '</p>' : '') + '</div>' +
        '<div class="button-row">' + action('wbTestApi', 'api-test', a.id) + action('wbEdit', 'api-edit', a.id) +
        '<button type="button" class="icon-button" data-action="api-delete" data-id="' + esc(a.id) + '" title="' + h('wbDeleteApi') + '" aria-label="' + h('wbDeleteApi') + '">' + icon('trash') + '</button></div></div>').join('') + '</div>'
        : '<p class="empty-state">' + h('wbNoApis') + '</p>') + '</section>';
  }
  function apiDialog(source = {}) {
    const a = { method: 'POST', headers: [], inputs: [], output: { type: 'text', path: '' }, poll: { enabled: false, done: [], failed: [] }, ...source };
    const sel = (name, list, value, labelFn = (v) => v) => '<select name="' + name + '">' + list.map((v) => '<option value="' + v + '"' + (v === value ? ' selected' : '') + '>' + esc(labelFn(v)) + '</option>').join('') + '</select>';
    const f = (key, control) => '<label class="field"><span>' + h(key) + '</span>' + control + '</label>';
    const p = a.poll || {};
    const inputs = records(a.inputs);
    showDialog(a.id ? 'wbEdit' : 'wbNewApi', '<div class="cn-form">' + f('wbApiName', '<input name="name" maxlength="80" required value="' + esc(a.name || '') + '">') +
      '<div class="cn-row">' + f('wbApiMethod', sel('method', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], a.method)) + f('wbApiUrl', '<input name="url" required spellcheck="false" value="' + esc(a.url || '') + '" placeholder="https://api.example.com/v1/generate">') + '</div>' +
      f('wbApiHeaders', '<textarea name="headers" rows="3" spellcheck="false" placeholder="Authorization: Bearer sk-...">' + esc(headersText(a.headers)) + '</textarea>') +
      f('wbApiBody', '<textarea name="body" rows="6" spellcheck="false" placeholder=\'{"prompt": "{{prompt}}"}\'>' + esc(a.body || '') + '</textarea>') +
      '<fieldset class="cn-inputs"><legend>' + h('wbApiInputs') + '</legend><p class="hint">' + h('wbApiInputsHint') + '</p>' +
      inputs.map((input, i) => '<div class="cn-row"><input name="in' + i + '" value="' + esc(input.name) + '" aria-label="' + h('wbApiInputs') + '">' + sel('it' + i, ['text', 'image', 'json'], input.type, (v) => t('wbType_' + v)) + '</div>').join('') +
      '<div class="cn-row"><input name="inNew" placeholder="prompt" aria-label="' + h('wbApiInputs') + '">' + sel('itNew', ['text', 'image', 'json'], 'text', (v) => t('wbType_' + v)) + '</div></fieldset>' +
      '<div class="cn-row">' + f('wbApiOutput', sel('outType', ['text', 'json', 'image', 'video', 'audio'], a.output.type, (v) => t('wbType_' + v))) + f('wbApiPath', '<input name="outPath" spellcheck="false" value="' + esc(a.output.path || '') + '" placeholder="data.0.url">') + '</div>' +
      '<details' + (p.enabled ? ' open' : '') + '><summary><label class="checkbox"><input type="checkbox" name="poll"' + (p.enabled ? ' checked' : '') + '>' + h('wbApiPoll') + '</label></summary>' +
      f('wbPollUrl', '<input name="pollUrl" spellcheck="false" value="' + esc(p.url || '') + '" placeholder="https://api.example.com/v1/tasks/{{taskId}}">') +
      '<div class="cn-row">' + f('wbPollTask', '<input name="pollTask" value="' + esc(p.taskIdPath || '') + '" placeholder="data.task_id">') + f('wbPollStatus', '<input name="pollStatus" value="' + esc(p.statusPath || '') + '" placeholder="data.status">') + '</div>' +
      '<div class="cn-row">' + f('wbPollDone', '<input name="pollDone" value="' + esc(records(p.done).join(', ')) + '" placeholder="succeeded, success">') + f('wbPollFailed', '<input name="pollFailed" value="' + esc(records(p.failed).join(', ')) + '" placeholder="failed, error">') + '</div>' +
      '<div class="cn-row">' + f('wbPollResult', '<input name="pollResult" value="' + esc(p.resultPath || '') + '" placeholder="data.video.url">') + f('wbPollInterval', '<input name="pollInterval" type="number" min="1" max="60" value="' + esc(p.interval || 3) + '">') + f('wbPollTimeout', '<input name="pollTimeout" type="number" min="10" max="3600" value="' + esc(p.timeout || 600) + '">') + '</div></details>' +
      f('wbApiDesc', '<input name="description" maxlength="300" value="' + esc(a.description || '') + '">') + '</div>', async (data) => {
      const list = (v) => String(v || '').split(/[,，\s]+/).filter(Boolean);
      const declared = inputs.map((input, i) => ({ name: String(data.get('in' + i) || '').trim(), type: data.get('it' + i) })).filter((x) => x.name);
      if (String(data.get('inNew') || '').trim()) declared.push({ name: data.get('inNew').trim(), type: data.get('itNew') });
      const body = {
        name: data.get('name'), description: data.get('description'), method: data.get('method'), url: data.get('url').trim(),
        headers: parseHeaders(data.get('headers')).map((x) => ({ ...x, secret: records(a.headers).find((old) => old.name.toLowerCase() === x.name.toLowerCase())?.secret })),
        body: data.get('body').trim(), inputs: declared, output: { type: data.get('outType'), path: data.get('outPath').trim() },
        poll: { enabled: data.get('poll') === 'on', url: data.get('pollUrl').trim(), taskIdPath: data.get('pollTask').trim(), statusPath: data.get('pollStatus').trim(),
          resultPath: data.get('pollResult').trim(), done: list(data.get('pollDone')), failed: list(data.get('pollFailed')), interval: Number(data.get('pollInterval')), timeout: Number(data.get('pollTimeout')) }
      };
      await api(a.id ? '/workbench/apis/' + asId(a.id) : '/workbench/apis', { method: a.id ? 'PUT' : 'POST', body });
      await reloadApis();
      showToast(t('saved'));
    });
    byId('dialog').classList.add('wide');
  }
  async function reloadApis() {
    wb.apis = (await api('/workbench/apis')).apis;
    if (page === 'apis') renderPage();
  }
  function testDialog(id) {
    const a = records(wb.apis).find((x) => x.id === id);
    if (!a) return;
    const run = async () => {
      const form = new FormData(byId('dialogForm'));
      const values = Object.fromEntries(a.inputs.map((input) => [input.name, form.get('v_' + input.name) || '']));
      const box = byId('cnTestResult');
      const button = byId('cnTestRun');
      button.disabled = true;
      box.innerHTML = '<p class="hint"><span class="wb-spinner"></span> ' + h('wbRunRunning') + '</p>';
      try {
        const result = await api('/workbench/apis/' + asId(id) + '/test', { method: 'POST', body: { values } });
        if (result.assetId) await refresh();
        const asset = result.assetId && findAsset(result.assetId);
        box.innerHTML = '<p class="hint">' + h('wbTestResult') + '</p>' + (result.type === 'text' ? '<pre class="gn-json">' + esc(result.text) + '</pre>'
          : result.type === 'json' ? '<pre class="gn-json">' + esc(JSON.stringify(result.data, null, 2)) + '</pre>' : asset ? assetThumb(asset, 'cn-test-media') : '');
      } catch (error) { box.innerHTML = '<p class="row-error">' + esc(error.message) + '</p>'; }
      finally { button.disabled = false; }
    };
    showDialog(t('wbTestApi') + ' · ' + a.name, a.inputs.filter((i) => i.type !== 'image').map((input) => '<label class="field"><span>' + esc(input.label || input.name) + '</span><textarea name="v_' + esc(input.name) + '" rows="2"></textarea></label>').join('') +
      (a.inputs.some((i) => i.type === 'image') ? '<p class="hint">' + h('wbApiInputsHint') + '</p>' : '') +
      '<button type="button" class="button primary micro" id="cnTestRun">' + icon('play') + h('wbTestApi') + '</button><div id="cnTestResult"></div>', null, { rawTitle: true });
    byId('cnTestRun').addEventListener('click', () => void run());
  }

  Object.assign(actions, {
    'cn-kind': (kind) => { ui.kind = kind; renderPage(); },
    'cn-region': (region) => { ui.region = region; renderPage(); },
    'cn-connect': connectDialog,
    'cn-gateway': gatewayDialog,
    'cn-env-import': async (ref) => {
      const items = ref === 'all' ? ui.env.items.filter((item) => item.kind === ui.kind && !item.connected).map(({ kind, preset }) => ({ kind, preset })) : [{ kind: ref.split(':')[0], preset: ref.split(':').slice(1).join(':') }];
      showToast(t('cnEnvImporting'));
      const result = await api('/connections/env/import', { method: 'POST', body: { items } });
      const failed = result.results.filter((r) => !r.ok);
      showToast(failed.length ? t('cnEnvPartly', { ok: result.imported, failed: failed.length, reason: failed[0].error }) : t('cnEnvDone', { count: result.imported }), failed.length > 0);
      await loadGuide();
      await populateModels?.();
      if (page === 'connect') renderPage();
    },
    'cn-env-example': async () => {
      const out = await api('/connections/env/example', { method: 'POST', body: {} });
      const paths = [
        ['cnEnvTemplatePath', out.path], ['cnEnvPersonalPath', out.envFile], ['cnEnvLocalPath', out.envLocalFile]
      ].filter(([, path]) => path).map(([label, path]) => '<p><strong>' + h(label) + '</strong></p><div class="st-code"><pre>' + esc(path) + '</pre><button type="button" class="button micro" data-action="wb-copy-command" data-id="' + esc(path) + '">' + h('copy') + '</button></div>').join('');
      showDialog('cnEnvViewTemplate', paths + '<p class="hint">' + h('cnEnvTemplateNote') + '</p>' + action('stOpenConfig', 'st-open-folder', 'config', { iconName: 'folder' }));
    },
    'api-edit': (id) => apiDialog(id ? records(wb.apis).find((x) => x.id === id) : {}),
    'api-curl': () => showDialog('wbImportCurl', '<label class="field"><span>' + h('wbCurlPaste') + '</span><textarea name="curl" rows="8" spellcheck="false" required></textarea></label>', async (data) => {
      const parsed = await api('/workbench/apis/curl', { method: 'POST', body: { command: data.get('curl') } });
      setTimeout(() => apiDialog(parsed), 0);
    }, { confirm: 'wbImportCurl' }),
    'api-test': testDialog,
    'api-delete': (id) => {
      const a = records(wb.apis).find((x) => x.id === id);
      showDialog('wbDeleteApi', '<p>' + h('wbDeleteApiConfirm', { name: a?.name || '' }) + '</p>', async () => {
        await api('/workbench/apis/' + asId(id), { method: 'DELETE' });
        await reloadApis();
      }, { confirm: 'wbDeleteApi' });
    },
    'api-comfy-check': async () => {
      byId('cnComfyState').innerHTML = '<span class="wb-spinner"></span>';
      ui.comfy = await api('/workbench/comfy', { method: 'PUT', body: { url: byId('cnComfyUrl').value.trim() } });
      wb.comfyUrl = ui.comfy.url;
      if (page === 'apis') renderPage();
    }
  });

  WB.views.connect = renderConnect;
  WB.views.apis = renderApis;
  WB.titles.connect = () => ({ title: t('wbConnect') });
  WB.titles.apis = () => ({ title: t('wbApis') });
  WB.enters.connect = async () => { await loadGuide(); if (page === 'connect') renderPage(); };
  WB.enters.apis = async () => {
    const [list, comfy] = await Promise.all([api('/workbench/apis'), api('/workbench/comfy').catch(() => null)]);
    wb.apis = list.apis;
    ui.comfy = comfy;
    if (page === 'apis') renderPage();
  };

  document.addEventListener('input', (event) => {
    if (event.target.id !== 'cnQuery') return;
    ui.query = event.target.value;
    const caret = event.target.selectionStart;
    renderPage();
    const input = byId('cnQuery');
    input?.focus();
    input?.setSelectionRange(caret, caret);
  });
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'cnOnly') return;
    ui.onlyConnected = event.target.checked;
    renderPage();
  });

  // 没有可用对话模型时，在 AI 创作页顶部提示一键接入。
  function nudge() {
    const host = byId('content');
    const existing = byId('cnNudge');
    const missing = online && page === 'chat' && models.models.length > 0 && !models.models.some((m) => m.type === 'chat' && m.configured !== false);
    if (!missing) { existing?.remove(); return; }
    if (existing || !host) return;
    const bar = document.createElement('div');
    bar.id = 'cnNudge';
    bar.className = 'cn-nudge';
    bar.innerHTML = icon('spark') + '<span>' + h('wbNoChatModel') + '</span><button type="button" class="button micro primary" data-action="go-page" data-id="connect">' + h('wbGoConnect') + '</button>';
    host.prepend(bar);
  }
  setInterval(nudge, 1500);
  Object.assign(WB.api, { reloadApis });
})();
