'use strict';
// AI 短片与策划板：一句话生成脚本分镜、内容看板、策划详情与制作流水线。
(() => {
  // ---------- AI 短片 ----------
  function filmCards() {
    const films = records(wb.data?.plans).filter((p) => p.origin === 'pipeline');
    if (!films.length) return '<p class="empty-state">' + h('wbNoFilms') + '</p>';
    return '<div class="wb-film-grid">' + films.map((p) => {
      const final = p.finalAssetId && findAsset(p.finalAssetId);
      const pct = p.shots ? Math.round(((p.images + p.videos) / (p.shots * 2)) * 100) : 0;
      return '<button type="button" class="wb-film-card" data-action="wb-open-plan" data-id="' + esc(p.id) + '">' +
        (final ? assetThumb(final, 'wb-film-cover') : '<div class="wb-film-cover wb-thumb--empty">' + icon('clapper') + '</div>') +
        '<strong>' + esc(p.title || t('wbUntitledPlan')) + '</strong><span class="muted">' + h('platform_' + p.platform) + ' · ' + h('stage_' + p.stage) + '</span>' +
        '<span class="wb-meter" aria-hidden="true"><span style="width:' + (final ? 100 : pct) + '%"></span></span>' +
        '<span class="hint">' + h('wbProgress', { images: p.images, videos: p.videos, shots: p.shots }) + (final ? ' · ' + h('wbFinal') + ' ✓' : '') + '</span></button>';
    }).join('') + '</div>';
  }
  const libraryOf = (kind) => records(wb.data?.library).filter((item) => item.kind === kind);
  /** 角色：点选参与这支短片的固定角色。 */
  function castRow(f) {
    const cast = libraryOf('character');
    const picked = new Set(records(f.characterIds));
    const anyRef = cast.some((c) => picked.has(c.id) && c.referenceAssetId);
    return '<div class="wb-cast"><span class="wb-cast-label">' + h('libCast') + '</span>' +
      cast.map((c) => '<button type="button" class="wb-chip' + (picked.has(c.id) ? ' on' : '') + '" data-action="wb-film-cast" data-id="' + esc(c.id) + '" aria-pressed="' + picked.has(c.id) + '" title="' + esc(c.description) + '">' +
        (c.referenceAssetId && findAsset(c.referenceAssetId) ? '<img src="' + esc(assetUrl(findAsset(c.referenceAssetId).url)) + '" alt="" class="wb-cast-face">' : icon('agent')) + esc(c.name) + '</button>').join('') +
      '<button type="button" class="link-button" data-action="lib-manage">' + h(cast.length ? 'libManage' : 'libAddFirst') + '</button>' +
      (anyRef ? '<label class="checkbox wb-cast-ref"><input type="checkbox" data-film="characterReference"' + (f.characterReference ? ' checked' : '') + '>' + h('libUseReference') + '</label>' : '') + '</div>';
  }
  function renderFilm() {
    const f = wb.film;
    const busy = wb.busy.has('wb-film-create:');
    const steps = [1, 2, 3, 4].map((n) => '<li><span class="wb-step-no">' + n + '</span><div><strong>' + h('wbStep' + n) + '</strong><p class="hint">' + h('wbStep' + n + 'Text') + '</p></div></li>').join('');
    const films = records(wb.data?.plans).filter((p) => p.origin === 'pipeline').length;
    return pageHeading('wbFilm', 'wbFilmGuide') +
      '<section class="wb-hero wb-slate"><label class="sr-only" for="wbFilmIdea">' + h('wbFilmIdea') + '</label><textarea id="wbFilmIdea" rows="3" maxlength="2000" placeholder="' + h('wbFilmIdeaHint') + '"' + (busy ? ' disabled' : '') + '>' + esc(f.idea) + '</textarea>' +
      '<div class="wb-chips" role="group" aria-label="' + h('wbStyle') + '">' + [...STYLE_PRESETS, ...libraryOf('style').map((x) => x.description)].map((s) => '<button type="button" class="wb-chip' + (f.style === s ? ' on' : '') + '" data-action="wb-film-style" data-id="' + esc(s) + '" aria-pressed="' + (f.style === s) + '" title="' + esc(s) + '">' + esc(libraryOf('style').find((x) => x.description === s)?.name || s) + '</button>').join('') + '</div>' +
      castRow(f) +
      '<div class="wb-hero-bar"><div class="wb-params">' +
      field('wbPlatform', selectHtml('data-film="platform"', platformOptions(), f.platform)) +
      field('wbShotCount', selectHtml('data-film="count"', [3, 4, 5, 6, 8, 10, 12].map((v) => ({ value: v, label: String(v) })), f.count)) +
      field('wbSeconds', selectHtml('data-film="seconds"', [15, 30, 45, 60, 90, 120].map((v) => ({ value: v, label: v + 's' })), f.seconds)) +
      field('wbStyle', '<input data-film="style" maxlength="400" value="' + esc(f.style) + '" placeholder="' + h('wbStylePlaceholder') + '">', ' wb-param-wide') +
      field('wbTextModel', modelSelect('data-pipe="textModel"', 'chat', wb.pipe.textModel)) +
      field('project', selectHtml('data-film="projectId"', projectOptions(), f.projectId)) +
      '</div>' + busyButton('wbFilmCreate', 'wb-film-create', '', { variant: 'primary', iconName: 'spark', busyLabel: 'wbFilmWorking', disabled: !f.idea.trim() }) + '</div></section>' +
      '<p class="hint wb-hero-note">' + h('wbFilmCost') + '</p>' +
      '<ol class="wb-steps" aria-label="' + h('wbPipeline') + '">' + steps + '</ol><h3 class="wb-subhead">' + h('wbMyFilms') + (films ? '<span class="count">' + films + '</span>' : '') + '</h3>' + filmCards();
  }

  // ---------- 策划板 ----------
  function planCard(p) {
    const [done, total] = p.checklist || [0, 0];
    const meta = [p.publishAt ? esc(p.publishAt.slice(0, 10)) : '', p.shots ? p.shots + ' ' + h('wbShots') : '', total ? done + '/' + total + ' ✓' : ''].filter(Boolean).join(' · ');
    return '<article class="wb-card" draggable="true" tabindex="0" data-plan="' + esc(p.id) + '" data-action="wb-open-plan" data-id="' + esc(p.id) + '">' +
      '<div class="wb-card-top"><span class="wb-badge wb-badge--' + token(p.platform) + '">' + h('platform_' + p.platform) + '</span>' + (p.origin === 'pipeline' ? '<span class="wb-badge">' + icon('clapper') + h('wbFilm') + '</span>' : '') + '</div>' +
      '<strong>' + esc(p.title || t('wbUntitledPlan')) + '</strong>' + (p.topic && !p.topic.startsWith(p.title) ? '<p class="wb-card-text">' + esc(p.topic) + '</p>' : '') +
      (meta ? '<p class="row-meta">' + meta + '</p>' : '') + (total ? '<span class="wb-meter" title="' + done + '/' + total + '"><span style="width:' + Math.round(done / total * 100) + '%"></span></span>' : '') + '</article>';
  }
  function renderPlans() {
    const q = wb.planQuery.trim().toLocaleLowerCase(locale);
    const plans = records(wb.data?.plans).filter((p) => (!wb.planPlatform || p.platform === wb.planPlatform) && (!q || [p.title, p.topic, ...(p.tags || [])].join(' ').toLocaleLowerCase(locale).includes(q)));
    const stages = records(wb.data?.stages).length ? wb.data.stages : ['idea', 'script', 'storyboard', 'production', 'ready', 'published'];
    const columns = stages.map((stage) => {
      const list = plans.filter((p) => p.stage === stage);
      return '<section class="wb-column" data-drop-stage="' + stage + '"><header><span>' + h('stage_' + stage) + '</span><span class="count">' + list.length + '</span></header><div class="wb-column-body">' +
        list.map(planCard).join('') + (stage === 'idea' ? '<button type="button" class="wb-column-add" data-action="wb-new-plan">' + icon('plus') + h('wbNewPlan') + '</button>' : '') + '</div></section>';
    }).join('');
    return pageHeading('wbPlans', 'wbPlansGuide', action('wbNewPlan', 'wb-new-plan', '', { variant: 'primary', iconName: 'plus' })) +
      '<div class="filter-bar"><input id="wbPlanQuery" type="search" value="' + esc(wb.planQuery) + '" placeholder="' + h('wbSearchPlans') + '" aria-label="' + h('wbSearchPlans') + '">' +
      selectHtml('id="wbPlanPlatform" aria-label="' + h('wbPlatform') + '"', [{ value: '', label: t('wbAllPlatforms') }, ...platformOptions()], wb.planPlatform) + '</div>' +
      (wb.data ? '<div class="wb-board">' + columns + '</div>' : '<p class="empty-state">' + h('wbLoading') + '</p>');
  }
  function newPlanDialog(stage = 'idea') {
    showDialog('wbNewPlan', field('wbPlanTopic', '<textarea name="topic" rows="3" maxlength="2000" required autofocus placeholder="' + h('wbPlanTopicHint') + '"></textarea>') +
      field('wbPlatform', '<select name="platform">' + opts(platformOptions(), wb.planPlatform || 'douyin') + '</select>') +
      field('project', '<select name="project">' + opts(projectOptions(), projectId || '') + '</select>'), async (data) => {
      const created = await api('/workbench/plans', { method: 'POST', body: { topic: data.get('topic').trim(), platform: data.get('platform'), projectId: data.get('project'), stage } });
      closeDialog();
      await openPlan(created.id);
    }, { confirm: 'wbNewPlan' });
  }

  // ---------- 策划详情 ----------
  async function openPlan(id) {
    if (wb.planId && wb.planId !== id) await flushPlan();
    wb.planId = id;
    wb.plan = null;
    wb.suggestions = null;
    selectPage('plan');
    try {
      wb.plan = await api('/workbench/plans/' + asId(id));
    } catch (error) {
      showToast(error.message, true);
      selectPage('plans');
      return;
    }
    if (page === 'plan') { renderTitle(); renderPage(); }
  }
  function shotStatus(state, kind) {
    const label = h(kind === 'image' ? 'wbImageLabel' : 'wbVideoLabel');
    const status = state?.status || 'none';
    const text = status === 'ready' ? t('wbDone') : status === 'none' ? t('wbNotStarted') : t(status);
    const cls = status === 'ready' ? 'completed' : status === 'none' ? 'idle' : token(status);
    return '<span class="wb-chip-status ' + cls + '" title="' + esc(state?.error || '') + '">' + label + ' · ' + esc(text) + '</span>';
  }
  function shotMedia(shot) {
    const video = shot.videoAssetId && findAsset(shot.videoAssetId);
    const image = shot.imageAssetId && findAsset(shot.imageAssetId);
    const busy = [shot.image?.status, shot.video?.status].some((s) => busyStatuses.has(s));
    if ((video || image) && busy) return '<div class="wb-shot-busy">' + (video ? '<video preload="metadata" muted playsinline src="' + esc(assetUrl(video.url)) + '"></video>' : assetThumb(image)) +
      '<span class="wb-shot-busy-badge"><span class="wb-spinner"></span>' + h('wbRegenerating') + '</span></div>';
    if (video) return '<video controls preload="metadata" playsinline src="' + esc(assetUrl(video.url)) + '"' + (image ? ' poster="' + esc(assetUrl(image.url)) + '"' : '') + '></video>';
    if (image) return '<button type="button" class="wb-shot-preview" data-action="preview-asset" data-id="' + esc(image.id) + '">' + assetThumb(image) + '</button>';
    const running = [shot.image?.status, shot.video?.status].some((s) => busyStatuses.has(s));
    return '<div class="wb-shot-placeholder">' + (running ? '<span class="wb-spinner"></span>' : icon('image')) + '</div>';
  }
  function shotErrors(shot) {
    const errors = [shot.image, shot.video].filter((s) => s?.status === 'failed' && s.error).map((s) => esc(s.error));
    return errors.length ? '<p class="row-error">' + errors.join('<br>') + '</p>' : '';
  }
  function voiceChip(shot) {
    const asset = shot.voiceAssetId && findAsset(shot.voiceAssetId);
    return asset ? '<button type="button" class="wb-voice-chip" data-action="wb-voice-play" data-id="' + esc(shot.voiceAssetId) + '" title="' + h('wbVoicePlay') + '">' + icon('music') + h('wbVoiceReady') + '</button>' : '';
  }
  function shotRow(shot, index, total) {
    const id = esc(shot.id);
    return '<article class="wb-shot" data-shot="' + id + '"><div class="wb-shot-index">' + (index + 1) + '</div>' +
      '<div class="wb-shot-media" data-live="media">' + shotMedia(shot) + '</div><div class="wb-shot-fields">' +
      '<textarea data-shot-field="visual" rows="3" maxlength="2000" aria-label="' + h('wbVisual') + '" placeholder="' + h('wbVisual') + '">' + esc(shot.visual) + '</textarea>' +
      '<div class="wb-shot-row"><input data-shot-field="camera" maxlength="200" aria-label="' + h('wbCamera') + '" placeholder="' + h('wbCamera') + '" value="' + esc(shot.camera) + '">' +
      '<input data-shot-field="dialogue" maxlength="800" aria-label="' + h('wbDialogue') + '" placeholder="' + h('wbDialogue') + '" value="' + esc(shot.dialogue) + '">' +
      '<label class="wb-inline-num"><input type="number" min="1" max="60" data-shot-field="duration" value="' + Number(shot.duration || 5) + '" aria-label="' + h('wbSeconds') + '">' + h('wbSecondsShort') + '</label></div>' +
      '<div class="wb-shot-foot"><div class="wb-shot-status" data-live="status">' + shotStatus(shot.image, 'image') + shotStatus(shot.video, 'video') + voiceChip(shot) + shotErrors(shot) + '</div>' +
      '<div class="button-row">' + action('wbShotImage', 'wb-shot-image', shot.id, { iconName: 'image' }) + action('wbShotVideo', 'wb-shot-video', shot.id, { iconName: 'film' }) + '</div></div></div>' +
      '<div class="wb-shot-actions">' +
      '<button type="button" class="icon-button" data-action="wb-shot-pick" data-id="' + id + '" title="' + h('wbShotPick') + '" aria-label="' + h('wbShotPick') + '">' + icon('folder') + '</button>' +
      '<button type="button" class="icon-button" data-action="wb-shot-chat" data-id="' + id + '" title="' + h('wbShotChat') + '" aria-label="' + h('wbShotChat') + '">' + icon('chat') + '</button>' +
      '<button type="button" class="icon-button" data-action="wb-shot-up" data-id="' + id + '" title="' + h('wbMoveUp') + '" aria-label="' + h('wbMoveUp') + '"' + (index === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
      '<button type="button" class="icon-button" data-action="wb-shot-down" data-id="' + id + '" title="' + h('wbMoveDown') + '" aria-label="' + h('wbMoveDown') + '"' + (index === total - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
      '<button type="button" class="icon-button danger" data-action="wb-shot-remove" data-id="' + id + '" title="' + h('wbRemoveShot') + '" aria-label="' + h('wbRemoveShot') + '">' + icon('trash') + '</button></div></article>';
  }
  function paramSelects(kind, model, values, platformRatio) {
    const params = model?.parameters || {};
    const out = [];
    const make = (key, label, list) => {
      if (!Array.isArray(list) || !list.length) return;
      const items = list.map((item) => typeof item === 'object' ? { value: item.value, label: item.label || item.value } : { value: item, label: String(item) });
      const current = values[key] ?? (key === 'aspect_ratio' && items.some((i) => String(i.value) === platformRatio) ? platformRatio : '');
      out.push(field(label, selectHtml('data-pipe-param="' + kind + ':' + key + '"', [{ value: '', label: t('wbDefault') }, ...items], current)));
    };
    make('size', 'size', params.size);
    make('duration', 'duration', params.duration);
    make('aspect_ratio', 'aspect', params.aspect_ratio);
    return out.join('');
  }
  function pipelineParams(kind, model) {
    const values = { ...(kind === 'image' ? wb.pipe.imageParams : wb.pipe.videoParams) };
    const ratio = wb.plan?.platformInfo?.ratio;
    const allowed = model?.parameters || {};
    const result = {};
    for (const key of ['size', 'duration', 'aspect_ratio']) {
      const list = (allowed[key] || []).map((v) => String(typeof v === 'object' ? v.value : v));
      let value = values[key];
      if ((value === undefined || value === '') && key === 'aspect_ratio' && list.includes(ratio)) value = ratio;
      if (value !== undefined && value !== '' && list.includes(String(value))) result[key] = key === 'duration' ? Number(value) : value;
    }
    return result;
  }
  function pipelinePanel() {
    const p = wb.plan;
    const shots = p.shots.length;
    const images = p.shots.filter((s) => s.imageAssetId).length;
    const videos = p.shots.filter((s) => s.videoAssetId).length;
    const lines = p.shots.filter((s) => String(s.dialogue || '').trim()).length;
    const voices = p.shots.filter((s) => s.voiceAssetId).length;
    const imageModel = chooseModel('image', wb.pipe.imageModel);
    const videoModel = chooseModel('video', wb.pipe.videoModel);
    const compose = { size: p.platformInfo?.size || '9:16', fit: 'crop', captions: true, bgm: '', ...(wb.pipe.compose || {}) };
    const audio = summary.assets.filter((a) => mediaType(a) === 'audio');
    const final = p.finalAssetId && findAsset(p.finalAssetId);
    const render = p.render;
    const ffmpegOk = wb.data?.ffmpeg?.available !== false;
    return '<section class="wb-panel"><h3>' + icon('clapper') + h('wbPipeline') + '</h3><p class="hint" data-live="progress">' + h('wbProgress', { images, videos, shots }) + '</p>' +
      (records(p.characters).length ? '<p class="hint wb-plan-cast">' + h('libCast') + '：' + p.characters.map((c) => esc(c.name)).join('、') + '</p>' : '') +
      '<div class="wb-pipe-step"><span class="wb-step-no">1</span><div class="wb-pipe-body">' + field('wbImageModel', modelSelect('data-pipe="imageModel"', 'image', wb.pipe.imageModel)) + paramSelects('image', imageModel, wb.pipe.imageParams, p.platformInfo?.ratio) +
      (records(p.characters).some((c) => c.referenceAssetId) ? '<label class="checkbox"><input type="checkbox" data-pipe="characterReference"' + (wb.pipe.characterReference ? ' checked' : '') + '>' + h('libUseReference') + '</label>' : '') +
      busyButton('wbRenderAllImages', 'wb-pipe-images', '', { variant: '', iconName: 'image', disabled: !shots }) + '</div></div>' +
      '<div class="wb-pipe-step"><span class="wb-step-no">2</span><div class="wb-pipe-body">' + field('wbVideoModel', modelSelect('data-pipe="videoModel"', 'video', wb.pipe.videoModel)) + paramSelects('video', videoModel, wb.pipe.videoParams, p.platformInfo?.ratio) +
      '<label class="checkbox"><input type="checkbox" data-pipe="useReference"' + (wb.pipe.useReference !== false ? ' checked' : '') + '>' + h('wbUseReference') + '</label>' +
      busyButton('wbRenderAllVideos', 'wb-pipe-videos', '', { variant: '', iconName: 'film', disabled: !shots }) + '</div></div>' +
      '<div class="wb-pipe-step"><span class="wb-step-no">3</span><div class="wb-pipe-body"><p class="hint">' + h('wbVoiceHint', { done: voices, total: lines }) + '</p>' +
      busyButton('wbVoiceAll', 'wb-pipe-voice', '', { variant: '', iconName: 'music', disabled: !lines }) + ' <button type="button" class="link-button" data-action="settings-go" data-id="audio">' + h('wbVoiceSettings') + '</button></div></div>' +
      '<div class="wb-pipe-step"><span class="wb-step-no">4</span><div class="wb-pipe-body">' +
      field('wbSize', selectHtml('data-compose="size"', WB.api.sizeOptions(), compose.size)) +
      field('wbFit', selectHtml('data-compose="fit"', ['crop', 'pad', 'blur'].map((v) => ({ value: v, label: t('fit_' + v) })), compose.fit)) +
      field('wbBgm', selectHtml('data-compose="bgm"', [{ value: '', label: t('wbNoBgm') }, ...audio.map((a) => ({ value: a.id, label: a.name }))], compose.bgm)) +
      '<label class="checkbox"><input type="checkbox" data-compose="captions"' + (compose.captions !== false ? ' checked' : '') + '>' + h('wbBurnCaptions') + '</label>' +
      (ffmpegOk ? '' : '<p class="hint row-error">' + h('wbFfmpegMissing') + ' · <button type="button" class="link-button" data-action="wb-ffmpeg">' + h('wbFfmpegSettings') + '</button></p>') +
      busyButton('wbCompose', 'wb-pipe-compose', '', { variant: 'primary', iconName: 'scissors', disabled: !(images + videos) || !ffmpegOk || Boolean(render) }) +
      '<div class="button-row wb-handoff">' + action('wbToJianying', 'wb-handoff', 'jianying_export|' + p.id, { iconName: 'scissors', disabled: !(images + videos) }) +
      action('wbToDavinci', 'wb-handoff', 'davinci_export|' + p.id, { iconName: 'film', disabled: !(images + videos) }) + '</div>' +
      '<div data-live="render">' + renderProgress(render) + '</div></div></div>' +
      '<div class="wb-final" data-live="final">' + finalHtml(final) + '</div></section>';
  }
  function renderProgress(render) {
    if (!render) return '';
    return '<div class="wb-render-line">' + statusHtml(render.status) + '<progress max="100" value="' + Number(render.progress || 0) + '"></progress><span class="hint">' + Number(render.progress || 0) + '%</span></div>';
  }
  function finalHtml(final) {
    if (!final) return '<p class="hint">' + h('wbNoFinal') + '</p>';
    const url = esc(assetUrl(final.url));
    return '<h4>' + h('wbFinal') + '</h4><video controls preload="metadata" playsinline src="' + url + '"></video><div class="button-row"><a class="button micro" download="' + esc(final.name) + '" href="' + url + '">' + icon('download') + h('download') + '</a>' +
      action('wbOpenInEditor', 'wb-asset-editor', final.id) + '</div>';
  }
  function suggestionsHtml() {
    const s = wb.suggestions;
    if (!s) return '';
    return '<div class="wb-suggest"><h4>' + h('wbSuggestions') + '</h4>' + s.titles.map((title, i) => '<div class="wb-suggest-row"><span>' + esc(title) + '</span>' + action('wbUseTitle', 'wb-use-title', String(i)) + '</div>').join('') +
      (s.description ? '<div class="wb-suggest-row"><span class="wb-card-text">' + esc(s.description) + '</span>' + action('wbUseDescription', 'wb-use-description') + '</div>' : '') +
      (s.tags.length ? '<div class="wb-suggest-row"><span>' + esc(s.tags.map((tag) => '#' + tag).join(' ')) + '</span>' + action('wbUseTags', 'wb-use-tags') + '</div>' : '') + '</div>';
  }
  function renderPlanDetail() {
    const p = wb.plan;
    if (!p) return '<p class="empty-state">' + h('wbLoading') + '</p>';
    const stageOptions = records(wb.data?.stages).length ? wb.data.stages : ['idea', 'script', 'storyboard', 'production', 'ready', 'published'];
    const shots = p.shots.length ? p.shots.map((shot, i) => shotRow(shot, i, p.shots.length)).join('') : '<p class="empty-state">' + h('wbNoShots') + '</p>';
    const [done, total] = [p.checklist.filter((c) => c.done).length, p.checklist.length];
    const checklist = p.checklist.map((item) => '<li><label class="checkbox"><input type="checkbox" data-check="' + esc(item.id) + '"' + (item.done ? ' checked' : '') + '><span>' + esc(item.text) + '</span></label>' +
      '<button type="button" class="icon-button inline" data-action="wb-check-remove" data-id="' + esc(item.id) + '" aria-label="' + h('wbRemoveItem') + '">' + icon('close') + '</button></li>').join('');
    return '<div class="wb-plan"><div class="wb-plan-main">' +
      '<input class="wb-title-input" data-plan-field="title" maxlength="120" value="' + esc(p.title) + '" aria-label="' + h('wbUntitledPlan') + '" placeholder="' + h('wbUntitledPlan') + '">' +
      '<div class="wb-meta-row">' + field('wbPlatform', selectHtml('data-plan-field="platform"', platformOptions(), p.platform)) +
      field('wbStage', selectHtml('data-plan-field="stage"', stageOptions.map((s) => ({ value: s, label: t('stage_' + s) })), p.stage)) +
      field('wbPublishAt', '<input type="date" data-plan-field="publishAt" value="' + esc((p.publishAt || '').slice(0, 10)) + '">') +
      field('project', selectHtml('data-plan-field="projectId"', projectOptions(), p.projectId)) + '<span class="wb-save-state" data-live="save">' + esc(wb.saveState) + '</span></div>' +
      '<section class="wb-section"><h3>' + h('wbPlanTopic') + '</h3><textarea data-plan-field="topic" rows="3" maxlength="2000" placeholder="' + h('wbPlanTopicHint') + '">' + esc(p.topic) + '</textarea>' +
      field('wbStyle', '<input data-plan-field="style" maxlength="400" value="' + esc(p.style) + '" placeholder="' + h('wbStylePlaceholder') + '">') + '</section>' +
      '<section class="wb-section"><header><h3>' + h('wbScript') + '</h3><div class="button-row">' + field('wbTextModel', modelSelect('data-pipe="textModel"', 'chat', wb.pipe.textModel), ' compact') +
      busyButton('wbAiScript', 'wb-plan-ai', 'script', { iconName: 'spark', busyLabel: 'wbAiWorking' }) + '</div></header>' +
      field('wbHook', '<input data-plan-field="hook" maxlength="600" value="' + esc(p.hook) + '" placeholder="' + h('wbHookHint') + '">') +
      '<textarea data-plan-field="script" rows="9" maxlength="20000" aria-label="' + h('wbScript') + '">' + esc(p.script) + '</textarea></section>' +
      '<section class="wb-section"><header><h3>' + h('wbShots') + ' <span class="count">' + p.shots.length + '</span></h3><div class="button-row">' +
      busyButton('wbAiShots', 'wb-plan-ai', 'shots', { iconName: 'spark', busyLabel: 'wbAiWorking' }) + action('wbAddShot', 'wb-shot-add', '', { iconName: 'plus' }) + '</div></header><div class="wb-shots">' + shots + '</div></section>' +
      '<section class="wb-section"><header><h3>' + h('wbPublishCopy') + '</h3>' + busyButton('wbAiTitles', 'wb-plan-ai', 'titles', { iconName: 'spark', busyLabel: 'wbAiWorking' }) + '</header>' + suggestionsHtml() +
      field('wbDescription', '<textarea data-plan-field="description" rows="4" maxlength="2000">' + esc(p.description) + '</textarea>') +
      field('wbTags', '<input data-plan-field="tags" value="' + esc(p.tags.map((tag) => '#' + tag).join(' ')) + '" placeholder="' + h('wbTagsHint') + '">') + '</section></div>' +
      '<aside class="wb-plan-side">' + pipelinePanel() +
      '<section class="wb-panel"><h3>' + icon('tasks') + h('wbChecklist') + ' <span class="count">' + done + '/' + total + '</span></h3><ul class="wb-checklist">' + checklist + '</ul><input id="wbCheckAdd" maxlength="200" placeholder="' + h('wbAddCheck') + '" aria-label="' + h('wbAddCheck') + '"></section>' +
      '<section class="wb-panel"><h3>' + h('wbNotes') + '</h3><textarea data-plan-field="notes" rows="4" maxlength="8000" aria-label="' + h('wbNotes') + '">' + esc(p.notes) + '</textarea></section>' +
      '<div class="button-row">' + action('wbToCanvas', 'wb-plan-canvas', p.id, { variant: '', iconName: 'canvas' }) + action('wbDeletePlan', 'wb-plan-delete', p.id, { variant: 'danger' }) + '</div></aside></div>';
  }
  function updatePlanLive() {
    if (page !== 'plan' || !wb.plan) return;
    const content = byId('contentPage');
    const p = wb.plan;
    for (const shot of p.shots) {
      const row = content.querySelector('[data-shot="' + CSS.escape(shot.id) + '"]');
      if (!row) continue;
      const media = row.querySelector('[data-live="media"]');
      const next = shotMedia(shot);
      if (media.dataset.sig !== next) { media.innerHTML = next; media.dataset.sig = next; }
      row.querySelector('[data-live="status"]').innerHTML = shotStatus(shot.image, 'image') + shotStatus(shot.video, 'video') + shotErrors(shot);
    }
    const progress = content.querySelector('[data-live="progress"]');
    if (progress) progress.textContent = t('wbProgress', { images: p.shots.filter((s) => s.imageAssetId).length, videos: p.shots.filter((s) => s.videoAssetId).length, shots: p.shots.length });
    const render = content.querySelector('[data-live="render"]');
    if (render) render.innerHTML = renderProgress(p.render);
    const final = content.querySelector('[data-live="final"]');
    const finalNext = finalHtml(p.finalAssetId && findAsset(p.finalAssetId));
    if (final && final.dataset.sig !== finalNext) { final.innerHTML = finalNext; final.dataset.sig = finalNext; }
    const save = content.querySelector('[data-live="save"]');
    if (save) save.textContent = wb.saveState;
    const stage = content.querySelector('[data-plan-field="stage"]');
    if (stage && stage !== document.activeElement && stage.value !== p.stage) stage.value = p.stage;
    for (const button of content.querySelectorAll('[data-action^="wb-pipe-"], [data-action="wb-plan-ai"]')) {
      const key = button.dataset.action + ':' + (button.dataset.id || '');
      const busy = wb.busy.has(key);
      if (busy !== button.classList.contains('is-busy')) { renderPage(); return; }
    }
    const compose = content.querySelector('[data-action="wb-pipe-compose"]');
    if (compose) compose.disabled = wb.busy.has('wb-pipe-compose:') || Boolean(p.render) || !p.shots.some((s) => s.imageAssetId || s.videoAssetId) || wb.data?.ffmpeg?.available === false;
  }
  function setSaveState(key) {
    wb.saveState = key ? t(key) : '';
    const el = document.querySelector('[data-live="save"]');
    if (el) el.textContent = wb.saveState;
  }
  function markPlan(fieldName) {
    wb.dirty.add(fieldName);
    wb.editSeq += 1;
    setSaveState('wbSaving');
    clearTimeout(wb.saveTimer);
    wb.saveTimer = setTimeout(() => { void flushPlan(); }, 700);
  }
  async function flushPlan() {
    clearTimeout(wb.saveTimer);
    if (!wb.plan || !wb.dirty.size || wb.saving) return;
    const p = wb.plan;
    const body = {};
    for (const key of wb.dirty) {
      if (key === 'shots') body.shots = p.shots.map((s) => ({ id: s.id, visual: s.visual, camera: s.camera, dialogue: s.dialogue, duration: s.duration }));
      else if (key === 'tags') body.tags = String(p.tagsText ?? '').split(/[\s,，]+/).map((s) => s.replace(/^#/, '')).filter(Boolean);
      else body[key] = p[key];
    }
    wb.dirty.clear();
    wb.saving = true;
    const seq = wb.editSeq;
    const planId = p.id;
    try {
      const saved = await api('/workbench/plans/' + asId(planId), { method: 'PATCH', body });
      if (wb.plan?.id === planId) {
        if (seq === wb.editSeq) mergePlan(saved, true);
        setSaveState(wb.dirty.size ? 'wbSaving' : 'wbSavedAt');
        if ('title' in body) renderTitle();
      }
      const card = records(wb.data?.plans).find((x) => x.id === planId);
      if (card) Object.assign(card, { title: saved.title, stage: saved.stage, platform: saved.platform });
    } catch (error) {
      for (const key of Object.keys(body)) wb.dirty.add(key);
      setSaveState('wbSaveFailed');
      showToast(error.message, true);
    } finally {
      wb.saving = false;
      if (wb.dirty.size) wb.saveTimer = setTimeout(() => { void flushPlan(); }, 900);
    }
  }
  /** 合并服务端返回的计划；保留本地正在编辑的文字。 */
  function mergePlan(next, includeText = false) {
    if (!wb.plan || next.id !== wb.plan.id) return;
    const local = wb.plan;
    const shotsSame = local.shots.length === next.shots.length && local.shots.every((s, i) => s.id === next.shots[i].id);
    if (includeText || (!wb.dirty.size && !wb.saving)) {
      const keepTags = local.tagsText;
      wb.plan = next;
      if (keepTags !== undefined && wb.dirty.has('tags')) wb.plan.tagsText = keepTags;
    } else {
      for (const key of ['finalAssetId', 'render', 'conversationId', 'platformInfo']) local[key] = next[key];
      if (!wb.dirty.has('stage')) local.stage = next.stage;
      if (shotsSame) next.shots.forEach((s, i) => {
        for (const key of ['image', 'video', 'imageAssetId', 'videoAssetId', 'imageTaskId', 'videoTaskId']) local.shots[i][key] = s[key];
      });
    }
    if (!shotsSame && !includeText) renderPage();
    else updatePlanLive();
  }
  async function savePlanNow(body) {
    await flushPlan();
    const saved = await api('/workbench/plans/' + asId(wb.plan.id), { method: 'PATCH', body });
    wb.plan = saved;
    renderPage();
    return saved;
  }
  function shotIndex(id) { return wb.plan.shots.findIndex((s) => s.id === id); }
  async function planAi(kind) {
    await flushPlan();
    const ref = modelRef('chat', wb.pipe.textModel);
    await withBusy('wb-plan-ai:' + kind, async () => {
      const result = await api('/workbench/plans/' + asId(wb.plan.id) + '/ai', { method: 'POST', body: { action: kind, ...ref, count: Math.max(4, wb.plan.shots.length || 6) } });
      if (kind === 'titles') wb.suggestions = result.suggestions;
      else wb.plan = result;
    });
    renderPage();
    renderTitle();
  }
  async function pipeGenerate(step, shotIds) {
    await flushPlan();
    const type = step === 'image' ? 'image' : 'video';
    const model = chooseModel(type, step === 'image' ? wb.pipe.imageModel : wb.pipe.videoModel);
    const ref = modelRef(type, model?.id);
    const useReference = wb.pipe.useReference !== false && model?.parameters?.reference !== false;
    const run = () => withBusy(shotIds ? 'wb-shot-' + step + ':' + shotIds[0] : 'wb-pipe-' + step + 's:', async () => {
      const result = await api('/workbench/plans/' + asId(wb.plan.id) + '/generate', { method: 'POST', body: {
        step, ...ref, parameters: pipelineParams(type, model), useReference, shotIds, overwrite: Boolean(shotIds), characterReference: wb.pipe.characterReference === true
      } });
      wb.plan = result.plan;
      if (result.queued || result.skipped) showToast(t('wbSubmitted', { count: result.queued, skipped: result.skipped }));
      if (result.errors?.length) showToast(t('wbSomeFailed', { count: result.errors.length, reason: result.errors[0].error }), true);
      await refresh();
      renderPage();
    });
    if (shotIds) {
      const shot = wb.plan.shots[shotIndex(shotIds[0])];
      if (!shot?.visual) return showToast(t('wbVisual'), true);
      if (!(step === 'image' ? shot.imageAssetId : shot.videoAssetId)) return run();
      showDialog(step === 'image' ? 'wbShotImage' : 'wbShotVideo', '<p>' + h('wbRegenerate') + '</p>', () => { closeDialog(); void run().catch((e) => showToast(e.message, true)); }, { confirm: step === 'image' ? 'wbShotImage' : 'wbShotVideo' });
      return;
    }
    const pending = wb.plan.shots.filter((s) => s.visual && !(step === 'image' ? s.imageAssetId : s.videoAssetId)).length;
    showDialog('wbPipeline', '<p>' + h(step === 'image' ? 'wbConfirmImages' : 'wbConfirmVideos', { count: pending }) + '</p>', () => { closeDialog(); void run().catch((e) => showToast(e.message, true)); }, { confirm: step === 'image' ? 'wbRenderAllImages' : 'wbRenderAllVideos' });
  }
  async function pipeCompose() {
    await flushPlan();
    const c = { size: wb.plan.platformInfo?.size || '9:16', fit: 'crop', captions: true, bgm: '', ...(wb.pipe.compose || {}) };
    await withBusy('wb-pipe-compose:', async () => {
      const render = await api('/workbench/plans/' + asId(wb.plan.id) + '/compose', { method: 'POST', body: {
        size: c.size, fit: c.fit, captions: { enabled: c.captions !== false }, bgm: c.bgm ? { assetId: c.bgm, volume: 0.5 } : undefined
      } });
      wb.plan.render = render;
      showToast(t('wbExportQueued'));
    });
  }
  async function planToCanvas(id) {
    await flushPlan();
    const p = wb.plan?.id === id ? wb.plan : await api('/workbench/plans/' + asId(id));
    const canvas = await api('/workbench/canvases', { method: 'POST', body: { title: p.title, projectId: p.projectId, planId: p.id } });
    const nodes = [{ id: uid(), type: 'note', x: -320, y: -260, w: 300, h: 170, color: 'yellow', planId: p.id, text: [p.title, p.topic, p.hook].filter(Boolean).join('\n\n') }];
    const edges = [];
    const concat = { id: uid(), type: 'concat', x: 900, y: 0, w: 280, h: 260, params: { size: p.platformInfo?.size || '9:16', fit: 'crop', imageSeconds: 3 } };
    const preview = { id: uid(), type: 'preview', x: 1240, y: 0, w: 300, h: 300, params: {} };
    p.shots.forEach((shot, i) => {
      const y = i * 330 - 160;
      const assetId = shot.videoAssetId || shot.imageAssetId;
      if (assetId) {
        const load = { id: uid(), type: 'load', title: (i + 1) + '. ' + shot.visual.slice(0, 18), shotId: shot.id, x: 0, y, w: 260, h: 280, params: { assetId } };
        nodes.push(load);
        edges.push({ id: uid(), from: load.id, fromPort: 'media', to: concat.id, toPort: 'clips' });
        return;
      }
      const text = { id: uid(), type: 'text', title: (i + 1) + '. ' + t('wbShotLabel'), x: -320, y, w: 280, h: 240, params: { text: [p.style && t('wbStyle') + '：' + p.style, shot.visual].filter(Boolean).join('\n') } };
      const gen = { id: uid(), type: 'image-gen', title: t('wbShotNo', { n: i + 1 }), shotId: shot.id, x: 20, y, w: 280, h: 300, params: {} };
      nodes.push(text, gen);
      edges.push({ id: uid(), from: text.id, fromPort: 'text', to: gen.id, toPort: 'prompt' }, { id: uid(), from: gen.id, fromPort: 'image', to: concat.id, toPort: 'clips' });
    });
    nodes.push(concat, preview);
    edges.push({ id: uid(), from: concat.id, fromPort: 'video', to: preview.id, toPort: 'value' });
    await api('/workbench/canvases/' + asId(canvas.id), { method: 'PUT', body: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } } });
    await WB.api.openCanvas(canvas.id, { fit: true });
  }

  Object.assign(actions, {
    'wb-film-style': (style) => { wb.film.style = wb.film.style === style ? '' : style; persist(); renderPage(); },
    'wb-film-cast': (cid) => {
      const set = new Set(records(wb.film.characterIds));
      if (set.has(cid)) set.delete(cid); else set.add(cid);
      wb.film.characterIds = [...set].slice(0, 6);
      persist();
      renderPage();
    },
    'wb-film-create': async () => {
      const idea = wb.film.idea.trim();
      if (!idea) return;
      const ref = modelRef('chat', wb.pipe.textModel);
      await withBusy('wb-film-create:', async () => {
        const plan = await api('/workbench/films', { method: 'POST', body: { ...ref, idea, platform: wb.film.platform, count: wb.film.count, seconds: wb.film.seconds, style: wb.film.style, projectId: wb.film.projectId, characterIds: records(wb.film.characterIds) } });
        wb.film.idea = '';
        persist();
        await loadData();
        wb.planId = plan.id;
        wb.plan = plan;
        wb.suggestions = null;
        selectPage('plan');
      });
    },
    'wb-pipe-voice': async () => {
      await flushPlan();
      await withBusy('wb-pipe-voice:', async () => {
        const result = await api('/workbench/plans/' + asId(wb.plan.id) + '/voice', { method: 'POST', body: {} });
        await refresh();
        mergePlan(result.plan);
        showToast(result.note);
        renderPage();
      });
    },
    'wb-voice-play': (id) => {
      const asset = findAsset(id);
      if (!asset) return;
      const player = new Audio(assetUrl(asset.url));
      void player.play().catch(() => showToast(t('wbVoicePlayFail'), true));
    },
    'settings-go': async (tab) => { settingsTab = tab; selectPage('settings'); await actions['settings-tab'](tab); },
    'wb-new-plan': () => newPlanDialog(),
    'wb-open-plan': (id) => openPlan(id),
    'wb-back-plans': () => selectPage(wb.plan?.origin === 'pipeline' ? 'film' : 'plans'),
    'wb-plan-ai': (kind) => planAi(kind),
    'wb-use-title': (i) => { wb.plan.title = wb.suggestions.titles[Number(i)]; markPlan('title'); renderPage(); renderTitle(); },
    'wb-use-description': () => { wb.plan.description = wb.suggestions.description; markPlan('description'); renderPage(); },
    'wb-use-tags': () => { wb.plan.tags = wb.suggestions.tags; wb.plan.tagsText = wb.suggestions.tags.map((x) => '#' + x).join(' '); markPlan('tags'); renderPage(); },
    'wb-shot-add': () => { wb.plan.shots.push({ id: uid(), visual: '', camera: '', dialogue: '', duration: 5, image: { status: 'none' }, video: { status: 'none' } }); markPlan('shots'); renderPage(); document.querySelector('.wb-shot:last-child textarea')?.focus(); },
    'wb-shot-remove': (id) => { wb.plan.shots.splice(shotIndex(id), 1); markPlan('shots'); renderPage(); },
    'wb-shot-up': (id) => { const i = shotIndex(id); if (i > 0) { const s = wb.plan.shots; [s[i - 1], s[i]] = [s[i], s[i - 1]]; markPlan('shots'); renderPage(); } },
    'wb-shot-down': (id) => { const i = shotIndex(id); const s = wb.plan.shots; if (i < s.length - 1) { [s[i + 1], s[i]] = [s[i], s[i + 1]]; markPlan('shots'); renderPage(); } },
    'wb-shot-image': (id) => pipeGenerate('image', [id]),
    'wb-shot-video': (id) => pipeGenerate('video', [id]),
    'wb-shot-pick': (id) => assetPicker(['image', 'video'], async (assetId) => {
      await flushPlan();
      const key = mediaType(findAsset(assetId)) === 'video' ? 'videoAssetId' : 'imageAssetId';
      await savePlanNow({ shots: wb.plan.shots.map((s) => ({ id: s.id, ...(s.id === id ? { [key]: assetId } : {}) })) });
    }),
    'wb-shot-chat': (id) => {
      const shot = wb.plan.shots[shotIndex(id)];
      const projectFor = wb.plan.projectId;
      void flushPlan();
      beginDraft({ project: projectFor });
      selectMode(shot.imageAssetId ? 'video' : 'image');
      setDraft([wb.plan.style && t('wbStyle') + '：' + wb.plan.style, shot.visual, shot.camera].filter(Boolean).join('\n'));
      if (shot.imageAssetId) appendAsset(shot.imageAssetId);
    },
    'wb-check-remove': (id) => { wb.plan.checklist = wb.plan.checklist.filter((c) => c.id !== id); markPlan('checklist'); renderPage(); },
    'wb-pipe-images': () => pipeGenerate('image'),
    'wb-pipe-videos': () => pipeGenerate('video'),
    'wb-pipe-compose': () => pipeCompose(),
    'wb-plan-canvas': (id) => planToCanvas(id),
    'wb-plan-delete': (id) => showDialog('wbDeletePlan', '<p>' + h('wbDeletePlanConfirm', { title: wb.plan?.title || '' }) + '</p>', async () => {
      clearTimeout(wb.saveTimer);
      wb.dirty.clear();
      await api('/workbench/plans/' + asId(id), { method: 'DELETE' });
      wb.plan = null;
      wb.planId = '';
      await loadData();
      selectPage('plans');
    }, { confirm: 'wbDeletePlan' })
  });

  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el.id === 'wbFilmIdea') {
      wb.film.idea = el.value;
      persist();
      const btn = document.querySelector('[data-action="wb-film-create"]');
      if (btn && !wb.busy.has('wb-film-create:')) btn.disabled = !el.value.trim();
    } else if (el.dataset.film === 'style') { wb.film.style = el.value; persist(); }
    else if (el.id === 'wbPlanQuery') {
      wb.planQuery = el.value;
      const board = document.querySelector('.wb-board');
      const tmp = document.createElement('div');
      tmp.innerHTML = renderPlans();
      if (board) board.replaceWith(tmp.querySelector('.wb-board'));
    } else if (el.dataset.planField && wb.plan) {
      const key = el.dataset.planField;
      if (el.tagName === 'SELECT' || el.type === 'date') return;
      if (key === 'tags') wb.plan.tagsText = el.value;
      else wb.plan[key] = el.value;
      markPlan(key);
      if (key === 'title') renderTitle();
    } else if (el.dataset.shotField && wb.plan) {
      const shot = wb.plan.shots[shotIndex(el.closest('[data-shot]').dataset.shot)];
      if (!shot) return;
      shot[el.dataset.shotField] = el.dataset.shotField === 'duration' ? Math.max(1, Math.min(60, Number(el.value) || 5)) : el.value;
      markPlan('shots');
    }
  });
  document.addEventListener('change', async (event) => {
    const el = event.target;
    try {
      if (el.dataset.film && el.dataset.film !== 'style') {
        wb.film[el.dataset.film] = ['count', 'seconds'].includes(el.dataset.film) ? Number(el.value) : el.dataset.film === 'characterReference' ? el.checked : el.value;
        persist();
      } else if (el.dataset.pipe) {
        wb.pipe[el.dataset.pipe] = el.type === 'checkbox' ? el.checked : el.value;
        persist();
        if (page === 'plan' && ['imageModel', 'videoModel'].includes(el.dataset.pipe)) renderPage();
      } else if (el.dataset.pipeParam) {
        const [kind, key] = el.dataset.pipeParam.split(':');
        const target = kind === 'image' ? wb.pipe.imageParams : wb.pipe.videoParams;
        if (el.value === '') delete target[key];
        else target[key] = el.value;
        persist();
      } else if (el.dataset.compose) {
        wb.pipe.compose = { ...(wb.pipe.compose || {}), [el.dataset.compose]: el.type === 'checkbox' ? el.checked : el.value };
        persist();
      } else if (el.id === 'wbPlanPlatform') {
        wb.planPlatform = el.value;
        renderPage();
      } else if (el.dataset.planField && wb.plan && (el.tagName === 'SELECT' || el.type === 'date')) {
        wb.plan[el.dataset.planField] = el.value;
        markPlan(el.dataset.planField);
        if (el.dataset.planField === 'platform') { await flushPlan(); renderPage(); }
      } else if (el.dataset.check && wb.plan) {
        const item = wb.plan.checklist.find((c) => c.id === el.dataset.check);
        if (item) { item.done = el.checked; markPlan('checklist'); }
      }
    } catch (error) { showToast(error.message, true); }
  });
  document.addEventListener('keydown', (event) => {
    if (event.target.id !== 'wbCheckAdd' || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const text = event.target.value.trim();
    if (!text || !wb.plan) return;
    wb.plan.checklist.push({ id: uid(), text, done: false });
    markPlan('checklist');
    renderPage();
    byId('wbCheckAdd')?.focus();
  });
  // 策划卡片在列之间拖动
  document.addEventListener('dragstart', (event) => {
    const card = event.target.closest?.('.wb-card[data-plan]');
    if (!card) return;
    event.dataTransfer.setData('text/x-ikun-plan', card.dataset.plan);
    event.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  document.addEventListener('dragend', (event) => event.target.closest?.('.wb-card')?.classList.remove('dragging'));
  document.addEventListener('dragover', (event) => {
    const column = event.target.closest?.('[data-drop-stage]');
    if (column && [...event.dataTransfer.types].includes('text/x-ikun-plan')) { event.preventDefault(); column.classList.add('drop'); }
  });
  document.addEventListener('dragleave', (event) => {
    const column = event.target.closest?.('[data-drop-stage]');
    if (column && !column.contains(event.relatedTarget)) column.classList.remove('drop');
  });
  document.addEventListener('drop', async (event) => {
    const column = event.target.closest?.('[data-drop-stage]');
    const id = event.dataTransfer?.getData('text/x-ikun-plan');
    if (!column || !id) return;
    event.preventDefault();
    event.stopPropagation();
    column.classList.remove('drop');
    const stage = column.dataset.dropStage;
    const card = records(wb.data?.plans).find((p) => p.id === id);
    if (!card || card.stage === stage) return;
    card.stage = stage;
    renderPage();
    try { await api('/workbench/plans/' + asId(id), { method: 'PATCH', body: { stage } }); } catch (error) { showToast(error.message, true); await loadData(); renderPage(); }
  }, true);

  // ---------- 注册页面 ----------
  Object.assign(WB.views, { film: renderFilm, plans: renderPlans, plan: renderPlanDetail });
  Object.assign(WB.titles, {
    film: () => ({ title: t('wbFilm') }),
    plans: () => ({ title: t('wbPlans') }),
    plan: () => ({ section: t(wb.plan?.origin === 'pipeline' ? 'wbFilm' : 'wbPlans'), back: 'wb-back-plans', title: wb.plan?.title || t('wbUntitledPlan') })
  });
  WB.soft.plan = updatePlanLive;
  const reloadList = async () => {
    const before = JSON.stringify(wb.data?.plans);
    await loadData();
    if (['film', 'plans'].includes(page) && JSON.stringify(wb.data?.plans) !== before && !isTyping()) renderPage();
  };
  Object.assign(WB.enters, { film: reloadList, plans: reloadList, plan: async () => { await loadData(); updatePlanLive(); } });
  WB.leaves.plan = () => { void flushPlan(); };
  WB.polls.film = reloadList;
  WB.polls.plans = reloadList;
  WB.polls.plan = async () => {
    if (!wb.plan) return;
    const active = wb.plan.render || wb.plan.shots.some((s) => [s.image?.status, s.video?.status].some((x) => busyStatuses.has(x)));
    if (!active) return;
    const next = await api('/workbench/plans/' + asId(wb.plan.id));
    if (next.shots.some((s) => (s.imageAssetId && !findAsset(s.imageAssetId)) || (s.videoAssetId && !findAsset(s.videoAssetId))) || (next.finalAssetId && !findAsset(next.finalAssetId))) await refresh();
    mergePlan(next);
  };
  Object.assign(WB.api, { openPlan, flushPlan });
})();
