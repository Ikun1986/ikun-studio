'use strict';
// 节点画布：类 ComfyUI 的可执行工作流（端口连线、运行、缓存），同时保留便签、分组等白板节点。
(() => {
  Object.assign(IKUN_I18N, {
    wbCanvas: ['节点画布', 'Node canvas'],
    wbCanvasGuide: ['像 ComfyUI 一样把文本、LLM、生图、生视频、第三方 API、ComfyUI 工作流和剪辑节点连起来，一键运行；也能放便签整理灵感。', 'Wire text, LLM, image, video, third-party API, ComfyUI and editing nodes like ComfyUI and run them in one go. Notes and frames still work for brainstorming.'],
    wbRun: ['运行', 'Run'], wbRunSelected: ['运行所选', 'Run selection'], wbStopRun: ['停止', 'Stop'], wbAddNode: ['添加节点', 'Add node'], wbTemplates: ['模板', 'Templates'],
    wbRunNode: ['运行到此节点（重新生成）', 'Run up to this node (regenerate)'],
    wbSearchNodes: ['搜索节点，回车添加', 'Search nodes, Enter to add'],
    wbRunIdle: ['就绪', 'Ready'], wbQueued: ['排队第 {count} 位', 'Queue position {count}'], wbRunRunning: ['运行中…', 'Running…'], wbRunDone: ['运行完成', 'Finished'], wbRunFailed: ['运行失败', 'Failed'], wbRunCancelled: ['已停止', 'Stopped'],
    wbNodeCached: ['缓存', 'Cached'], wbNodeDone: ['完成', 'Done'], wbNodeRunning: ['运行中', 'Running'], wbNodeFailed: ['失败', 'Failed'], wbNodeSkipped: ['跳过', 'Skipped'], wbNodeCancelled: ['已停止', 'Stopped'],
    wbDefaultModel: ['默认模型', 'Default model'], wbChooseApi: ['选择已保存的 API', 'Choose a saved API'], wbManageApis: ['管理 API', 'Manage APIs'],
    wbComfySetup: ['设置工作流', 'Set up workflow'], wbComfyBound: ['已绑定 {count} 个输入', '{count} input(s) bound'], wbComfyEmpty: ['还没有工作流', 'No workflow yet'],
    wbComfyDialog: ['ComfyUI 工作流', 'ComfyUI workflow'], wbComfyPaste: ['粘贴在 ComfyUI 中「导出 (API)」得到的 JSON', 'Paste the JSON from ComfyUI → Export (API)'],
    wbComfyFile: ['从文件导入', 'Load file'], wbComfyAnalyze: ['分析工作流', 'Analyze'], wbComfyPorts: ['勾选的输入会变成节点的连线端口；数值可在这里直接修改。', 'Checked inputs become node ports; numbers can be changed here.'],
    wbComfyServer: ['ComfyUI 地址：{url}', 'ComfyUI server: {url}'], wbComfyNodes: ['{count} 个节点', '{count} nodes'],
    wbRandomSeed: ['每次运行随机种子', 'Random seed each run'], wbChooseAsset: ['选择素材', 'Choose asset'],
    wbCopyText: ['复制', 'Copy'], wbIncompatible: ['端口类型不匹配：{from} → {to}', 'Port types do not match: {from} → {to}'],
    wbNeedSave: ['正在保存画布…', 'Saving the canvas…'],
    wbTplTextImage: ['文生图', 'Text to image'], wbTplStory: ['提示词扩写 → 生图 → 图生视频', 'Prompt expand → image → video'],
    wbTplMulti: ['多镜头拼接成片', 'Multi-shot cut'], wbTplComfy: ['调用本机 ComfyUI', 'Run local ComfyUI'], wbTplApi: ['调用第三方 API', 'Call a third-party API'],
    wbCanvasHint: ['双击空白处添加节点 · 从输出端口拖到输入端口连线，拖到空白处可直接选节点 · 滚轮缩放 · Ctrl+Enter 运行 · Delete 删除', 'Double-click to add a node · drag from an output to an input; drop on empty space to pick a node · wheel to zoom · Ctrl+Enter runs · Delete removes'],
    wbCanvasEmpty: ['双击空白处添加节点，或从「模板」开始。', 'Double-click to add a node, or start from a template.'],
    cat_input: ['输入', 'Input'], cat_text: ['文本', 'Text'], cat_ai: ['AI 生成', 'AI'], cat_api: ['接口', 'Integrations'], cat_edit: ['剪辑', 'Edit'], cat_output: ['输出', 'Output'], cat_board: ['白板', 'Board'],
    node_text: ['文本', 'Text'], node_load: ['素材', 'Load media'], node_template: ['文本拼接', 'Text template'], node_llm: ['LLM 对话', 'LLM'],
    'node_image-gen': ['生成图片', 'Generate image'], 'node_video-gen': ['生成视频', 'Generate video'], node_http: ['第三方 API', 'Third-party API'],
    node_comfy: ['ComfyUI 工作流', 'ComfyUI workflow'], node_concat: ['拼接成片', 'Join clips'], node_frame: ['截取画面', 'Grab frame'], node_preview: ['预览', 'Preview'],
    node_note: ['便签', 'Note'], node_group: ['分组框', 'Frame'], node_prompt: ['提示词卡', 'Prompt card'], node_asset: ['素材卡', 'Asset card'], node_shot: ['分镜', 'Shot'],
    nodeDesc_text: ['输入一段文字或提示词', 'A piece of text or prompt'], nodeDesc_load: ['从素材库取图片、视频或音频', 'Image, video or audio from the library'],
    nodeDesc_template: ['用 {{a}} {{b}} {{c}} 拼接多段文本', 'Combine text with {{a}} {{b}} {{c}}'], nodeDesc_llm: ['用语言模型改写、扩写、翻译或看图', 'Rewrite, expand, translate or read an image'],
    'nodeDesc_image-gen': ['文生图或带参考图生图', 'Text-to-image, optionally with a reference'], 'nodeDesc_video-gen': ['文生视频或首帧生视频', 'Text or first-frame to video'],
    nodeDesc_http: ['调用在「第三方 API」页保存的接口', 'Call an API saved on the Third-party API page'], nodeDesc_comfy: ['在本机 ComfyUI 运行 API 格式工作流', 'Run an API-format workflow on local ComfyUI'],
    nodeDesc_concat: ['把图片和视频按顺序拼成一个视频', 'Join images and videos into one video'], nodeDesc_frame: ['从视频某一秒截一张图', 'Grab a still from a video'],
    nodeDesc_preview: ['查看任意节点的结果', 'Show any result'], nodeDesc_note: ['写想法和备注，不参与运行', 'Notes; not executed'], nodeDesc_group: ['框住一组节点，一起移动', 'Group nodes and move them together'],
    port_prompt: ['提示词', 'Prompt'], port_image: ['图片', 'Image'], port_reference: ['参考图', 'Reference'], port_video: ['视频', 'Video'], port_text: ['文本', 'Text'],
    port_media: ['素材', 'Media'], port_clips: ['片段', 'Clips'], port_music: ['配乐', 'Music'], port_value: ['输入', 'Value'], port_out: ['结果', 'Result'],
    param_text: ['内容', 'Content'], param_template: ['模板', 'Template'], param_system: ['系统提示（可选）', 'System prompt (optional)'], param_model: ['模型', 'Model'],
    param_size: ['尺寸', 'Size'], param_aspect_ratio: ['画幅', 'Aspect'], param_duration: ['时长', 'Duration'], param_fit: ['适配', 'Fit'], param_imageSeconds: ['图片时长（秒）', 'Image seconds'],
    param_time: ['时间点（秒）', 'Time (s)'], param_apiId: ['接口', 'API'], param_assetId: ['素材', 'Asset'], param_randomizeSeed: ['随机种子', 'Random seed']
  });

  const CATEGORY_ORDER = ['input', 'text', 'ai', 'api', 'edit', 'output', 'board'];
  const BOARD_TYPES = ['note', 'group'];
  const SIZES = { text: [300, 220], load: [260, 290], template: [300, 260], llm: [320, 330], 'image-gen': [300, 360], 'video-gen': [300, 380], http: [300, 280],
    comfy: [300, 300], concat: [300, 320], frame: [260, 280], preview: [320, 320], note: [220, 150], group: [560, 380] };
  let defs = null;
  let pollTimer = 0;
  const C = () => wb.canvas;

  async function loadDefs(force = false) {
    if (defs && !force) return
    const result = await api('/workbench/nodes');
    defs = result.defs;
    wb.apis = result.apis;
    wb.comfyUrl = result.comfyUrl;
  }
  const isExec = (node) => Boolean(defs?.[node.type]);
  const label = (node) => node.title || t('node_' + node.type);
  const portLabel = (name) => IKUN_I18N['port_' + name] ? t('port_' + name) : name;
  function portsOf(node) {
    const def = defs?.[node.type];
    if (!def) return { inputs: [], outputs: [] };
    if (node.type === 'http') {
      const found = records(wb.apis).find((item) => item.id === node.params?.apiId);
      return found ? { inputs: found.inputs.map((i) => ({ name: i.name, type: i.type === 'json' ? 'any' : i.type })), outputs: [{ name: 'out', type: found.output.type }] } : { inputs: [], outputs: [] };
    }
    if (node.type === 'comfy') {
      return { inputs: records(node.params?.bindings).filter((b) => ['text', 'image'].includes(b.type)).map((b) => ({ name: b.name, type: b.type })), outputs: def.outputs };
    }
    return { inputs: def.inputs, outputs: def.outputs };
  }
  function compatible(from, to) {
    if (to === 'any' || from === to) return true;
    if (to === 'media') return ['image', 'video', 'media'].includes(from);
    if (to === 'text') return from === 'json';
    if (from === 'media') return ['image', 'video'].includes(to);
    return false;
  }

  // ---------- 列表 ----------
  function renderList() {
    const list = records(wb.data?.canvases);
    return pageHeading('wbCanvas', 'wbCanvasGuide', action('wbNewCanvas', 'wb-new-canvas', '', { variant: 'primary', iconName: 'plus' })) +
      (list.length ? '<div class="wb-film-grid">' + list.map((c) => '<div class="wb-canvas-card"><button type="button" class="wb-canvas-open" data-action="wb-open-canvas" data-id="' + esc(c.id) + '">' + icon('canvas') +
        '<strong>' + esc(c.title) + '</strong><span class="hint">' + h('wbNodes', { count: c.nodes }) + ' · ' + esc(dateTime(c.updatedAt, true)) + '</span></button>' +
        '<button type="button" class="icon-button" data-action="wb-delete-canvas" data-id="' + esc(c.id) + '" aria-label="' + h('wbDeleteCanvas') + '" title="' + h('wbDeleteCanvas') + '">' + icon('trash') + '</button></div>').join('') + '</div>'
        : '<p class="empty-state">' + h('wbNoCanvas') + '</p>');
  }

  // ---------- 节点渲染 ----------
  function modelOptionsFor(type, current) {
    return [{ value: '', label: t('wbDefaultModel') }, ...modelsOf(type).map((m) => ({ value: m.id, label: (m.name || m.model) + (m.configured === false ? ' · ' + t('notConfigured') : '') }))]
      .concat(current && !modelsOf(type).some((m) => m.id === current) ? [{ value: current, label: current }] : []);
  }
  function widget(node, param) {
    const value = node.params?.[param.name] ?? param.default ?? '';
    const attr = 'data-gparam="' + param.name + '" data-node-id="' + esc(node.id) + '"';
    const wrap = (control) => '<label class="gn-field"><span>' + h('param_' + param.name) + '</span>' + control + '</label>';
    if (param.type === 'textarea') return wrap('<textarea ' + attr + ' rows="' + (param.name === 'system' ? 2 : 4) + '" spellcheck="false">' + esc(value) + '</textarea>');
    if (param.type.startsWith('model:')) return wrap(selectHtml(attr, modelOptionsFor(param.type.slice(6), value), value));
    if (param.type.startsWith('param:')) {
      const key = param.type.slice(6);
      const kind = node.type === 'image-gen' ? 'image' : 'video';
      const model = chooseModel(kind, node.params?.model);
      const list = model?.parameters?.[key];
      if (!Array.isArray(list) || !list.length) return '';
      const items = list.map((item) => typeof item === 'object' ? { value: item.value, label: item.label || item.value } : { value: item, label: String(item) + (key === 'duration' ? 's' : '') });
      return wrap(selectHtml(attr, [{ value: '', label: t('wbDefault') }, ...items], value));
    }
    if (param.type === 'select') return wrap(selectHtml(attr, param.options.map((o) => ({ value: o, label: IKUN_I18N['size_' + o] ? t('size_' + o) : IKUN_I18N['fit_' + o] ? t('fit_' + o) : o })), value));
    if (param.type === 'number') return wrap('<input type="number" ' + attr + ' value="' + esc(value) + '" step="0.1"' + (param.min !== undefined ? ' min="' + param.min + '"' : '') + (param.max !== undefined ? ' max="' + param.max + '"' : '') + '>');
    if (param.type === 'bool') return '<label class="checkbox gn-check"><input type="checkbox" ' + attr + (value !== false ? ' checked' : '') + '>' + h('param_' + param.name) + '</label>';
    if (param.type === 'asset') {
      const asset = value && findAsset(value);
      return '<div class="gn-asset">' + (asset ? assetThumb(asset) : '') + '<button type="button" class="button micro" data-action="wb-g-pick-asset" data-id="' + esc(node.id) + '">' + icon('image') + h('wbChooseAsset') + '</button></div>';
    }
    if (param.type === 'api') {
      const apis = records(wb.apis);
      return wrap(selectHtml(attr, [{ value: '', label: t('wbChooseApi') }, ...apis.map((a) => ({ value: a.id, label: a.name }))], value)) +
        '<button type="button" class="link-button gn-link" data-action="go-page" data-id="apis">' + h('wbManageApis') + '</button>';
    }
    if (param.type === 'workflow') {
      const count = records(node.params?.bindings).length;
      return '<div class="gn-asset"><span class="hint">' + (node.params?.workflow ? h('wbComfyBound', { count }) : h('wbComfyEmpty')) + '</span><button type="button" class="button micro" data-action="wb-g-comfy" data-id="' + esc(node.id) + '">' + icon('settings') + h('wbComfySetup') + '</button></div>';
    }
    return '';
  }
  function valueHtml(value, nodeId, portName) {
    if (Array.isArray(value)) return value.map((v, i) => valueHtml(v, nodeId, portName + i)).join('');
    if (!value) return '';
    if (value.type === 'text') return '<div class="gn-text"><pre>' + esc(String(value.text).slice(0, 1200)) + (String(value.text).length > 1200 ? '…' : '') + '</pre><button type="button" class="button micro" data-action="wb-g-copy" data-id="' + esc(nodeId + '|' + portName) + '">' + h('wbCopyText') + '</button></div>';
    if (value.type === 'json') return '<pre class="gn-json">' + esc(JSON.stringify(value.data, null, 2).slice(0, 1200)) + '</pre>';
    const asset = value.assetId && findAsset(value.assetId);
    if (!asset) return value.assetId ? '<p class="hint">' + h('wbLoading') + '</p>' : '';
    const url = esc(assetUrl(asset.url));
    if (value.type === 'image') return '<button type="button" class="gn-media" data-action="preview-asset" data-id="' + esc(asset.id) + '"><img draggable="false" src="' + url + '" alt=""></button>';
    if (value.type === 'video') return '<video class="gn-video" controls preload="metadata" playsinline src="' + url + '"></video>';
    if (value.type === 'audio') return '<audio controls preload="metadata" src="' + url + '"></audio>';
    return '';
  }
  function resultHtml(node) {
    const state = C().outputs?.[node.id];
    if (!state) return '';
    if (state.status === 'running') {
      const remote = String(state.remote || '');
      const text = /^queued:\d+$/.test(remote) ? t('wbQueued', { count: remote.slice(7) }) : remote && remote !== 'running' ? remote : t('wbNodeRunning');
      return '<div class="gn-running"><span class="wb-spinner"></span>' + esc(text) + '</div>';
    }
    if (state.status === 'failed') return '<p class="row-error gn-error">' + esc(state.error || t('wbNodeFailed')) + '</p>';
    if (state.status === 'skipped' || state.status === 'cancelled') return '<p class="hint">' + h(state.status === 'skipped' ? 'wbNodeSkipped' : 'wbNodeCancelled') + '</p>';
    const output = state.output || {};
    if (node.type === 'preview') return valueHtml(output.value, node.id, 'value');
    if (['text', 'template', 'load'].includes(node.type)) return '';
    return Object.entries(output).map(([name, value]) => valueHtml(value, node.id, name)).join('');
  }
  function statusBadge(node) {
    const status = C().outputs?.[node.id]?.status;
    if (!status) return '';
    const key = { cached: 'wbNodeCached', done: 'wbNodeDone', running: 'wbNodeRunning', failed: 'wbNodeFailed', skipped: 'wbNodeSkipped', cancelled: 'wbNodeCancelled' }[status];
    return '<span class="gn-badge s-' + token(status) + '">' + h(key || status) + '</span>';
  }
  function execHtml(node) {
    const def = defs[node.type];
    const ports = portsOf(node);
    const selected = wb.selected.has(node.id);
    const status = C().outputs?.[node.id]?.status || '';
    const inputs = ports.inputs.map((p) => '<div class="gn-port in" data-port="in:' + esc(p.name) + '" data-type="' + p.type + '"><i class="gn-dot t-' + p.type + '"></i><span>' + esc(portLabel(p.name)) + (p.required ? '' : '<em>?</em>') + '</span></div>').join('');
    const outputs = ports.outputs.map((p) => '<div class="gn-port out" data-port="out:' + esc(p.name) + '" data-type="' + p.type + '"><span>' + esc(portLabel(p.name)) + '</span><i class="gn-dot t-' + p.type + '"></i></div>').join('');
    return '<div class="wb-node gn gn--' + def.category + (selected ? ' selected' : '') + (status ? ' st-' + token(status) : '') + '" data-node="' + esc(node.id) + '" style="left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px">' +
      '<div class="gn-head" data-drag><span class="gn-title" title="' + esc(t('nodeDesc_' + node.type)) + '">' + esc(label(node)) + '</span><span data-live="badge">' + statusBadge(node) + '</span>' +
      (def.outputs.length || node.type === 'http' || node.type === 'preview' ? '<button type="button" class="icon-button inline gn-run" data-action="wb-g-run-node" data-id="' + esc(node.id) + '" title="' + h('wbRunNode') + '" aria-label="' + h('wbRunNode') + '">' + icon('play') + '</button>' : '') + '</div>' +
      '<div class="gn-body"><div class="gn-ports"><div class="gn-inputs">' + inputs + '</div><div class="gn-outputs">' + outputs + '</div></div>' +
      '<div class="gn-params">' + def.params.map((param) => widget(node, param)).join('') + '</div><div class="gn-result" data-live="result">' + resultHtml(node) + '</div></div>' +
      '<span class="wb-resize" data-resize></span></div>';
  }
  function boardBody(node) {
    const text = '<div class="wb-node-text" data-edit title="' + h('wbEditHint') + '">' + esc(node.text || '') + '</div>';
    if (node.type === 'note' || node.type === 'group') return text;
    if (node.type === 'prompt') return text + '<div class="button-row wb-node-actions">' + action('wbToImage', 'wb-node-prompt', 'image:' + node.id) + action('wbToVideoShort', 'wb-node-prompt', 'video:' + node.id) + '</div>';
    const asset = node.assetId && findAsset(node.assetId);
    const media = asset ? valueHtml({ type: mediaType(asset), assetId: asset.id }, node.id, 'm') : node.assetId ? '<p class="hint">' + h('wbMissingAsset') + '</p>' : '';
    return (media ? '<div class="wb-node-media">' + media + '</div>' : '') + (node.type === 'asset' ? '<div class="wb-node-caption">' + esc(asset?.name || '') + '</div>' : text) +
      (node.planId ? '<div class="button-row wb-node-actions">' + action('wbOpenPlan', 'wb-open-plan', node.planId) + '</div>' : '');
  }
  function boardHtml(node) {
    const selected = wb.selected.has(node.id);
    const palette = selected && ['note', 'prompt', 'group', 'shot'].includes(node.type) ? '<div class="wb-palette">' + COLORS.map((c) => '<button type="button" class="wb-swatch color-' + c + '" data-action="wb-node-color" data-id="' + esc(node.id + ':' + c) + '" aria-label="' + h('wbColor') + ' ' + c + '"></button>').join('') + '</div>' : '';
    return '<div class="wb-node wb-node--' + node.type + (node.color ? ' color-' + node.color : '') + (selected ? ' selected' : '') + '" data-node="' + esc(node.id) + '" style="left:' + node.x + 'px;top:' + node.y + 'px;width:' + node.w + 'px;height:' + node.h + 'px">' +
      '<div class="wb-node-head" data-drag><span>' + h('node_' + node.type) + '</span>' + palette + '</div><div class="wb-node-body">' + boardBody(node) + '</div>' +
      (node.type !== 'group' ? '<span class="wb-port" data-port title="↦"></span>' : '') + '<span class="wb-resize" data-resize></span></div>';
  }
  const nodeHtml = (node) => isExec(node) ? execHtml(node) : boardHtml(node);

  // ---------- 坐标与连线 ----------
  function toWorld(clientX, clientY) {
    const rect = byId('wbViewport').getBoundingClientRect();
    const v = C().viewport;
    return { x: (clientX - rect.left - v.x) / v.zoom, y: (clientY - rect.top - v.y) / v.zoom };
  }
  function viewCenter() {
    const rect = byId('wbViewport').getBoundingClientRect();
    return toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }
  function portPoint(nodeId, dir, name) {
    const el = byId('wbWorld')?.querySelector('[data-node="' + CSS.escape(nodeId) + '"] [data-port="' + dir + ':' + CSS.escape(name) + '"] .gn-dot');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  function curve(a, b) {
    const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
    return 'M' + a.x + ',' + a.y + ' C' + (a.x + dx) + ',' + a.y + ' ' + (b.x - dx) + ',' + b.y + ' ' + b.x + ',' + b.y;
  }
  function edgeType(edge) {
    const source = C().nodes.find((n) => n.id === edge.from);
    return source ? portsOf(source).outputs.find((p) => p.name === edge.fromPort)?.type || 'any' : 'any';
  }
  function edgePath(edge) {
    const nodes = C().nodes;
    let a, b;
    if (edge.fromPort) {
      a = portPoint(edge.from, 'out', edge.fromPort);
      b = portPoint(edge.to, 'in', edge.toPort);
    } else {
      const from = nodes.find((n) => n.id === edge.from);
      const to = nodes.find((n) => n.id === edge.to);
      if (from && to) { a = { x: from.x + from.w, y: from.y + from.h / 2 }; b = { x: to.x, y: to.y + to.h / 2 }; }
    }
    if (!a || !b) return '';
    const d = curve(a, b);
    const cls = edge.fromPort ? ' wire t-' + edgeType(edge) : '';
    return '<path class="wb-edge' + cls + (wb.selectedEdge === edge.id ? ' selected' : '') + '" d="' + d + '"' + (edge.fromPort ? '' : ' marker-end="url(#wbArrow)"') + '/><path class="wb-edge-hit" data-edge="' + esc(edge.id) + '" d="' + d + '"/>';
  }
  function drawEdges() {
    const svg = byId('wbEdges');
    if (svg) svg.innerHTML = '<defs><marker id="wbArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>' + C().edges.map(edgePath).join('');
  }
  function drawWorld() {
    const world = byId('wbWorld');
    if (!world || !C()) return;
    const ordered = [...C().nodes].sort((a, b) => (a.type === 'group' ? 0 : 1) - (b.type === 'group' ? 0 : 1));
    world.innerHTML = '<svg class="wb-edges" id="wbEdges"></svg>' + ordered.map(nodeHtml).join('');
    applyViewport();
    drawEdges();
    const empty = byId('wbCanvasEmpty');
    if (empty) empty.hidden = C().nodes.length > 0;
    for (const node of C().nodes) {
      if (!isExec(node)) continue;
      const el = world.querySelector('[data-node="' + CSS.escape(node.id) + '"]');
      for (const media of el?.querySelectorAll('.gn-result img, .gn-result video') || []) media.addEventListener(media.tagName === 'IMG' ? 'load' : 'loadedmetadata', () => fitHeight(el, node), { once: true });
    }
  }
  function applyViewport() {
    const v = C().viewport;
    const world = byId('wbWorld');
    if (world) world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.zoom + ')';
    const zoom = document.querySelector('.wb-zoom');
    if (zoom) zoom.textContent = Math.round(v.zoom * 100) + '%';
    const viewport = byId('wbViewport');
    if (viewport) { viewport.style.backgroundSize = (24 * v.zoom) + 'px ' + (24 * v.zoom) + 'px'; viewport.style.backgroundPosition = v.x + 'px ' + v.y + 'px'; }
  }
  /** 结果出来后把节点拉高到能完整显示，像 ComfyUI 一样随内容生长（只增不减，最多 900）。 */
  function fitHeight(el, node) {
    const body = el.querySelector('.gn-body');
    const result = el.querySelector('.gn-result');
    if (!body || !result || !result.innerHTML) return;
    const parts = ['.gn-head', '.gn-ports', '.gn-params'].reduce((sum, sel) => sum + (el.querySelector(sel)?.offsetHeight || 0), 0);
    const need = Math.ceil(parts + result.scrollHeight + 34);
    if (need <= node.h || need > 900) return;
    node.h = need;
    el.style.height = need + 'px';
    drawEdges();
    wb.canvasDirty = true;
    saveSoon(1500);
  }
  /** 运行中只刷新节点状态和结果，不重建节点，避免打断正在编辑的参数。 */
  function updateResults() {
    const world = byId('wbWorld');
    if (!world) return;
    for (const node of C().nodes) {
      if (!isExec(node)) continue;
      const el = world.querySelector('[data-node="' + CSS.escape(node.id) + '"]');
      if (!el) continue;
      const status = C().outputs?.[node.id]?.status || '';
      el.className = el.className.replace(/\s?st-[\w-]+/g, '') + (status ? ' st-' + token(status) : '');
      const badge = el.querySelector('[data-live="badge"]');
      if (badge) badge.innerHTML = statusBadge(node);
      const result = el.querySelector('[data-live="result"]');
      const next = resultHtml(node);
      if (result && result.dataset.sig !== next) {
        result.innerHTML = next;
        result.dataset.sig = next;
        fitHeight(el, node);
        for (const media of result.querySelectorAll('img, video')) media.addEventListener(media.tagName === 'IMG' ? 'load' : 'loadedmetadata', () => fitHeight(el, node), { once: true });
      }
    }
    drawEdges();
    updateRunBar();
  }
  function updateRunBar() {
    const run = C()?.run;
    const bar = byId('wbRunState');
    if (bar) {
      const key = !run ? 'wbRunIdle' : { running: 'wbRunRunning', completed: 'wbRunDone', failed: 'wbRunFailed', cancelled: 'wbRunCancelled' }[run.status] || 'wbRunIdle';
      bar.textContent = t(key) + (run?.status === 'failed' && run.error ? '：' + run.error : '');
      bar.className = 'gn-runstate s-' + token(run?.status || 'idle');
      bar.title = run?.error || '';
    }
    const running = run?.status === 'running';
    for (const name of ['wb-g-run', 'wb-g-run-selected']) { const b = document.querySelector('[data-action="' + name + '"]'); if (b) b.disabled = running; }
    const stop = document.querySelector('[data-action="wb-g-stop"]');
    if (stop) stop.hidden = !running;
  }

  // ---------- 编辑器 ----------
  function renderEditor() {
    if (!wb.canvasId) return renderList();
    if (!C() || !defs) return '<p class="empty-state">' + h('wbLoading') + '</p>';
    const c = C();
    const tool = (labelKey, name, glyph, id = '') => '<button type="button" class="icon-button" data-action="' + name + '"' + (id ? ' data-id="' + id + '"' : '') + ' title="' + h(labelKey) + '" aria-label="' + h(labelKey) + '">' + icon(glyph) + '</button>';
    const templates = [['textImage', 'wbTplTextImage'], ['story', 'wbTplStory'], ['multi', 'wbTplMulti'], ['comfy', 'wbTplComfy'], ['api', 'wbTplApi']];
    return '<div class="wb-canvas' + (wb.drawer ? ' drawer-open' : '') + '"><div class="wb-canvas-toolbar">' + tool('wbBack', 'wb-canvas-back', 'arrow-left') +
      '<input id="wbCanvasTitle" class="wb-canvas-title" maxlength="120" value="' + esc(c.title) + '" aria-label="' + h('wbCanvas') + '">' +
      (c.planId && records(wb.data?.plans).some((p) => p.id === c.planId) ? '<button type="button" class="button micro" data-action="wb-open-plan" data-id="' + esc(c.planId) + '">' + icon('board') + h('wbOpenSourcePlan') + '</button>' : '') +
      '<span class="control-divider"></span>' +
      '<button type="button" class="button micro" data-action="wb-g-palette">' + icon('plus') + h('wbAddNode') + '</button>' +
      '<details class="gn-menu"><summary class="button micro">' + icon('board') + h('wbTemplates') + '</summary><div class="gn-menu-list">' + templates.map(([id, key]) => '<button type="button" data-action="wb-g-template" data-id="' + id + '">' + h(key) + '</button>').join('') + '</div></details>' +
      '<span class="control-divider"></span><button type="button" class="button micro primary" data-action="wb-g-run" title="Ctrl+Enter">' + icon('play') + h('wbRun') + '</button>' +
      '<button type="button" class="button micro" data-action="wb-g-run-selected">' + h('wbRunSelected') + '</button>' +
      '<button type="button" class="button micro danger" data-action="wb-g-stop" hidden>' + icon('stop') + h('wbStopRun') + '</button><span class="gn-runstate" id="wbRunState"></span>' +
      '<span class="control-divider"></span>' + tool('wbZoomOut', 'wb-canvas-zoom', 'minus', 'out') +
      '<button type="button" class="button micro wb-zoom" data-action="wb-canvas-zoom" data-id="reset" title="' + h('wbZoomReset') + '">' + Math.round(c.viewport.zoom * 100) + '%</button>' +
      tool('wbZoomIn', 'wb-canvas-zoom', 'plus', 'in') + tool('wbZoomFit', 'wb-canvas-zoom', 'fit', 'fit') + tool('wbDeleteSelected', 'wb-canvas-delete', 'trash') + tool('wbAssetDrawer', 'wb-canvas-drawer', 'properties') +
      '<span class="wb-save-state" id="wbCanvasSave"></span></div>' +
      '<div class="wb-viewport" id="wbViewport" tabindex="0" aria-label="' + h('wbCanvas') + '"><div class="wb-world" id="wbWorld"></div>' +
      '<p class="wb-canvas-empty" id="wbCanvasEmpty"' + (c.nodes.length ? ' hidden' : '') + '>' + h('wbCanvasEmpty') + '</p><p class="wb-canvas-hint">' + h('wbCanvasHint') + '</p><div class="gn-palette" id="wbPalette" hidden></div></div>' +
      '<aside class="wb-drawer"><input id="wbDrawerQuery" type="search" placeholder="' + h('wbBinSearch') + '" aria-label="' + h('wbBinSearch') + '"><p class="hint">' + h('wbDragAssets') + '</p><div class="wb-drawer-list" id="wbDrawerList">' + drawerItems('') + '</div></aside></div>';
  }
  function drawerItems(query) {
    const q = query.trim().toLocaleLowerCase(locale);
    return summary.assets.filter((a) => ['image', 'video', 'audio'].includes(mediaType(a)) && (!q || String(a.name || '').toLocaleLowerCase(locale).includes(q))).slice(0, 200)
      .map((a) => '<div class="wb-drawer-item" draggable="true" data-drag-asset="' + esc(a.id) + '" title="' + esc(a.name || '') + '">' + assetThumb(a) + '<span>' + esc(a.name || '') + '</span></div>').join('') || '<p class="hint">' + h('assetEmpty') + '</p>';
  }
  function setCanvasSave(key) { const el = byId('wbCanvasSave'); if (el) el.textContent = key ? t(key) : ''; }
  function saveSoon(delay = 700) {
    setCanvasSave('wbSaving');
    clearTimeout(wb.canvasTimer);
    wb.canvasTimer = setTimeout(() => { void flush(); }, delay);
  }
  async function flush() {
    clearTimeout(wb.canvasTimer);
    if (!C() || !wb.canvasDirty) return;
    if (wb.canvasSaving) { await new Promise((resolve) => setTimeout(resolve, 300)); return flush(); }
    wb.canvasDirty = false;
    wb.canvasSaving = true;
    const c = C();
    try {
      await api('/workbench/canvases/' + asId(c.id), { method: 'PUT', body: { title: c.title, nodes: c.nodes, edges: c.edges, viewport: c.viewport } });
      setCanvasSave(wb.canvasDirty ? 'wbSaving' : 'wbSavedAt');
    } catch (error) {
      wb.canvasDirty = true;
      setCanvasSave('wbSaveFailed');
      showToast(error.message, true);
    } finally { wb.canvasSaving = false; }
  }
  function changed(redraw = true, delay) {
    wb.canvasDirty = true;
    if (redraw) drawWorld();
    saveSoon(delay);
  }
  async function openCanvas(id, { fit = false } = {}) {
    if (wb.canvasId && wb.canvasId !== id) await flush();
    wb.canvasId = id;
    wb.canvas = null;
    wb.selected = new Set();
    wb.selectedEdge = '';
    wb.fitPending = fit;
    selectPage('canvas');
    try {
      await loadDefs();
      wb.canvas = await api('/workbench/canvases/' + asId(id));
    } catch (error) { showToast(error.message, true); wb.canvasId = ''; }
    if (page === 'canvas') { renderTitle(); renderPage(); }
    if (wb.canvas?.run?.status === 'running') watchRun();
  }
  function addNode(type, at, extra = {}) {
    const center = at || viewCenter();
    const [w, h0] = SIZES[type] || [240, 200];
    const node = { id: uid(), type, x: Math.round(center.x - w / 2), y: Math.round(center.y - 40), w, h: h0, ...extra };
    if (defs?.[type]) node.params = { ...Object.fromEntries(defs[type].params.filter((p) => p.default !== undefined).map((p) => [p.name, p.default])), ...(extra.params || {}) };
    if (type === 'note' && !node.color) node.color = 'yellow';
    if (type === 'group' && node.text === undefined) node.text = t('node_group');
    C().nodes.push(node);
    wb.selected = new Set([node.id]);
    changed();
    return node;
  }
  function connect(from, fromPort, to, toPort) {
    const target = C().nodes.find((n) => n.id === to);
    const source = C().nodes.find((n) => n.id === from);
    if (!target || !source || from === to) return false;
    const out = portsOf(source).outputs.find((p) => p.name === fromPort);
    const input = portsOf(target).inputs.find((p) => p.name === toPort);
    if (!out || !input) return false;
    if (!compatible(out.type, input.type)) { showToast(t('wbIncompatible', { from: out.type, to: input.type }), true); return false; }
    const def = defs[target.type]?.inputs.find((p) => p.name === toPort);
    if (!def?.multiple) C().edges = C().edges.filter((e) => !(e.to === to && e.toPort === toPort));
    if (C().edges.some((e) => e.from === from && e.fromPort === fromPort && e.to === to && e.toPort === toPort)) return true;
    C().edges.push({ id: uid(), from, fromPort, to, toPort });
    return true;
  }
  function deleteSelection() {
    const c = C();
    if (wb.selectedEdge) {
      c.edges = c.edges.filter((e) => e.id !== wb.selectedEdge);
      wb.selectedEdge = '';
    } else if (wb.selected.size) {
      c.nodes = c.nodes.filter((n) => !wb.selected.has(n.id));
      c.edges = c.edges.filter((e) => !wb.selected.has(e.from) && !wb.selected.has(e.to));
      wb.selected.clear();
    } else return;
    changed();
  }
  function duplicateSelection() {
    const ids = new Map();
    const copies = C().nodes.filter((n) => wb.selected.has(n.id)).map((n) => { const copy = structuredClone(n); copy.id = uid(); copy.x += 40; copy.y += 40; ids.set(n.id, copy.id); return copy; });
    if (!copies.length) return;
    const edges = C().edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({ ...e, id: uid(), from: ids.get(e.from), to: ids.get(e.to) }));
    C().nodes.push(...copies);
    C().edges.push(...edges);
    wb.selected = new Set(copies.map((n) => n.id));
    changed();
  }
  function zoomAt(factor, clientX, clientY) {
    const v = C().viewport;
    const rect = byId('wbViewport').getBoundingClientRect();
    const cx = clientX ?? rect.left + rect.width / 2;
    const cy = clientY ?? rect.top + rect.height / 2;
    const next = Math.min(3, Math.max(0.1, v.zoom * factor));
    const wx = (cx - rect.left - v.x) / v.zoom;
    const wy = (cy - rect.top - v.y) / v.zoom;
    v.x = cx - rect.left - wx * next;
    v.y = cy - rect.top - wy * next;
    v.zoom = Math.round(next * 1000) / 1000;
    applyViewport();
    drawEdges();
    wb.canvasDirty = true;
    saveSoon(1200);
  }
  function fitCanvas() {
    const c = C();
    const rect = byId('wbViewport').getBoundingClientRect();
    if (!c.nodes.length) { c.viewport = { x: rect.width / 2, y: rect.height / 3, zoom: 1 }; applyViewport(); return; }
    const minX = Math.min(...c.nodes.map((n) => n.x)), minY = Math.min(...c.nodes.map((n) => n.y));
    const maxX = Math.max(...c.nodes.map((n) => n.x + n.w)), maxY = Math.max(...c.nodes.map((n) => n.y + n.h));
    const zoom = Math.min(1, Math.max(0.15, Math.min((rect.width - 80) / (maxX - minX || 1), (rect.height - 100) / (maxY - minY || 1))));
    c.viewport = { zoom: Math.round(zoom * 1000) / 1000, x: rect.width / 2 - (minX + maxX) / 2 * zoom, y: rect.height / 2 - (minY + maxY) / 2 * zoom + 10 };
    applyViewport();
    drawEdges();
    wb.canvasDirty = true;
    saveSoon(1200);
  }
  function editNodeText(nodeEl) {
    const node = C().nodes.find((n) => n.id === nodeEl.dataset.node);
    const target = nodeEl.querySelector('[data-edit]');
    if (!node || !target) return;
    const area = document.createElement('textarea');
    area.className = 'wb-node-editor';
    area.value = node.text || '';
    area.maxLength = 4000;
    target.replaceWith(area);
    area.focus();
    area.addEventListener('blur', () => { node.text = area.value; changed(); }, { once: true });
    area.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); area.blur(); } event.stopPropagation(); });
  }

  // ---------- 节点搜索面板 ----------
  function paletteItems(query) {
    const q = query.trim().toLocaleLowerCase(locale);
    const wire = wb.pendingWire;
    const types = [...Object.keys(defs || {}), ...BOARD_TYPES];
    return types.filter((type) => {
      if (wire) {
        if (!defs[type]) return false;
        const node = { type, params: {} };
        if (!portsOf(node).inputs.some((p) => compatible(wire.type, p.type))) return false;
      }
      const text = [t('node_' + type), t('nodeDesc_' + type), type].join(' ').toLocaleLowerCase(locale);
      return !q || text.includes(q);
    }).sort((a, b) => CATEGORY_ORDER.indexOf(defs?.[a]?.category || 'board') - CATEGORY_ORDER.indexOf(defs?.[b]?.category || 'board'));
  }
  function renderPalette() {
    const box = byId('wbPalette');
    if (!box) return;
    const query = byId('wbPaletteQuery')?.value || '';
    const items = paletteItems(query);
    wb.paletteIndex = Math.min(wb.paletteIndex || 0, Math.max(0, items.length - 1));
    let lastCat = '';
    byId('wbPaletteList').innerHTML = items.map((type, i) => {
      const cat = defs?.[type]?.category || 'board';
      const headerHtml = cat !== lastCat ? '<p class="gn-palette-cat">' + h('cat_' + cat) + '</p>' : '';
      lastCat = cat;
      return headerHtml + '<button type="button" class="gn-palette-item' + (i === wb.paletteIndex ? ' on' : '') + '" data-action="wb-g-add" data-id="' + type + '"><strong>' + h('node_' + type) + '</strong><span>' + h('nodeDesc_' + type) + '</span></button>';
    }).join('') || '<p class="hint">' + h('noMatches') + '</p>';
  }
  function openPalette(clientX, clientY) {
    const box = byId('wbPalette');
    const rect = byId('wbViewport').getBoundingClientRect();
    const x = clientX ?? rect.left + rect.width / 2 - 140;
    const y = clientY ?? rect.top + 60;
    wb.paletteAt = toWorld(x, y);
    box.style.left = Math.min(rect.width - 300, Math.max(8, x - rect.left)) + 'px';
    box.style.top = Math.min(rect.height - 340, Math.max(8, y - rect.top)) + 'px';
    box.innerHTML = '<input id="wbPaletteQuery" type="search" placeholder="' + h('wbSearchNodes') + '" aria-label="' + h('wbSearchNodes') + '" autocomplete="off"><div class="gn-palette-list" id="wbPaletteList"></div>';
    box.hidden = false;
    wb.paletteIndex = 0;
    renderPalette();
    byId('wbPaletteQuery').focus();
  }
  function closePalette() {
    const box = byId('wbPalette');
    if (box) box.hidden = true;
    wb.pendingWire = null;
  }
  function addFromPalette(type) {
    const at = wb.paletteAt;
    const wire = wb.pendingWire;
    closePalette();
    const node = addNode(type, at ? { x: at.x + (SIZES[type]?.[0] || 240) / 2, y: at.y + 40 } : null);
    if (wire && defs[type]) {
      const input = portsOf(node).inputs.find((p) => compatible(wire.type, p.type));
      if (input) { connect(wire.from, wire.fromPort, node.id, input.name); changed(); }
    }
  }

  // ---------- 鼠标交互 ----------
  function mount(content) {
    content.classList.add('bleed');
    const viewport = byId('wbViewport');
    if (!viewport || !C()) return;
    const v = C().viewport || { x: 0, y: 0, zoom: 1 };
    C().viewport = v;
    drawWorld();
    if (wb.fitPending || (v.x === 0 && v.y === 0)) { wb.fitPending = false; fitCanvas(); }
    updateRunBar();
    viewport.addEventListener('pointerdown', (event) => { if (event.button === 0 || event.button === 1) pointer(event); });
    viewport.addEventListener('wheel', (event) => {
      if (event.target.closest('.gn-params textarea, .gn-text pre, .gn-palette, .gn-json')) return;
      event.preventDefault();
      zoomAt(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)), event.clientX, event.clientY);
    }, { passive: false });
    viewport.addEventListener('dblclick', (event) => {
      if (event.target.closest('.gn-palette')) return;
      const nodeEl = event.target.closest('[data-node]');
      if (nodeEl) {
        if (event.target.closest('[data-edit]')) editNodeText(nodeEl);
        else if (event.target.closest('.gn-title')) renameNode(nodeEl.dataset.node);
        return;
      }
      openPalette(event.clientX, event.clientY);
    });
    viewport.addEventListener('dragover', (event) => {
      if ([...event.dataTransfer.types].some((type) => type === 'Files' || type === 'text/x-ikun-asset')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }
    });
    viewport.addEventListener('drop', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const at = toWorld(event.clientX, event.clientY);
      const assetId = event.dataTransfer.getData('text/x-ikun-asset');
      if (assetId) { addNode('load', { x: at.x + 130, y: at.y }, { params: { assetId } }); return; }
      const done = await importMany(Array.from(event.dataTransfer.files || []), C().projectId);
      done.forEach((asset, i) => addNode('load', { x: at.x + 130 + i * 40, y: at.y + i * 40 }, { params: { assetId: asset.id } }));
    });
    content.querySelector('.wb-drawer')?.addEventListener('dragstart', (event) => {
      const item = event.target.closest('[data-drag-asset]');
      if (!item) return;
      event.dataTransfer.setData('text/x-ikun-asset', item.dataset.dragAsset);
      event.dataTransfer.effectAllowed = 'copy';
    });
  }
  function renameNode(id) {
    const node = C().nodes.find((n) => n.id === id);
    if (!node) return;
    showDialog('rename', '<label class="field"><span>' + h('rename') + '</span><input name="title" maxlength="80" value="' + esc(label(node)) + '" autofocus></label>', (data) => {
      node.title = data.get('title').trim();
      changed();
    });
  }
  function startWire(event, from, fromPort, type) {
    const svg = byId('wbEdges');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('class', 'wb-edge wire wb-edge--draft t-' + type);
    svg.append(line);
    const start = portPoint(from, 'out', fromPort);
    for (const el of byId('wbWorld').querySelectorAll('.gn-port.in')) {
      const ok = el.closest('[data-node]').dataset.node !== from && compatible(type, el.dataset.type);
      el.classList.toggle('can-drop', ok);
      el.classList.toggle('no-drop', !ok);
    }
    return {
      move: (e) => { const p = toWorld(e.clientX, e.clientY); line.setAttribute('d', curve(start, p)); },
      finish: (e) => {
        line.remove();
        for (const el of byId('wbWorld')?.querySelectorAll('.gn-port.in') || []) el.classList.remove('can-drop', 'no-drop');
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const portEl = under?.closest('.gn-port.in');
        const nodeEl = under?.closest('[data-node]');
        if (portEl) {
          if (connect(from, fromPort, nodeEl.dataset.node, portEl.dataset.port.slice(3))) changed();
        } else if (nodeEl && nodeEl.dataset.node !== from) {
          const target = C().nodes.find((n) => n.id === nodeEl.dataset.node);
          const input = target && portsOf(target).inputs.find((p) => compatible(type, p.type) && !C().edges.some((ed) => ed.to === target.id && ed.toPort === p.name)) ||
            target && portsOf(target).inputs.find((p) => compatible(type, p.type));
          if (input && connect(from, fromPort, target.id, input.name)) changed();
        } else if (!nodeEl && under?.closest('#wbViewport')) {
          wb.pendingWire = { from, fromPort, type };
          openPalette(e.clientX, e.clientY);
          wb.pendingWire = { from, fromPort, type };
          renderPalette();
        }
      }
    };
  }
  function pointer(event) {
    const viewport = byId('wbViewport');
    const target = event.target;
    if (target.closest('.gn-palette')) return;
    if (!byId('wbPalette').hidden) closePalette();
    const nodeEl = target.closest('[data-node]');
    const outPort = target.closest('.gn-port.out');
    const inPort = target.closest('.gn-port.in');
    if (event.button === 0 && !outPort && !inPort && target.closest('button, a, textarea, input, select, video, audio, summary, .wb-node-editor, .gn-text pre, .gn-json')) return;
    viewport.focus({ preventScroll: true });
    const start = { x: event.clientX, y: event.clientY };
    const v = C().viewport;
    let move = () => {};
    let finish = () => {};
    if (outPort && nodeEl) {
      ({ move, finish } = startWire(event, nodeEl.dataset.node, outPort.dataset.port.slice(4), outPort.dataset.type));
    } else if (inPort && nodeEl) {
      const name = inPort.dataset.port.slice(3);
      const existing = C().edges.filter((e) => e.to === nodeEl.dataset.node && e.toPort === name).at(-1);
      if (!existing) return;
      C().edges = C().edges.filter((e) => e !== existing);
      drawEdges();
      ({ move, finish } = startWire(event, existing.from, existing.fromPort, edgeType(existing)));
      const done = finish;
      finish = (e) => { done(e); changed(false); drawEdges(); };
    } else if (event.button === 1 || (!nodeEl && !target.closest('[data-edge]'))) {
      if (event.button === 0 && !event.shiftKey && (wb.selected.size || wb.selectedEdge)) { wb.selected.clear(); wb.selectedEdge = ''; markSelection(); }
      const origin = { x: v.x, y: v.y };
      viewport.classList.add('panning');
      move = (e) => { v.x = origin.x + e.clientX - start.x; v.y = origin.y + e.clientY - start.y; applyViewport(); };
      finish = () => { viewport.classList.remove('panning'); if (v.x !== origin.x || v.y !== origin.y) { wb.canvasDirty = true; saveSoon(1200); } };
    } else if (target.closest('[data-edge]')) {
      wb.selectedEdge = target.closest('[data-edge]').dataset.edge;
      wb.selected.clear();
      markSelection();
      drawEdges();
      return;
    } else {
      const id = nodeEl.dataset.node;
      const node = C().nodes.find((n) => n.id === id);
      if (!node) return;
      wb.selectedEdge = '';
      if (target.closest('.wb-port[data-port]')) {
        const svg = byId('wbEdges');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        line.setAttribute('class', 'wb-edge wb-edge--draft');
        svg.append(line);
        const a = { x: node.x + node.w, y: node.y + node.h / 2 };
        move = (e) => line.setAttribute('d', curve(a, toWorld(e.clientX, e.clientY)));
        finish = (e) => {
          line.remove();
          const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]')?.dataset.node;
          if (to && to !== id && !C().edges.some((edge) => edge.from === id && edge.to === to && !edge.fromPort)) { C().edges.push({ id: uid(), from: id, to }); changed(false); drawEdges(); }
        };
      } else if (target.closest('[data-resize]')) {
        const origin = { w: node.w, h: node.h };
        move = (e) => {
          node.w = Math.max(160, Math.round(origin.w + (e.clientX - start.x) / v.zoom));
          node.h = Math.max(80, Math.round(origin.h + (e.clientY - start.y) / v.zoom));
          nodeEl.style.width = node.w + 'px';
          nodeEl.style.height = node.h + 'px';
          drawEdges();
        };
        finish = () => changed(false);
      } else {
        if (event.shiftKey || event.ctrlKey) { if (wb.selected.has(id)) wb.selected.delete(id); else wb.selected.add(id); }
        else if (!wb.selected.has(id)) wb.selected = new Set([id]);
        markSelection();
        const moving = C().nodes.filter((n) => wb.selected.has(n.id));
        if (node.type === 'group' && moving.length === 1) {
          for (const other of C().nodes) if (other !== node && other.x >= node.x && other.y >= node.y && other.x + other.w <= node.x + node.w && other.y + other.h <= node.y + node.h) moving.push(other);
        }
        const origins = moving.map((n) => ({ n, x: n.x, y: n.y }));
        let moved = false;
        move = (e) => {
          const dx = (e.clientX - start.x) / v.zoom, dy = (e.clientY - start.y) / v.zoom;
          if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
          moved = true;
          for (const o of origins) {
            o.n.x = Math.round(o.x + dx);
            o.n.y = Math.round(o.y + dy);
            const el = viewport.querySelector('[data-node="' + CSS.escape(o.n.id) + '"]');
            if (el) { el.style.left = o.n.x + 'px'; el.style.top = o.n.y + 'px'; }
          }
          drawEdges();
        };
        finish = () => { if (moved) changed(false); };
      }
    }
    event.preventDefault();
    const up = (e) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      finish(e);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
  function markSelection() {
    for (const el of byId('wbWorld')?.querySelectorAll('.wb-node') || []) el.classList.toggle('selected', wb.selected.has(el.dataset.node));
    for (const id of wb.selected) {
      const node = C().nodes.find((n) => n.id === id);
      if (node && !isExec(node) && ['note', 'prompt', 'group', 'shot'].includes(node.type)) { drawWorld(); return; }
    }
  }

  // ---------- 运行 ----------
  async function run(body = {}) {
    await flush();
    const result = await api('/workbench/canvases/' + asId(C().id) + '/run', { method: 'POST', body });
    Object.assign(C(), result);
    updateResults();
    watchRun();
  }
  function watchRun() {
    clearTimeout(pollTimer);
    const id = C()?.id;
    let misses = 0;
    const tick = async () => {
      if (!C() || C().id !== id || page !== 'canvas') return;
      try {
        const result = await api('/workbench/canvases/' + asId(id) + '/run');
        if (C()?.id !== id) return;
        const assets = Object.values(result.outputs || {}).flatMap((o) => Object.values(o.output || {}).flat()).map((v) => v?.assetId).filter(Boolean);
        if (assets.some((assetId) => !findAsset(assetId))) {
          await refresh();
          const drawer = byId('wbDrawerList');
          if (drawer) drawer.innerHTML = drawerItems(byId('wbDrawerQuery')?.value || '');
        }
        const wasRunning = C().run?.status === 'running';
        Object.assign(C(), result);
        updateResults();
        if (wasRunning && result.run && result.run.status !== 'running') {
          window.dispatchEvent(new CustomEvent('ikun:graph-finished', { detail: { title: C().title, status: result.run.status, error: result.run.error || '' } }));
        }
        const waitingAssets = assets.some((assetId) => !findAsset(assetId)) && ++misses < 10;
        if (result.run?.status === 'running' || waitingAssets) pollTimer = setTimeout(tick, 1000);
        else if (result.run?.status === 'failed' && result.run.error) showToast(result.run.error, true);
      } catch { pollTimer = setTimeout(tick, 2500); }
    };
    pollTimer = setTimeout(tick, 600);
  }

  // ---------- 模板 ----------
  function insertTemplate(id) {
    // 已有节点时放在现有内容下方，避免叠在一起。
    const existing = C().nodes;
    const hadNodes = existing.length > 0;
    const o = hadNodes
      ? { x: Math.min(...existing.map((n) => n.x)) + 600, y: Math.max(...existing.map((n) => n.y + n.h)) + 260 }
      : viewCenter();
    const p = (dx, dy) => ({ x: Math.round(o.x - 600 + dx), y: Math.round(o.y - 160 + dy) });
    const make = (type, pos, params = {}, extra = {}) => {
      const [w, h0] = SIZES[type];
      const node = { id: uid(), type, ...pos, w, h: h0, params: { ...Object.fromEntries((defs[type]?.params || []).filter((x) => x.default !== undefined).map((x) => [x.name, x.default])), ...params }, ...extra };
      C().nodes.push(node);
      return node;
    };
    const wire = (a, ap, b, bp) => C().edges.push({ id: uid(), from: a.id, fromPort: ap, to: b.id, toPort: bp });
    if (id === 'textImage') {
      const text = make('text', p(0, 0), { text: t('seedImage') });
      const gen = make('image-gen', p(360, 0));
      const view = make('preview', p(720, 0));
      wire(text, 'text', gen, 'prompt'); wire(gen, 'image', view, 'value');
    } else if (id === 'story') {
      const text = make('text', p(0, 0), { text: '一只橘猫在雨夜的便利店打工' });
      const llm = make('llm', p(340, 0), { system: '把用户的创意扩写成一段适合 AI 生图的英文提示词：主体、动作、场景、光线、镜头、画风。只输出提示词。' });
      const gen = make('image-gen', p(700, -60));
      const vid = make('video-gen', p(1040, 0));
      const view = make('preview', p(1380, 0));
      wire(text, 'text', llm, 'prompt'); wire(llm, 'text', gen, 'prompt'); wire(llm, 'text', vid, 'prompt'); wire(gen, 'image', vid, 'image'); wire(vid, 'video', view, 'value');
    } else if (id === 'multi') {
      const cut = make('concat', p(760, 120));
      for (let i = 0; i < 3; i++) {
        const text = make('text', p(0, i * 300 - 120), { text: ['清晨的城市天际线', '咖啡馆里的特写', '夜晚街道霓虹'][i] });
        const gen = make('image-gen', p(380, i * 300 - 120));
        wire(text, 'text', gen, 'prompt'); wire(gen, 'image', cut, 'clips');
      }
      const view = make('preview', p(1120, 120));
      wire(cut, 'video', view, 'value');
    } else if (id === 'comfy') {
      const text = make('text', p(0, 0), { text: t('seedImage') });
      const node = make('comfy', p(360, 0));
      const view = make('preview', p(720, 0));
      wire(node, 'image', view, 'value');
      setTimeout(() => actions['wb-g-comfy'](node.id, text.id), 50);
    } else if (id === 'api') {
      const text = make('text', p(0, 0), { text: '' });
      const node = make('http', p(360, 0));
      const view = make('preview', p(720, 0));
      wire(node, 'out', view, 'value');
      void text;
    }
    document.querySelector('.gn-menu')?.removeAttribute('open');
    changed();
    if (hadNodes) requestAnimationFrame(fitCanvas);
  }

  // ---------- ComfyUI 工作流设置 ----------
  async function comfyDialog(nodeId, connectFrom) {
    const node = C().nodes.find((n) => n.id === nodeId);
    if (!node) return;
    let analysis = null;
    const status = await api('/workbench/comfy').catch(() => null);
    const render = () => {
      const bindings = records(node.params?.bindings);
      const chosen = new Set(bindings.map((b) => b.target));
      const values = node.params?.values || {};
      const list = analysis ? '<div class="gn-bindings"><p class="hint">' + h('wbComfyPorts') + ' · ' + h('wbComfyNodes', { count: analysis.nodeCount }) + '</p>' + analysis.suggestions.map((s, i) => {
        const port = ['text', 'image'].includes(s.type);
        return '<div class="gn-binding"><label class="checkbox"><input type="checkbox" name="b' + i + '"' + (chosen.has(s.target) || (!bindings.length && port && s.name !== 'negative') ? ' checked' : '') + '>' +
          '<span><strong>' + esc(s.name) + '</strong> · ' + esc(s.label) + ' <code>' + esc(s.target) + '</code></span></label>' +
          (port ? '' : '<input name="v' + i + '" value="' + esc(values[s.name] ?? s.default) + '" aria-label="' + esc(s.name) + '">') + '</div>';
      }).join('') + '</div>' : '';
      byId('dialogBody').querySelector('#wbComfyAnalysis').innerHTML = list;
    };
    showDialog('wbComfyDialog', '<p class="hint">' + h('wbComfyServer', { url: status?.url || wb.comfyUrl || '' }) + ' · ' + (status?.ok ? statusHtml('completed') : '<span class="status failed">' + esc(status?.error || t('offline')) + '</span>') +
      ' <button type="button" class="link-button" data-action="go-page" data-id="apis">' + h('wbComfy') + '</button></p>' +
      '<label class="field"><span>' + h('wbComfyPaste') + '</span><textarea name="workflow" id="wbComfyJson" rows="8" spellcheck="false">' + esc(node.params?.workflow || '') + '</textarea></label>' +
      '<div class="button-row"><button type="button" class="button micro" id="wbComfyFile">' + icon('file') + h('wbComfyFile') + '</button><button type="button" class="button micro" id="wbComfyAnalyzeBtn">' + h('wbComfyAnalyze') + '</button></div><div id="wbComfyAnalysis"></div>',
    async (data) => {
      const workflow = data.get('workflow').trim();
      if (!analysis && workflow) analysis = await api('/workbench/comfy/analyze', { method: 'POST', body: { workflow } });
      const bindings = [];
      const values = {};
      (analysis?.suggestions || []).forEach((s, i) => {
        if (data.get('b' + i) !== 'on') return;
        bindings.push({ name: s.name, type: s.type, target: s.target });
        if (!['text', 'image'].includes(s.type)) {
          const raw = data.get('v' + i);
          const n = Number(raw);
          values[s.name] = raw !== null && raw !== '' && Number.isFinite(n) ? n : raw;
        }
      });
      node.params = { ...node.params, workflow, bindings, values };
      if (connectFrom) {
        const input = bindings.find((b) => b.type === 'text');
        if (input) C().edges.push({ id: uid(), from: connectFrom, fromPort: 'text', to: node.id, toPort: input.name });
      }
      changed();
    }, { confirm: 'save' });
    byId('dialog').classList.add('wide');
    const analyze = async () => {
      try {
        analysis = await api('/workbench/comfy/analyze', { method: 'POST', body: { workflow: byId('wbComfyJson').value } });
        render();
      } catch (error) { byId('wbComfyAnalysis').innerHTML = '<p class="row-error">' + esc(error.message) + '</p>'; }
    };
    byId('wbComfyAnalyzeBtn').addEventListener('click', analyze);
    byId('wbComfyFile').addEventListener('click', () => pickFiles('.json,application/json', async ([file]) => {
      if (!file) return;
      byId('wbComfyJson').value = await file.text();
      await analyze();
    }));
    if (node.params?.workflow) void analyze();
  }

  // ---------- 动作与事件 ----------
  Object.assign(actions, {
    'wb-new-canvas': async () => {
      const canvas = await api('/workbench/canvases', { method: 'POST', body: { title: t('wbCanvas') + ' ' + (records(wb.data?.canvases).length + 1) } });
      await openCanvas(canvas.id);
    },
    'wb-open-canvas': (id) => openCanvas(id),
    'wb-delete-canvas': (id) => {
      const c = records(wb.data?.canvases).find((x) => x.id === id);
      showDialog('wbDeleteCanvas', '<p>' + h('wbDeleteCanvasConfirm', { title: c?.title || '' }) + '</p>', async () => {
        await api('/workbench/canvases/' + asId(id), { method: 'DELETE' });
        await loadData();
        renderPage();
      }, { confirm: 'wbDeleteCanvas' });
    },
    'wb-canvas-back': async () => { await flush(); clearTimeout(pollTimer); wb.canvasId = ''; wb.canvas = null; await loadData(); renderTitle(); renderPage(); },
    'wb-canvas-zoom': (kind) => {
      if (kind === 'fit') return fitCanvas();
      if (kind === 'reset') return zoomAt(1 / C().viewport.zoom);
      zoomAt(kind === 'in' ? 1.2 : 1 / 1.2);
    },
    'wb-canvas-delete': () => deleteSelection(),
    'wb-canvas-drawer': () => { wb.drawer = !wb.drawer; persist(); document.querySelector('.wb-canvas')?.classList.toggle('drawer-open', wb.drawer); },
    'wb-node-color': (ref) => {
      const [id, color] = ref.split(':');
      const node = C().nodes.find((n) => n.id === id);
      if (node) { node.color = node.color === color ? '' : color; changed(); }
    },
    'wb-node-prompt': (ref) => {
      const [kind, id] = ref.split(':');
      const node = C().nodes.find((n) => n.id === id);
      if (!node?.text) return;
      void flush();
      beginDraft({ project: C().projectId });
      selectMode(kind);
      setDraft(node.text);
    },
    'wb-g-palette': () => openPalette(),
    'wb-g-add': (type) => addFromPalette(type),
    'wb-g-template': (id) => insertTemplate(id),
    'wb-g-run': () => run({}),
    'wb-g-run-selected': () => {
      const ids = [...wb.selected].filter((id) => isExec(C().nodes.find((n) => n.id === id) || {}));
      if (!ids.length) return showToast(t('wbRunSelected') + ' · ' + t('noMatches'), true);
      return run({ nodeIds: ids });
    },
    'wb-g-run-node': (id) => run({ nodeIds: [id], forceIds: [id] }),
    'wb-g-stop': async () => { Object.assign(C(), await api('/workbench/canvases/' + asId(C().id) + '/stop', { method: 'POST', body: {} })); updateResults(); },
    'wb-g-pick-asset': (id) => assetPicker(['image', 'video', 'audio'], (assetId) => {
      const node = C().nodes.find((n) => n.id === id);
      if (node) { node.params = { ...node.params, assetId }; changed(); }
    }),
    'wb-g-comfy': (id, connectFrom) => comfyDialog(id, connectFrom),
    'wb-g-copy': async (ref) => {
      const [id, port] = ref.split('|');
      const value = C().outputs?.[id]?.output?.[port.replace(/\d+$/, '')];
      const text = Array.isArray(value) ? value.map((v) => v.text).join('\n') : value?.text;
      if (text) { await navigator.clipboard.writeText(text); showToast(t('copied')); }
    }
  });
  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el.id === 'wbCanvasTitle' && C()) {
      C().title = el.value;
      changed(false, 900);
      byId('currentTitle').textContent = el.value || t('wbCanvas');
    } else if (el.id === 'wbDrawerQuery') {
      byId('wbDrawerList').innerHTML = drawerItems(el.value);
    } else if (el.id === 'wbPaletteQuery') {
      wb.paletteIndex = 0;
      renderPalette();
    } else if (el.dataset.gparam && C() && el.tagName !== 'SELECT' && el.type !== 'checkbox') {
      const node = C().nodes.find((n) => n.id === el.dataset.nodeId);
      if (!node) return;
      node.params = { ...node.params, [el.dataset.gparam]: el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value };
      changed(false, 900);
    }
  });
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (!el.dataset.gparam || !C() || (el.tagName !== 'SELECT' && el.type !== 'checkbox')) return;
    const node = C().nodes.find((n) => n.id === el.dataset.nodeId);
    if (!node) return;
    node.params = { ...node.params, [el.dataset.gparam]: el.type === 'checkbox' ? el.checked : el.value };
    if (el.dataset.gparam === 'apiId') {
      const ports = portsOf(node);
      C().edges = C().edges.filter((e) => !(e.to === node.id && e.toPort && !ports.inputs.some((p) => p.name === e.toPort)) && !(e.from === node.id && e.fromPort && !ports.outputs.some((p) => p.name === e.fromPort)));
      // 左侧有空闲的文本节点时，自动接到第一个文本输入上。
      const input = ports.inputs.find((p) => p.type === 'text' && !C().edges.some((e) => e.to === node.id && e.toPort === p.name));
      const source = input && C().nodes.filter((n) => n.type === 'text' && n.x < node.x && Math.abs(n.y - node.y) < 200 && !C().edges.some((e) => e.from === n.id))
        .sort((a, b) => (node.x - a.x) - (node.x - b.x))[0];
      if (source) connect(source.id, 'text', node.id, input.name);
    }
    changed(['model', 'apiId'].includes(el.dataset.gparam));
  });
  document.addEventListener('keydown', (event) => {
    if (page !== 'canvas' || !C()) return;
    if (event.target.id === 'wbPaletteQuery') {
      const items = paletteItems(event.target.value);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        wb.paletteIndex = Math.max(0, Math.min(items.length - 1, (wb.paletteIndex || 0) + (event.key === 'ArrowDown' ? 1 : -1)));
        renderPalette();
      } else if (event.key === 'Enter' && items.length && !event.isComposing) { event.preventDefault(); addFromPalette(items[wb.paletteIndex || 0]); }
      else if (event.key === 'Escape') { event.preventDefault(); closePalette(); }
      return;
    }
    if (byId('dialog').open) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void run(event.shiftKey && wb.selected.size ? { nodeIds: [...wb.selected] } : {}).catch((e) => showToast(e.message, true)); return; }
    if (isTyping()) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelection(); }
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicateSelection(); }
    else if ((event.ctrlKey || event.metaKey) && event.key === '0') { event.preventDefault(); zoomAt(1 / C().viewport.zoom); }
    else if (event.key === 'Escape') { wb.selected.clear(); wb.selectedEdge = ''; closePalette(); markSelection(); drawEdges(); }
  });

  // ---------- 注册页面 ----------
  WB.views.canvas = renderEditor;
  WB.titles.canvas = () => wb.canvasId ? { section: t('wbCanvas'), back: 'wb-canvas-back', title: C()?.title || t('wbLoading') } : { title: t('wbCanvas') };
  WB.mounts.canvas = (content) => { if (wb.canvasId && C() && defs) mount(content); };
  WB.enters.canvas = async () => {
    await loadDefs(true);
    const before = JSON.stringify(wb.data?.canvases);
    await loadData();
    if (page === 'canvas' && (!wb.canvasId || !C()) && JSON.stringify(wb.data?.canvases) !== before) renderPage();
    if (page === 'canvas' && C() && wb.canvasId) { drawWorld(); }
  };
  WB.leaves.canvas = () => { void flush(); clearTimeout(pollTimer); closePalette(); };
  Object.assign(WB.api, { openCanvas, flushCanvas: flush, loadNodeDefs: loadDefs });
})();
