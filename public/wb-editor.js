'use strict';
// 剪辑台：素材箱、时间线、预览、字幕与配乐导出（本机 FFmpeg）。
(() => {
  Object.assign(IKUN_I18N, {
    edTransition: ['转场到下一段', 'Transition to next'], edTransitionDuration: ['转场时长（秒）', 'Transition (s)'],
    tr_none: ['无', 'None'], tr_fade: ['淡入淡出', 'Fade'], tr_dissolve: ['溶解', 'Dissolve'], tr_wipeleft: ['向左擦除', 'Wipe left'], tr_wiperight: ['向右擦除', 'Wipe right'],
    tr_slideleft: ['向左推入', 'Slide left'], tr_slideright: ['向右推入', 'Slide right'], tr_circleopen: ['圆形展开', 'Circle open'], tr_fadeblack: ['黑场过渡', 'Fade through black'],
    edTextLane: ['文字', 'Text'], edAudioLane: ['音频', 'Audio'], edTextItem: ['文字', 'Text'], edAudioItem: ['音频', 'Audio'], edText: ['内容', 'Text'], edAt: ['开始于（秒）', 'Starts at (s)'], edVolume: ['音量', 'Volume'],
    edAddText: ['加文字', 'Add text'], edTextDefault: ['标题文字', 'Title'], edAddVoice: ['配音', 'Voice-over'], edVoiceText: ['要配音的文字', 'Text to speak'],
    edVoicePlaceholder: ['输入旁白，生成后放到音频轨，从当前片段开始', 'Type narration; it lands on the audio track at the current clip'],
    edVoiceHint: ['用「设置 → 配音与字幕」里的模型和音色。', 'Uses the model and voice in Settings → Voice & captions.'],
    edToAudioLane: ['放到音频轨', 'Add to audio track'], edUndo: ['撤销', 'Undo'], edRedo: ['重做', 'Redo'],
    edAsr: ['识别字幕', 'Auto captions'], edCuesCount: ['已识别 {count} 条字幕', '{count} captions recognised'], edCuesClear: ['清除', 'Clear'],
    wbVoiceReady: ['配音', 'Voice'], wbVoicePlay: ['试听配音', 'Play voice-over']
  });
  // ---------- 剪辑台 ----------
  const E = () => wb.editor;
  function sizeOptions() {
    const sizes = records(wb.data?.sizes).length ? wb.data.sizes : ['9:16', '16:9', '1:1', '3:4', '4:3', '9:16-720', '16:9-720'];
    return [...sizes, 'source'].map((value) => ({ value, label: t('size_' + value) }));
  }
  function knownDuration(assetId) { return wb.durations.get(assetId); }
  function clipLength(clip) {
    const asset = findAsset(clip.assetId);
    if (!asset) return 0;
    if (mediaType(asset) === 'image') return Number(clip.duration) || 3;
    const full = knownDuration(clip.assetId);
    const end = clip.end ?? full;
    return end ? Math.max(0, end - (clip.start || 0)) : 0;
  }
  function measure(assetId) {
    if (wb.durations.has(assetId) || wb.measuring?.has(assetId)) return;
    const asset = findAsset(assetId);
    if (!asset || !['video', 'audio'].includes(mediaType(asset))) return;
    wb.measuring ||= new Set();
    wb.measuring.add(assetId);
    const el = document.createElement(mediaType(asset) === 'audio' ? 'audio' : 'video');
    el.preload = 'metadata';
    el.muted = true;
    const done = (value) => {
      wb.measuring.delete(assetId);
      if (value > 0) { wb.durations.set(assetId, value); if (page === 'editor') updateTimeline(); }
      el.removeAttribute('src');
    };
    el.addEventListener('loadedmetadata', () => done(Number.isFinite(el.duration) ? el.duration : 0), { once: true });
    el.addEventListener('error', () => {
      api('/workbench/assets/' + asId(assetId) + '/probe').then((info) => done(info.duration)).catch(() => done(0));
    }, { once: true });
    el.src = assetUrl(asset.url);
  }
  const TRANSITIONS = ['fade', 'dissolve', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'circleopen', 'fadeblack'];
  function overlapAfter(i) {
    const clip = E().clips[i];
    const next = E().clips[i + 1];
    if (!clip?.transition || !next) return 0;
    return Math.min(Number(clip.transitionDuration) || 0.5, clipLength(clip) / 2, clipLength(next) / 2);
  }
  function clipStart(index) {
    let at = 0;
    for (let i = 0; i < index; i++) at += clipLength(E().clips[i]) - overlapAfter(i);
    return Math.max(0, at);
  }
  function editorTotal() {
    const n = E().clips.length;
    const video = n ? clipStart(n - 1) + clipLength(E().clips[n - 1]) : 0;
    return video;
  }
  // ---------- 撤销 / 重做：剪辑改动前记一份快照 ----------
  const snapshot = () => JSON.stringify({ clips: E().clips, audio: E().audio, texts: E().texts });
  function checkpoint() {
    const h = wb.history;
    const now = snapshot();
    if (h.undo.at(-1) === now) return;
    h.undo.push(now);
    if (h.undo.length > 60) h.undo.shift();
    h.redo = [];
    syncHistoryButtons();
  }
  function restore(from, to) {
    const h = wb.history;
    if (!h[from].length) return;
    h[to].push(snapshot());
    const state = JSON.parse(h[from].pop());
    E().clips = state.clips;
    E().audio = state.audio || [];
    E().texts = state.texts || [];
    E().selected = Math.min(E().selected, E().clips.length - 1);
    E().item = null;
    updateTimeline();
    syncHistoryButtons();
  }
  function syncHistoryButtons() {
    const undo = document.querySelector('[data-action="wb-undo"]');
    const redo = document.querySelector('[data-action="wb-redo"]');
    if (undo) undo.disabled = !wb.history.undo.length;
    if (redo) redo.disabled = !wb.history.redo.length;
  }
  const playhead = () => E().selected >= 0 ? clipStart(E().selected) : 0;
  function binHtml() {
    const q = wb.binQuery.trim().toLocaleLowerCase(locale);
    const list = summary.assets.filter((a) => ['image', 'video', 'audio'].includes(mediaType(a)) && (!wb.binType || mediaType(a) === wb.binType) && (!q || String(a.name || '').toLocaleLowerCase(locale).includes(q)));
    return list.map((a) => {
      const type = mediaType(a);
      const d = knownDuration(a.id);
      if (type !== 'image') measure(a.id);
      return '<div class="wb-bin-item" draggable="' + (type !== 'audio') + '" data-drag-asset="' + esc(a.id) + '">' + assetThumb(a) + '<div class="wb-bin-meta"><span title="' + esc(a.name || '') + '">' + esc(a.name || '') + '</span><span class="hint">' + h(typeKey(type)) + (d ? ' · ' + formatTime(d) : '') + '</span></div>' +
        (type === 'audio' ? '<button type="button" class="icon-button inline" data-action="wb-editor-bgm" data-id="' + esc(a.id) + '" title="' + h('wbBgm') + '" aria-label="' + h('wbBgm') + '">' + icon('music') + '</button>' +
          '<button type="button" class="icon-button inline" data-action="ed-audio-add" data-id="' + esc(a.id) + '" title="' + h('edToAudioLane') + '" aria-label="' + h('edToAudioLane') + '">' + icon('plus') + '</button>'
          : '<button type="button" class="icon-button inline" data-action="wb-editor-add" data-id="' + esc(a.id) + '" title="' + h('wbAddToTimeline') + '" aria-label="' + h('wbAddToTimeline') + '">' + icon('plus') + '</button>') + '</div>';
    }).join('') || '<p class="hint">' + h('assetEmpty') + '</p>';
  }
  function timelineHtml() {
    const clips = E().clips;
    if (!clips.length && !E().audio.length && !E().texts.length) return '<div class="wb-timeline-empty">' + h('wbTimelineEmpty') + '</div>';
    const z = E().zoom;
    const item = E().item;
    const video = clips.map((clip, i) => {
      const asset = findAsset(clip.assetId);
      const length = clipLength(clip);
      const width = Math.max(36, Math.round((length || 3) * z) - Math.round(overlapAfter(i) * z));
      return '<div class="wb-clip' + (i === E().selected && !item ? ' selected' : '') + (asset ? '' : ' missing') + '" draggable="true" data-clip="' + i + '" style="width:' + width + 'px" tabindex="0">' +
        (asset ? assetThumb(asset, 'wb-clip-thumb') : '') + '<span class="wb-clip-name">' + esc(asset?.name || t('wbMissingAsset')) + '</span><span class="wb-clip-time">' + (length ? formatTime(length) : '…') + '</span>' +
        (clip.caption || clip.cues?.length ? '<span class="wb-clip-cc">CC' + (clip.cues?.length ? ' ' + clip.cues.length : '') + '</span>' : '') +
        (clip.voiceAssetId ? '<span class="wb-clip-vo" title="' + h('wbVoiceReady') + '">' + icon('music') + '</span>' : '') +
        (clip.transition && i < clips.length - 1 ? '<span class="wb-clip-tr" title="' + h('edTransition') + '：' + h('tr_' + clip.transition) + '">⇄</span>' : '') + '</div>';
    }).join('');
    const lane = (kind, list, label) => '<div class="wb-lane wb-lane-' + kind + '" data-lane="' + kind + '"><span class="wb-lane-label">' + h(label) + '</span>' + list.map((x, i) => {
      const asset = kind === 'audio' ? findAsset(x.assetId) : null;
      const length = kind === 'audio' ? Math.max(0.5, (x.end ?? knownDuration(x.assetId) ?? 3) - (x.start || 0)) : x.duration;
      const name = kind === 'audio' ? (asset?.name || t('wbMissingAsset')) : x.text;
      return '<button type="button" class="wb-lane-item' + (item?.lane === kind && item.index === i ? ' selected' : '') + '" data-lane-item="' + kind + ':' + i + '" style="left:' + Math.round(x.at * z + 64) + 'px;width:' + Math.max(28, Math.round(length * z)) + 'px" title="' + esc(name) + '">' + esc(name) + '</button>';
    }).join('') + '</div>';
    return '<div class="wb-lane-video">' + video + '</div>' + lane('text', E().texts, 'edTextLane') + lane('audio', E().audio, 'edAudioLane');
  }
  function itemInspector() {
    const { lane, index } = E().item;
    const x = (lane === 'audio' ? E().audio : E().texts)[index];
    if (!x) { E().item = null; return inspectorHtml(); }
    const num = (key, value, attrs) => '<input type="number" data-item-field="' + key + '" value="' + (value ?? '') + '" ' + attrs + '>';
    if (lane === 'text') {
      return '<h4>' + h('edTextItem') + '</h4>' + field('edText', '<textarea rows="2" maxlength="200" data-item-field="text">' + esc(x.text) + '</textarea>') +
        '<div class="wb-two">' + field('edAt', num('at', x.at, 'min="0" step="0.1"')) + field('wbClipDuration', num('duration', x.duration, 'min="0.2" step="0.1"')) + '</div>' +
        '<div class="wb-two">' + field('wbCaptionPos', selectHtml('data-item-field="position"', ['top', 'middle', 'bottom'].map((v) => ({ value: v, label: t('pos_' + v) })), x.position)) +
        field('wbCaptionSize', selectHtml('data-item-field="size"', ['small', 'medium', 'large'].map((v) => ({ value: v, label: t('cap_' + v) })), x.size)) + '</div>' +
        '<div class="button-row">' + action('wbRemoveClip', 'ed-item-remove', '', { variant: 'micro danger' }) + '</div>';
    }
    const asset = findAsset(x.assetId);
    return '<h4>' + h('edAudioItem') + ' · ' + esc(asset?.name || '') + '</h4>' +
      '<div class="wb-two">' + field('edAt', num('at', x.at, 'min="0" step="0.1"')) + field('edVolume', '<input type="range" min="0" max="1.5" step="0.05" data-item-field="volume" value="' + (x.volume ?? 1) + '">') + '</div>' +
      '<div class="wb-two">' + field('wbClipIn', num('start', x.start ?? 0, 'min="0" step="0.1"')) + field('wbClipOut', num('end', x.end ?? '', 'min="0" step="0.1" placeholder="' + (knownDuration(x.assetId)?.toFixed(1) || '') + '"')) + '</div>' +
      '<div class="button-row">' + (asset ? '<button type="button" class="button micro" data-action="wb-voice-play" data-id="' + esc(x.assetId) + '">' + icon('play') + h('wbVoicePlay') + '</button>' : '') + action('wbRemoveClip', 'ed-item-remove', '', { variant: 'micro danger' }) + '</div>';
  }
  function inspectorHtml() {
    if (E().item) return itemInspector();
    const clip = E().clips[E().selected];
    if (!clip) return '<p class="hint">' + h('wbSelectClip') + '</p>';
    const asset = findAsset(clip.assetId);
    const type = mediaType(asset);
    const full = knownDuration(clip.assetId);
    const timing = type === 'image' ? field('wbClipDuration', '<input type="number" min="0.5" max="600" step="0.5" data-clip-field="duration" value="' + (clip.duration ?? 3) + '">')
      : '<div class="wb-two">' + field('wbClipIn', '<input type="number" min="0" step="0.1" data-clip-field="start" value="' + (clip.start ?? 0) + '">') +
        field('wbClipOut', '<input type="number" min="0" step="0.1" data-clip-field="end" value="' + (clip.end ?? '') + '" placeholder="' + (full ? full.toFixed(1) : '') + '">') + '</div>';
    const last = E().selected >= E().clips.length - 1;
    const transition = last ? '' : '<div class="wb-two">' + field('edTransition', selectHtml('data-clip-field="transition"', [{ value: '', label: t('tr_none') }, ...TRANSITIONS.map((v) => ({ value: v, label: t('tr_' + v) }))], clip.transition || '')) +
      (clip.transition ? field('edTransitionDuration', '<input type="number" min="0.1" max="3" step="0.1" data-clip-field="transitionDuration" value="' + (clip.transitionDuration ?? 0.5) + '">') : '') + '</div>';
    const cues = clip.cues?.length ? '<p class="hint">' + h('edCuesCount', { count: clip.cues.length }) + ' <button type="button" class="link-button" data-action="ed-cues-clear">' + h('edCuesClear') + '</button></p>' : '';
    return '<h4>' + h('wbClip') + ' ' + (E().selected + 1) + ' · ' + esc(asset?.name || '') + '</h4>' + timing + transition +
      field('wbCaption', '<textarea rows="3" maxlength="400" data-clip-field="caption" placeholder="' + h('wbCaptionHint') + '">' + esc(clip.caption || '') + '</textarea>') + cues +
      '<div class="button-row">' + (type === 'video' ? busyButton('edAsr', 'ed-asr', '', { variant: 'micro', iconName: 'chat' }) : '') + action('wbDuplicate', 'wb-clip-duplicate') + action('wbRemoveClip', 'wb-clip-remove', '', { variant: 'micro danger' }) + '</div>';
  }
  function exportHtml() {
    const s = E().settings;
    const audio = summary.assets.filter((a) => mediaType(a) === 'audio');
    const ff = wb.data?.ffmpeg;
    const disabled = !E().clips.length || ff?.available === false;
    return '<h4>' + h('wbExport') + '</h4><div class="wb-two">' +
      field('wbSize', selectHtml('data-export="size"', sizeOptions(), s.size)) +
      field('wbFit', selectHtml('data-export="fit"', ['crop', 'pad', 'blur'].map((v) => ({ value: v, label: t('fit_' + v) })), s.fit)) +
      field('wbFps', selectHtml('data-export="fps"', [24, 25, 30, 50, 60].map((v) => ({ value: v, label: v + ' fps' })), s.fps)) +
      field('wbQuality', selectHtml('data-export="quality"', ['high', 'standard', 'small'].map((v) => ({ value: v, label: t('quality_' + v) })), s.quality)) + '</div>' +
      '<label class="checkbox"><input type="checkbox" data-export="captions.enabled"' + (s.captions.enabled ? ' checked' : '') + '>' + h('wbBurnCaptions') + '</label>' +
      (s.captions.enabled ? '<div class="wb-two">' + field('wbCaptionSize', selectHtml('data-export="captions.size"', ['small', 'medium', 'large'].map((v) => ({ value: v, label: t('cap_' + v) })), s.captions.size)) +
        field('wbCaptionPos', selectHtml('data-export="captions.position"', ['bottom', 'middle', 'top'].map((v) => ({ value: v, label: t('pos_' + v) })), s.captions.position)) + '</div>' : '') +
      field('wbBgm', selectHtml('data-export="bgm.assetId"', [{ value: '', label: t('wbNoBgm') }, ...audio.map((a) => ({ value: a.id, label: a.name }))], s.bgm.assetId)) +
      (s.bgm.assetId ? field('wbBgmVolume', '<input type="range" min="0" max="1.5" step="0.05" data-export="bgm.volume" value="' + s.bgm.volume + '">') : '') +
      field('wbOriginalVolume', '<input type="range" min="0" max="1.5" step="0.05" data-export="originalVolume" value="' + s.originalVolume + '">') +
      '<div class="wb-two">' + field('wbFileName', '<input maxlength="80" data-export="name" value="' + esc(s.name) + '" placeholder="' + h('wbEditor') + '">') +
      field('project', selectHtml('data-export="projectId"', projectOptions(), s.projectId)) + '</div>' +
      busyButton('wbExportNow', 'wb-editor-export', '', { variant: 'primary', iconName: 'download', disabled }) +
      '<div class="button-row wb-handoff">' + action('wbToJianying', 'wb-handoff', 'jianying_export|editor', { iconName: 'scissors', disabled: !E().clips.length }) +
      action('wbToDavinci', 'wb-handoff', 'davinci_export|editor', { iconName: 'film', disabled: !E().clips.length }) + '</div>';
  }
  /** 当前时间线，交给剪映 / 达芬奇插件。 */
  function editorTimeline() {
    const s = E().settings;
    const clips = E().clips.filter((c) => findAsset(c.assetId) && mediaType(findAsset(c.assetId)) !== 'audio')
      .map((c) => ({ asset_id: c.assetId, start: c.start || 0, end: c.end ?? undefined, duration: c.duration ?? undefined, caption: c.caption || undefined }));
    if (!clips.length) { showToast(t('wbTimelineEmpty'), true); return null; }
    const size = String(s.size || '').split('-')[0];
    return { clips, name: s.name || t('wbEditor'), size: ['9:16', '16:9', '1:1', '3:4', '4:3'].includes(size) ? size : undefined, bgm_asset_id: s.bgm.assetId || undefined };
  }
  function rendersHtml(limit = 8) {
    const list = records(wb.data?.renders).slice(0, limit);
    if (!list.length) return '<p class="hint">' + h('wbNoRenders') + '</p>';
    return list.map((r) => {
      const active = ['queued', 'running'].includes(r.status);
      const out = r.outputAssetId && findAsset(r.outputAssetId);
      return '<div class="wb-render"><div class="wb-render-head"><strong>' + esc(r.name) + '</strong>' + statusHtml(r.status) + '</div>' +
        (active ? '<progress max="100" value="' + Number(r.progress || 0) + '"></progress>' : '') + (r.error ? '<p class="row-error">' + esc(r.error) + '</p>' : '') +
        '<div class="button-row">' + (active ? action('wbRenderCancel', 'wb-render-cancel', r.id) : '') + (out ? action('wbResult', 'preview-asset', out.id) + action('wbAddToTimeline', 'wb-editor-add', out.id) : '') +
        (!active ? '<button type="button" class="icon-button inline" data-action="wb-render-remove" data-id="' + esc(r.id) + '" aria-label="' + h('wbRemoveRecord') + '" title="' + h('wbRemoveRecord') + '">' + icon('trash') + '</button>' : '') + '</div></div>';
    }).join('');
  }
  function ffmpegBadge() {
    const ff = wb.data?.ffmpeg;
    if (!ff) return '';
    return '<button type="button" class="wb-badge ' + (ff.available ? 'ok' : 'warn') + '" data-action="wb-ffmpeg" title="' + h('wbFfmpegSettings') + '">' + icon(ff.available ? 'check' : 'alert') +
      esc(ff.available ? t('wbFfmpegOk', { version: String(ff.version || '').split('-')[0] }) : t('wbFfmpegMissing')) + '</button>';
  }
  function renderEditor() {
    const total = editorTotal();
    return '<div class="wb-editor"><div class="page-heading wb-editor-head"><div><h2>' + h('wbEditor') + '</h2><p>' + h('wbEditorGuide') + '</p></div><div class="button-row">' + ffmpegBadge() +
      action('wbImport', 'wb-editor-import', '', { variant: '', iconName: 'plus' }) + action('wbFromPlan', 'wb-editor-from-plan', '', { variant: '', iconName: 'board' }) + action('wbClear', 'wb-editor-clear', '', { variant: '' }) + '</div></div>' +
      '<div class="wb-editor-grid"><aside class="wb-bin"><div class="wb-bin-filter"><input id="wbBinQuery" type="search" value="' + esc(wb.binQuery) + '" placeholder="' + h('wbBinSearch') + '" aria-label="' + h('wbBinSearch') + '">' +
      selectHtml('id="wbBinType" aria-label="' + h('allTypes') + '"', [{ value: '', label: t('wbAllMedia') }, { value: 'video', label: t('wbTypeVideo') }, { value: 'image', label: t('wbTypeImage') }, { value: 'audio', label: t('wbTypeAudio') }], wb.binType) + '</div>' +
      '<div class="wb-bin-list" id="wbBinList">' + binHtml() + '</div></aside>' +
      '<section class="wb-stage"><div class="wb-player"><video id="wbPlayer" controls playsinline preload="metadata"></video><img id="wbPlayerImage" alt="" hidden><p class="wb-player-empty" id="wbPlayerEmpty">' + h('wbTimelineEmpty') + '</p></div>' +
      '<div class="wb-transport">' + action(wb.playing ? 'wbStop' : 'wbPlayAll', 'wb-editor-play', '', { variant: '', iconName: wb.playing ? 'stop' : 'play' }) + '<span class="wb-timecode" id="wbTimecode">0:00.0</span><span class="control-divider"></span>' +
      action('wbSetIn', 'wb-editor-in') + action('wbSetOut', 'wb-editor-out') + action('wbSplit', 'wb-editor-split', '', { iconName: 'scissors' }) + action('wbGrabFrame', 'wb-editor-frame', '', { iconName: 'image' }) +
      '<span class="control-divider"></span>' + action('edAddText', 'ed-add-text', '', { iconName: 'note' }) + action('edAddVoice', 'ed-add-voice', '', { iconName: 'music' }) +
      '<button type="button" class="icon-button" data-action="wb-undo" title="' + h('edUndo') + ' (Ctrl+Z)" aria-label="' + h('edUndo') + '"' + (wb.history.undo.length ? '' : ' disabled') + '>↶</button>' +
      '<button type="button" class="icon-button" data-action="wb-redo" title="' + h('edRedo') + ' (Ctrl+Shift+Z)" aria-label="' + h('edRedo') + '"' + (wb.history.redo.length ? '' : ' disabled') + '>↷</button>' +
      '<span class="wb-total" id="wbTotal">' + h('wbTotal', { value: formatTime(total) }) + '</span><input type="range" min="8" max="96" step="4" id="wbZoom" value="' + E().zoom + '" aria-label="' + h('wbZoomIn') + '"></div>' +
      '<div class="wb-timeline" id="wbTimeline">' + timelineHtml() + '</div></section>' +
      '<aside class="wb-inspector"><div id="wbInspector">' + inspectorHtml() + '</div><hr><div id="wbExport">' + exportHtml() + '</div><hr><h4>' + h('wbRenders') + '</h4><div id="wbRenders">' + rendersHtml() + '</div></aside></div></div>';
  }
  function updateTimeline() {
    const el = byId('wbTimeline');
    if (!el) return;
    el.innerHTML = timelineHtml();
    const total = byId('wbTotal');
    if (total) total.textContent = t('wbTotal', { value: formatTime(editorTotal()) });
    const inspector = byId('wbInspector');
    if (inspector && !inspector.contains(document.activeElement)) inspector.innerHTML = inspectorHtml();
    const exportBox = byId('wbExport');
    if (exportBox && !exportBox.contains(document.activeElement)) exportBox.innerHTML = exportHtml();
    persist();
  }
  function selectClip(index, { seek = true } = {}) {
    E().selected = index;
    updateTimeline();
    const inspector = byId('wbInspector');
    if (inspector) inspector.innerHTML = inspectorHtml();
    if (seek) loadClipInPlayer(index);
  }
  function loadClipInPlayer(index, autoplay = false) {
    const clip = E().clips[index];
    const player = byId('wbPlayer');
    const image = byId('wbPlayerImage');
    const empty = byId('wbPlayerEmpty');
    if (!player) return;
    const asset = clip && findAsset(clip.assetId);
    empty.hidden = Boolean(asset);
    if (!asset) { player.hidden = true; image.hidden = true; return; }
    const url = assetUrl(asset.url);
    if (mediaType(asset) === 'image') {
      player.pause();
      player.hidden = true;
      image.hidden = false;
      image.src = url;
      return;
    }
    image.hidden = true;
    player.hidden = false;
    const seek = () => { player.currentTime = clip.start || 0; if (autoplay) void player.play().catch(() => {}); };
    if (player.getAttribute('src') !== url) {
      player.src = url;
      player.addEventListener('loadedmetadata', seek, { once: true });
    } else seek();
  }
  function stopSequence() {
    wb.playing = false;
    clearTimeout(wb.playTimer);
    byId('wbPlayer')?.pause();
    const btn = document.querySelector('[data-action="wb-editor-play"]');
    if (btn) btn.outerHTML = action('wbPlayAll', 'wb-editor-play', '', { variant: '', iconName: 'play' });
  }
  function playSequence(from = 0) {
    const clips = E().clips;
    if (from >= clips.length) { stopSequence(); return; }
    wb.playing = true;
    wb.playIndex = from;
    selectClip(from, { seek: false });
    const btn = document.querySelector('[data-action="wb-editor-play"]');
    if (btn) btn.outerHTML = action('wbStop', 'wb-editor-play', '', { variant: '', iconName: 'stop' });
    const asset = findAsset(clips[from].assetId);
    if (!asset) { playSequence(from + 1); return; }
    loadClipInPlayer(from, true);
    if (mediaType(asset) === 'image') wb.playTimer = setTimeout(() => { if (wb.playing) playSequence(from + 1); }, (clips[from].duration || 3) * 1000);
  }
  function onPlayerTime() {
    const player = byId('wbPlayer');
    const clip = E().clips[E().selected];
    if (!player || !clip) return;
    const code = byId('wbTimecode');
    if (code) code.textContent = formatTime(player.currentTime);
    const end = clip.end ?? knownDuration(clip.assetId);
    if (end && player.currentTime >= end - 0.03) {
      if (wb.playing) playSequence(E().selected + 1);
      else if (!player.paused) player.pause();
    }
  }
  function addClip(assetId, at) {
    const asset = findAsset(assetId);
    if (!asset) return;
    const type = mediaType(asset);
    if (type === 'audio') { E().settings.bgm.assetId = assetId; updateTimeline(); showToast(t('wbBgm') + '：' + asset.name); return; }
    if (!['video', 'image'].includes(type)) return;
    checkpoint();
    const clip = { key: uid(), assetId, start: 0, end: null, duration: type === 'image' ? 3 : null, caption: '' };
    const index = at ?? E().clips.length;
    E().clips.splice(index, 0, clip);
    measure(assetId);
    selectClip(index);
  }
  function mountEditor(content) {
    content.classList.add('bleed');
    const player = byId('wbPlayer');
    player?.addEventListener('timeupdate', onPlayerTime);
    player?.addEventListener('ended', () => { if (wb.playing) playSequence(E().selected + 1); });
    if (E().selected < 0 && E().clips.length) { E().selected = 0; byId('wbInspector').innerHTML = inspectorHtml(); byId('wbTimeline').innerHTML = timelineHtml(); }
    if (E().selected >= 0) loadClipInPlayer(E().selected);
    else byId('wbPlayer').hidden = true;
    for (const clip of E().clips) measure(clip.assetId);
    const timeline = byId('wbTimeline');
    content.querySelector('.wb-bin')?.addEventListener('dragstart', (event) => {
      const item = event.target.closest('[data-drag-asset]');
      if (!item) return;
      event.dataTransfer.setData('text/x-ikun-asset', item.dataset.dragAsset);
      event.dataTransfer.effectAllowed = 'copy';
    });
    timeline.addEventListener('dragstart', (event) => {
      const clip = event.target.closest('[data-clip]');
      if (!clip) return;
      event.dataTransfer.setData('text/x-ikun-clip', clip.dataset.clip);
      event.dataTransfer.effectAllowed = 'move';
    });
    const dropIndex = (event) => {
      const items = [...timeline.querySelectorAll('[data-clip]')];
      const after = items.find((el) => { const r = el.getBoundingClientRect(); return event.clientX < r.left + r.width / 2; });
      return after ? Number(after.dataset.clip) : items.length;
    };
    timeline.addEventListener('dragover', (event) => {
      const types = [...event.dataTransfer.types];
      if (types.includes('text/x-ikun-clip') || types.includes('text/x-ikun-asset') || types.includes('Files')) {
        event.preventDefault();
        timeline.classList.add('drop');
      }
    });
    timeline.addEventListener('dragleave', (event) => { if (!timeline.contains(event.relatedTarget)) timeline.classList.remove('drop'); });
    timeline.addEventListener('drop', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      timeline.classList.remove('drop');
      const index = dropIndex(event);
      const from = event.dataTransfer.getData('text/x-ikun-clip');
      const assetId = event.dataTransfer.getData('text/x-ikun-asset');
      if (from !== '') {
        checkpoint();
        const clips = E().clips;
        const [moved] = clips.splice(Number(from), 1);
        const target = index > Number(from) ? index - 1 : index;
        clips.splice(target, 0, moved);
        selectClip(target, { seek: false });
      } else if (assetId) addClip(assetId, index);
      else if (event.dataTransfer.files.length) {
        const done = await importMany(Array.from(event.dataTransfer.files), E().settings.projectId);
        done.forEach((asset, i) => addClip(asset.id, index + i));
        const bin = byId('wbBinList');
        if (bin) bin.innerHTML = binHtml();
      }
    });
    content.querySelector('.wb-bin')?.addEventListener('drop', async (event) => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      event.stopPropagation();
      await importMany(Array.from(event.dataTransfer.files), E().settings.projectId);
      const bin = byId('wbBinList');
      if (bin) bin.innerHTML = binHtml();
    });
  }
  async function editorExport() {
    const s = E().settings;
    const clips = E().clips.filter((c) => findAsset(c.assetId)).map((c) => ({ assetId: c.assetId, start: c.start || 0, end: c.end ?? undefined, duration: c.duration ?? undefined, caption: c.caption || '',
      cues: c.cues || undefined, voiceAssetId: c.voiceAssetId && findAsset(c.voiceAssetId) ? c.voiceAssetId : undefined, transition: c.transition || undefined, transitionDuration: c.transitionDuration ?? undefined }));
    const audio = E().audio.filter((x) => findAsset(x.assetId)).map((x) => ({ assetId: x.assetId, at: x.at, start: x.start || 0, end: x.end ?? undefined, volume: x.volume ?? 1 }));
    await withBusy('wb-editor-export:', async () => {
      await api('/workbench/renders', { method: 'POST', body: { ...s, name: s.name || t('wbEditor'), clips, audio, texts: E().texts, bgm: s.bgm.assetId ? s.bgm : undefined } });
      await loadData();
      showToast(t('wbExportQueued'));
    });
    const box = byId('wbRenders');
    if (box) box.innerHTML = rendersHtml();
  }
  function ffmpegDialog() {
    const ff = wb.data?.ffmpeg || {};
    const cmd = 'winget install Gyan.FFmpeg';
    showDialog('wbFfmpegSettings', '<p>' + (ff.available ? statusHtml('completed') + ' ' + esc(t('wbFfmpegOk', { version: ff.version })) + ' · ' + esc(ff.path) + (ff.encoder ? ' · ' + esc(ff.encoder) : '') : '<span class="status failed">' + h('wbFfmpegMissing') + '</span>') + '</p>' +
      '<p class="hint">' + h('wbFfmpegGuide') + '</p><div class="wb-command"><code>' + cmd + '</code>' + action('wbCopyCommand', 'wb-copy-command', cmd) + '</div>' +
      field('wbFfmpegPath', '<input name="path" maxlength="700" value="' + esc(ff.configured || (ff.path && ff.path !== 'ffmpeg' ? ff.path : '')) + '" placeholder="C:\\ffmpeg\\bin\\ffmpeg.exe">'), async (data) => {
      const info = await api('/workbench/settings', { method: 'PUT', body: { ffmpegPath: data.get('path').trim() } });
      wb.data.ffmpeg = info;
      showToast(info.available ? t('wbFfmpegOk', { version: info.version }) : t('wbFfmpegMissing'), !info.available);
      renderPage();
    }, { confirm: 'wbRedetect' });
  }

  // ---------- 任务中心中的导出 ----------
  function renderList() {
    if (!records(wb.data?.renders).length) return '';
    return '<h3 class="wb-subhead">' + h('wbRenders') + '</h3><div class="wb-render-list">' + rendersHtml(20) + '</div>';
  }
  function rerenderRenders() {
    const box = byId('wbRenders');
    if (box) box.innerHTML = rendersHtml();
    else if (page === 'tasks') renderPage();
  }

  Object.assign(actions, {
    'wb-asset-editor': (id) => { closeDialog(); addClip(id); selectPage('editor'); },
    'wb-editor-import': () => pickFiles('video/*,image/*,audio/*,.mov,.m4v,.mkv', async (files) => {
      const done = await importMany(files, E().settings.projectId);
      done.forEach((asset) => { if (mediaType(asset) !== 'audio') addClip(asset.id); });
      const bin = byId('wbBinList');
      if (bin) bin.innerHTML = binHtml();
    }),
    'wb-editor-add': (id) => { closeDialog(); if (page !== 'editor') selectPage('editor'); addClip(id); },
    'wb-editor-bgm': (id) => { E().settings.bgm.assetId = id; updateTimeline(); },
    'wb-editor-from-plan': async () => {
      if (!wb.data) await loadData();
      planPicker(async (planId) => {
        const p = await api('/workbench/plans/' + asId(planId));
        checkpoint();
        let count = 0;
        for (const shot of p.shots) {
          const assetId = shot.videoAssetId || shot.imageAssetId;
          if (!assetId || !findAsset(assetId)) continue;
          E().clips.push({ key: uid(), assetId, start: 0, end: null, duration: shot.videoAssetId ? null : shot.duration, caption: shot.dialogue || '', voiceAssetId: shot.voiceAssetId || undefined });
          measure(assetId);
          count++;
        }
        if (!E().settings.name) E().settings.name = p.title;
        E().settings.size = p.platformInfo?.size || E().settings.size;
        if (count) E().settings.captions.enabled = p.shots.some((s) => s.dialogue);
        renderPage();
        showToast(count ? t('wbClipsAdded', { count }) : t('wbPlanNoMedia'), !count);
      });
    },
    'wb-editor-clear': () => showDialog('wbClear', '<p>' + h('wbClearConfirm') + '</p>', () => { checkpoint(); stopSequence(); E().clips = []; E().audio = []; E().texts = []; E().item = null; E().selected = -1; persist(); renderPage(); }, { confirm: 'wbClear' }),
    'wb-editor-play': () => (wb.playing ? stopSequence() : playSequence(Math.max(0, E().selected))),
    'wb-editor-in': () => {
      const clip = E().clips[E().selected];
      const player = byId('wbPlayer');
      if (!clip || player.hidden) return;
      checkpoint();
      clip.start = Math.round(player.currentTime * 10) / 10;
      if (clip.end != null && clip.end <= clip.start) clip.end = null;
      updateTimeline();
    },
    'wb-editor-out': () => {
      const clip = E().clips[E().selected];
      const player = byId('wbPlayer');
      if (!clip || player.hidden) return;
      const time = Math.round(player.currentTime * 10) / 10;
      if (time > (clip.start || 0)) { checkpoint(); clip.end = time; updateTimeline(); }
    },
    'wb-editor-split': () => {
      const index = E().selected;
      const clip = E().clips[index];
      const player = byId('wbPlayer');
      if (!clip || player.hidden) return;
      const time = Math.round(player.currentTime * 10) / 10;
      const end = clip.end ?? knownDuration(clip.assetId);
      if (time <= (clip.start || 0) + 0.1 || (end && time >= end - 0.1)) return;
      checkpoint();
      E().clips.splice(index + 1, 0, { ...clip, key: uid(), start: time, end: clip.end ?? null, cues: undefined, voiceAssetId: undefined });
      clip.end = time;
      selectClip(index + 1, { seek: false });
    },
    'wb-editor-frame': async () => {
      const clip = E().clips[E().selected];
      const player = byId('wbPlayer');
      if (!clip || player.hidden) return;
      const saved = await api('/workbench/frame', { method: 'POST', body: { assetId: clip.assetId, time: player.currentTime } });
      await refresh();
      showToast(t('wbFrameSaved', { name: saved.name }));
      const bin = byId('wbBinList');
      if (bin) bin.innerHTML = binHtml();
    },
    'wb-editor-export': () => editorExport(),
    'wb-clip-remove': () => { checkpoint(); E().clips.splice(E().selected, 1); E().selected = Math.min(E().selected, E().clips.length - 1); updateTimeline(); loadClipInPlayer(E().selected); },
    'wb-clip-duplicate': () => { const c = E().clips[E().selected]; if (c) { checkpoint(); E().clips.splice(E().selected + 1, 0, { ...c, key: uid() }); selectClip(E().selected + 1, { seek: false }); } },
    'wb-render-cancel': async (id) => { await api('/workbench/renders/' + asId(id) + '/cancel', { method: 'POST', body: {} }); await loadData(); rerenderRenders(); },
    'wb-render-remove': async (id) => { await api('/workbench/renders/' + asId(id), { method: 'DELETE' }); await loadData(); rerenderRenders(); },
    'wb-ffmpeg': () => ffmpegDialog(),
    'wb-undo': () => restore('undo', 'redo'),
    'wb-redo': () => restore('redo', 'undo'),
    'ed-audio-add': (id) => {
      checkpoint();
      E().audio.push({ key: uid(), assetId: id, at: Math.round(playhead() * 10) / 10, start: 0, end: null, volume: 1 });
      measure(id);
      E().item = { lane: 'audio', index: E().audio.length - 1 };
      updateTimeline();
    },
    'ed-add-text': () => {
      checkpoint();
      E().texts.push({ key: uid(), text: t('edTextDefault'), at: Math.round(playhead() * 10) / 10, duration: 3, position: 'top', size: 'large' });
      E().item = { lane: 'text', index: E().texts.length - 1 };
      updateTimeline();
      setTimeout(() => byId('wbInspector')?.querySelector('textarea')?.focus(), 0);
    },
    'ed-add-voice': () => showDialog('edAddVoice', field('edVoiceText', '<textarea name="text" rows="4" maxlength="4000" required autofocus placeholder="' + h('edVoicePlaceholder') + '"></textarea>') +
      '<p class="hint">' + h('edVoiceHint') + '</p>', async (data) => {
      const asset = await api('/audio/speech', { method: 'POST', body: { text: data.get('text'), name: t('edAddVoice'), projectId: E().settings.projectId || undefined } });
      await refresh();
      actions['ed-audio-add'](asset.id);
      const bin = byId('wbBinList');
      if (bin) bin.innerHTML = binHtml();
    }, { confirm: 'edAddVoice' }),
    'ed-item-remove': () => {
      const ref = E().item;
      if (!ref) return;
      checkpoint();
      (ref.lane === 'audio' ? E().audio : E().texts).splice(ref.index, 1);
      E().item = null;
      updateTimeline();
    },
    'ed-asr': async () => {
      const clip = E().clips[E().selected];
      if (!clip) return;
      await withBusy('ed-asr:', async () => {
        const out = await api('/audio/transcribe', { method: 'POST', body: { assetId: clip.assetId } });
        const from = clip.start || 0;
        const to = clip.end ?? knownDuration(clip.assetId) ?? Infinity;
        const cues = out.segments.filter((c) => c.end > from && c.start < to).map((c) => ({ start: Math.max(0, c.start - from), end: Math.min(to, c.end) - from, text: c.text }));
        checkpoint();
        clip.cues = cues;
        if (!clip.caption) clip.caption = cues.map((c) => c.text).join('');
        E().settings.captions.enabled = true;
        updateTimeline();
        showToast(t('edCuesCount', { count: cues.length }));
      });
      byId('wbInspector').innerHTML = inspectorHtml();
      byId('wbExport').innerHTML = exportHtml();
    },
    'ed-cues-clear': () => { const clip = E().clips[E().selected]; if (!clip) return; checkpoint(); clip.cues = undefined; updateTimeline(); byId('wbInspector').innerHTML = inspectorHtml(); }
  });

  function setExport(path, value) {
    const s = E().settings;
    const [a, b] = path.split('.');
    if (b) s[a] = { ...(s[a] || {}), [b]: value };
    else s[a] = value;
    persist();
  }
  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el.id === 'wbBinQuery') {
      wb.binQuery = el.value;
      byId('wbBinList').innerHTML = binHtml();
    } else if (el.dataset.clipField) {
      const clip = E().clips[E().selected];
      if (!clip) return;
      const key = el.dataset.clipField;
      if (key === 'transition') return;
      if (key === 'transitionDuration') { clip.transitionDuration = Math.max(0.1, Math.min(3, Number(el.value) || 0.5)); updateLanes(); persist(); return; }
      if (key === 'caption') clip.caption = el.value;
      else if (key === 'end') clip.end = el.value === '' ? null : Math.max(0, Number(el.value));
      else if (key === 'start') clip.start = Math.max(0, Number(el.value) || 0);
      else clip.duration = Math.max(0.5, Math.min(600, Number(el.value) || 3));
      const timeline = byId('wbTimeline');
      if (timeline) timeline.innerHTML = timelineHtml();
      const total = byId('wbTotal');
      if (total) total.textContent = t('wbTotal', { value: formatTime(editorTotal()) });
      persist();
    } else if (el.dataset.itemField) {
      const ref = E().item;
      const x = ref && (ref.lane === 'audio' ? E().audio : E().texts)[ref.index];
      if (!x) return;
      const key = el.dataset.itemField;
      if (key === 'text') x.text = el.value;
      else if (key === 'end') x.end = el.value === '' ? null : Math.max(0, Number(el.value));
      else if (['at', 'start', 'duration', 'volume'].includes(key)) x[key] = Math.max(key === 'duration' ? 0.2 : 0, Number(el.value) || 0);
      updateLanes();
      persist();
    } else if (el.dataset.export && el.type === 'range') {
      setExport(el.dataset.export, Number(el.value));
    } else if (el.dataset.export === 'name') {
      E().settings.name = el.value;
      persist();
    } else if (el.id === 'wbZoom') {
      E().zoom = Number(el.value);
      byId('wbTimeline').innerHTML = timelineHtml();
      persist();
    }
  });
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.dataset.clipField === 'transition') {
      const clip = E().clips[E().selected];
      if (!clip) return;
      checkpoint();
      clip.transition = el.value || undefined;
      if (el.value && clip.transitionDuration == null) clip.transitionDuration = 0.5;
      updateTimeline();
      byId('wbInspector').innerHTML = inspectorHtml();
      return;
    }
    if (el.dataset.itemField && ['position', 'size'].includes(el.dataset.itemField)) {
      const ref = E().item;
      const x = ref && E().texts[ref.index];
      if (x) { x[el.dataset.itemField] = el.value; persist(); }
      return;
    }
    if (el.id === 'wbBinType') {
      wb.binType = el.value;
      byId('wbBinList').innerHTML = binHtml();
    } else if (el.dataset.export && el.type !== 'range' && el.dataset.export !== 'name') {
      const value = el.type === 'checkbox' ? el.checked : el.dataset.export === 'fps' ? Number(el.value) : el.value;
      setExport(el.dataset.export, value);
      if (['captions.enabled', 'bgm.assetId'].includes(el.dataset.export)) byId('wbExport').innerHTML = exportHtml();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (page === 'editor' && !isTyping() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      restore(event.shiftKey ? 'redo' : 'undo', event.shiftKey ? 'undo' : 'redo');
      return;
    }
    if (page === 'editor' && !isTyping() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); restore('redo', 'undo'); return; }
    if (page !== 'editor' || isTyping() || !event.target.closest?.('[data-clip]')) return;
    if (event.key === 'Delete') { event.preventDefault(); actions['wb-clip-remove'](); }
    else if (event.key === 'Enter') { event.preventDefault(); selectClip(Number(event.target.dataset.clip)); }
  });
  document.addEventListener('click', (event) => {
    const laneItem = event.target.closest('#wbTimeline [data-lane-item]');
    if (laneItem) {
      const [lane, index] = laneItem.dataset.laneItem.split(':');
      E().item = { lane, index: Number(index) };
      updateTimeline();
      byId('wbInspector').innerHTML = inspectorHtml();
      return;
    }
    const clip = event.target.closest('#wbTimeline [data-clip]');
    if (clip) { E().item = null; selectClip(Number(clip.dataset.clip)); }
  });
  // 开始改一个字段前记一份快照（同一次聚焦只记一次）
  document.addEventListener('focusin', (event) => {
    if (page === 'editor' && (event.target.dataset?.clipField || event.target.dataset?.itemField)) checkpoint();
  });
  function updateLanes() {
    const el = byId('wbTimeline');
    if (el) el.innerHTML = timelineHtml();
    const total = byId('wbTotal');
    if (total) total.textContent = t('wbTotal', { value: formatTime(editorTotal()) });
  }

  // ---------- 注册页面 ----------
  WB.views.editor = renderEditor;
  WB.titles.editor = () => ({ title: t('wbEditor') });
  WB.mounts.editor = mountEditor;
  const reload = async () => {
    const before = JSON.stringify([wb.data?.renders, wb.data?.ffmpeg]);
    await loadData();
    if (JSON.stringify([wb.data?.renders, wb.data?.ffmpeg]) === before) return;
    if (page === 'tasks') renderPage();
    else if (page === 'editor') { if (byId('wbRenders')) rerenderRenders(); else renderPage(); }
  };
  WB.enters.editor = reload;
  WB.enters.tasks = reload;
  WB.leaves.editor = () => { stopSequence(); persist(); };
  const pollRenders = async () => {
    if (!records(wb.data?.renders).some((r) => ['queued', 'running'].includes(r.status))) return;
    const before = JSON.stringify(wb.data?.renders);
    await loadData();
    if (JSON.stringify(wb.data?.renders) === before) return;
    if (wb.data.renders.some((r) => r.status === 'completed' && r.outputAssetId && !findAsset(r.outputAssetId))) await refresh();
    rerenderRenders();
  };
  WB.polls.editor = pollRenders;
  WB.polls.tasks = pollRenders;
  Object.assign(WB.api, { sizeOptions, addClip, rendersHtml, renderList, measure, editorTimeline });
})();
