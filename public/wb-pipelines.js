'use strict';
// 自动流水线（AI 短片页）与「配音与字幕」设置。
(() => {
  Object.assign(IKUN_I18N, {
    // 流水线
    plTitle: ['自动流水线', 'Pipelines'],
    plGuide: ['选一个模板，用上面写的创意一键跑完：脚本分镜、出图、出视频、配音、合成。带 ✋ 的阶段跑完会停下来等你检查，可以先去策划板改分镜或重做某个镜头，再点「继续」。模板在 config/pipelines 里，可以自己改或复制一份新的。', 'Pick a template to run your idea end to end: script, images, video, voice-over and final cut. Stages marked ✋ pause for review; edit the plan or redo shots, then continue. Templates live in config/pipelines.'],
    plRun: ['用这个流水线', 'Run this pipeline'], plRuns: ['运行记录', 'Runs'], plNoRuns: ['还没有运行过流水线。', 'No pipeline runs yet.'],
    plNeedIdea: ['先在上面写一句创意', 'Write an idea above first'],
    plConfirmTitle: ['开始运行「{name}」', 'Run “{name}”'],
    plConfirmIdea: ['创意：{idea}', 'Idea: {idea}'], plConfirmShots: ['{shots} 个镜头 · {platform}', '{shots} shots · {platform}'],
    plEstimate: ['预估费用：{amount} {currency}', 'Estimated cost: {amount} {currency}'], plEstimateUnknown: ['还没有设置单价，无法预估费用（可以在「设置 → 预算与费用」里添加）', 'No prices set, so the cost can’t be estimated (add prices in Settings → Budget)'],
    plEstimatePartial: ['未计入：{stages}', 'Not counted: {stages}'],
    plStart: ['开始运行', 'Start'], plContinue: ['检查完了，继续', 'Continue'], plRerun: ['重跑这个阶段', 'Rerun stage'], plRedoAll: ['全部重新生成', 'Regenerate all'],
    plCancel: ['取消运行', 'Cancel run'], plRemove: ['删除记录', 'Delete run'], plOpenPlan: ['打开策划', 'Open plan'], plOpenFinal: ['看成片', 'Watch'],
    plFolder: ['打开模板文件夹', 'Open templates folder'],
    plStatus_running: ['进行中', 'Running'], plStatus_waiting: ['等你确认', 'Waiting for you'], plStatus_completed: ['已完成', 'Completed'], plStatus_failed: ['失败', 'Failed'], plStatus_cancelled: ['已取消', 'Cancelled'],
    plStage_pending: ['未开始', 'Pending'], plStage_running: ['进行中', 'Running'], plStage_done: ['完成', 'Done'], plStage_failed: ['失败', 'Failed'], plStage_skipped: ['跳过', 'Skipped'], plStage_cancelled: ['已取消', 'Cancelled'],
    plCheckpoint: ['完成后停下来等确认', 'Pauses for review'], plOptional: ['可跳过', 'Optional'],
    plTemplateErrors: ['有模板没能读取：{list}', 'Some templates could not be read: {list}'],
    plStarted: ['流水线已开始', 'Pipeline started'],
    // 策划详情里的配音
    wbVoiceAll: ['生成配音', 'Generate voice-over'], wbVoiceHint: ['按每个镜头的台词生成配音：{done} / {total}', 'Voice-over from each shot’s line: {done} / {total}'],
    wbVoiceSettings: ['配音设置', 'Voice settings'], wbVoiceReady: ['配音', 'Voice'], wbVoicePlay: ['试听配音', 'Play voice-over'], wbVoicePlayFail: ['没能播放这段配音', 'Couldn’t play this clip'],
    // 设置：配音与字幕
    audio: ['配音与字幕', 'Voice & captions'],
    auGuide: ['配音用 OpenAI 风格的 /audio/speech 接口，语音识别用 /audio/transcriptions。可以选「模型接入」里的 OpenAI、OpenAI 兼容服务或自建网关。设置保存在 config/audio.json。', 'Voice-over uses an OpenAI-style /audio/speech endpoint and captions use /audio/transcriptions, through any OpenAI, OpenAI-compatible or gateway connection. Saved in config/audio.json.'],
    auTts: ['配音（文字转语音）', 'Voice-over (text to speech)'], auAsr: ['语音识别字幕', 'Speech to captions'],
    auConnection: ['用哪个连接', 'Connection'], auDefaultConn: ['默认对话连接', 'Default chat connection'], auNotOpenAi: ['（不是 OpenAI 风格接口）', ' (not OpenAI-style)'],
    auModel: ['模型', 'Model'], auModelHint: ['例如 tts-1、gpt-4o-mini-tts，硅基流动用 FunAudioLLM/CosyVoice2-0.5B', 'e.g. tts-1, gpt-4o-mini-tts, or FunAudioLLM/CosyVoice2-0.5B on SiliconFlow'],
    auVoice: ['音色', 'Voice'], auVoiceHint: ['OpenAI：alloy、nova 等；CosyVoice：FunAudioLLM/CosyVoice2-0.5B:alex 这种写法', 'OpenAI: alloy, nova… CosyVoice: FunAudioLLM/CosyVoice2-0.5B:alex'],
    auSpeed: ['语速', 'Speed'], auStyle: ['语气说明', 'Delivery'], auStyleHint: ['只对 gpt-4o 系列配音模型生效，例如「温柔、像讲故事」', 'gpt-4o voice models only, e.g. “warm, storytelling”'],
    auTry: ['试听', 'Preview'], auTryText: ['你好，这是一段配音试听。', 'Hello, this is a voice-over preview.'],
    auAsrModel: ['识别模型', 'Model'], auAsrModelHint: ['一般是 whisper-1；自建网关按它路由的名字填', 'Usually whisper-1; for a gateway use its route name'],
    auLanguage: ['语言', 'Language'], auLanguageHint: ['zh、en 等，留空自动判断', 'zh, en… blank to auto-detect'],
    auSaved: ['已保存', 'Saved'],
    // 角色与风格库
    libCast: ['角色', 'Cast'], libManage: ['管理角色与风格', 'Manage cast & styles'], libAddFirst: ['添加固定角色，让每个镜头里的人物长得一样', 'Add a recurring character so they look the same in every shot'],
    libUseReference: ['生图时用角色参考图', 'Use character reference images'],
    libTitle: ['角色与风格库', 'Cast & styles'], libGuide: ['角色：写清楚长相、发型、服装、体型，生成每个镜头时会自动带上，配一张参考图更稳。风格：一段画风描述，在 AI 短片页可以一键选用。', 'Characters: describe face, hair, outfit and build; it is added to every shot (a reference image helps). Styles: a reusable look you can pick on the AI short film page.'],
    libNew: ['新建', 'New'], libKind_character: ['角色', 'Character'], libKind_style: ['风格', 'Style'], libName: ['名字', 'Name'],
    libDescCharacter: ['外观描述', 'Appearance'], libDescStyle: ['风格描述', 'Look'], libDescPlaceholder: ['例如：二十岁女生，齐肩黑色短发，圆框眼镜，米色风衣，个子不高', 'e.g. woman in her twenties, black bob, round glasses, beige trench coat'],
    libReference: ['参考图', 'Reference image'], libNoReference: ['不用参考图', 'No reference'], libEmpty: ['还没有角色或风格。', 'No characters or styles yet.'],
    libEdit: ['编辑', 'Edit'], libRemove: ['删除', 'Delete'], libRemoveConfirm: ['删除「{name}」？用到它的策划会去掉这个角色。', 'Delete “{name}”? Plans using it will drop this character.'], libSaved: ['已保存', 'Saved']
  });

  const pl = { data: null, loading: false, estimating: false, error: '' };
  const ACTIVE = new Set(['running', 'waiting']);
  async function loadPipelines(render = true) {
    if (pl.loading) return;
    pl.loading = true;
    const hadError = pl.error;
    try { pl.data = await api('/pipelines'); pl.error = ''; } catch (error) { pl.error = error.message || 'HTTP'; }
    finally { pl.loading = false; }
    // 失败时只在第一次失败时重画，避免「渲染 → 请求 → 失败 → 渲染」的死循环
    if (render && page === 'film' && !isTyping() && !(pl.error && hadError)) renderPage();
  }

  function stageChip(stage, current) {
    return '<li class="pl-stage pl-' + esc(stage.status || 'pending') + (current ? ' current' : '') + '" title="' + esc((stage.note || stage.error || t('plStage_' + (stage.status || 'pending')))) + '">' +
      '<span class="pl-dot" aria-hidden="true"></span><span>' + esc(stage.name) + (stage.checkpoint ? ' ✋' : '') + '</span></li>';
  }
  function templateCard(tpl) {
    return '<article class="pl-template"><div><strong>' + esc(tpl.name) + '</strong><p class="hint">' + esc(tpl.description) + '</p></div>' +
      '<ol class="pl-stages" aria-label="' + esc(tpl.name) + '">' + tpl.stages.map((s) => stageChip({ ...s, status: 'pending' }, false)).join('') + '</ol>' +
      '<div class="button-row">' + action('plRun', 'pl-run', tpl.id, { variant: 'micro primary', iconName: 'spark' }) + '</div></article>';
  }
  function runCard(run) {
    const stage = run.stages[run.stageIndex] || {};
    const final = run.finalAssetId && findAsset(run.finalAssetId);
    const msg = stage.error ? '<p class="row-error">' + esc(stage.error) + '</p>' : stage.note ? '<p class="hint">' + esc(stage.name + '：' + stage.note) + '</p>' : '';
    const buttons = [
      run.status === 'waiting' ? action('plContinue', 'pl-continue', run.id, { variant: 'micro primary' }) : '',
      ['failed', 'waiting'].includes(run.status) ? action('plRerun', 'pl-rerun', run.id) : '',
      run.status === 'waiting' && ['image', 'video'].includes(stage.type) ? action('plRedoAll', 'pl-redo', run.id) : '',
      run.planId ? action('plOpenPlan', 'wb-open-plan', run.planId) : '',
      final ? action('plOpenFinal', 'preview-asset', run.finalAssetId, { iconName: 'film' }) : '',
      ACTIVE.has(run.status) ? action('plCancel', 'pl-cancel', run.id) : action('plRemove', 'pl-remove', run.id, { variant: 'micro danger' })
    ].join('');
    return '<article class="pl-run pl-run-' + esc(run.status) + '"><div class="pl-run-head"><strong>' + esc(run.name) + '</strong><span class="status ' + (run.status === 'completed' ? 'completed' : ['failed', 'cancelled'].includes(run.status) ? 'failed' : run.status === 'waiting' ? 'waitingApproval' : 'running') + '">' + h('plStatus_' + run.status) + '</span>' +
      '<span class="hint pl-idea">' + esc(run.idea) + '</span></div>' +
      '<ol class="pl-stages">' + run.stages.map((s, i) => stageChip(s, i === run.stageIndex && ACTIVE.has(run.status))).join('') + '</ol>' + msg +
      '<div class="button-row">' + buttons + '</div></article>';
  }
  function pipelinesSection() {
    if (!pl.data) {
      if (pl.error) return '<section class="pl-section"><h3 class="wb-subhead">' + h('plTitle') + '</h3><p class="row-error">' + esc(pl.error) + '</p>' + action('stRetry', 'pl-retry', '') + '</section>';
      if (!pl.loading) void loadPipelines();
      return '';
    }
    const { templates, runs, errors } = pl.data;
    return '<section class="pl-section"><div class="pl-head"><h3 class="wb-subhead">' + h('plTitle') + '</h3>' + action('plFolder', 'st-open-folder', 'pipelines', { iconName: 'folder' }) + '</div>' +
      '<p class="hint">' + h('plGuide') + '</p>' + (errors?.length ? '<p class="row-error">' + h('plTemplateErrors', { list: errors.map((e) => e.file + '：' + e.error).join('；') }) + '</p>' : '') +
      '<div class="pl-templates">' + templates.map(templateCard).join('') + '</div>' +
      (runs.length ? '<h3 class="wb-subhead">' + h('plRuns') + '</h3><div class="pl-runs">' + runs.slice(0, 12).map(runCard).join('') + '</div>' : '') + '</section>';
  }

  // 把流水线插进 AI 短片页：放在「我的短片」上面，替换原来的手动步骤说明
  const baseFilm = WB.views.film;
  WB.views.film = () => {
    const html = baseFilm();
    const at = html.indexOf('<ol class="wb-steps"');
    return at < 0 ? html + pipelinesSection() : html.slice(0, at) + pipelinesSection() + html.slice(html.indexOf('</ol>', at) + 5);
  };
  const baseEnter = WB.enters.film;
  WB.enters.film = async () => { pl.error = ''; await Promise.all([baseEnter?.(), loadPipelines(false)]); if (page === 'film' && !isTyping()) renderPage(); };
  const basePoll = WB.polls.film;
  WB.polls.film = async () => {
    await basePoll?.();
    if (!pl.data || !pl.data.runs.some((run) => ACTIVE.has(run.status))) return;
    const before = JSON.stringify(pl.data.runs);
    await loadPipelines(false);
    if (JSON.stringify(pl.data.runs) !== before && page === 'film' && !isTyping()) { await refresh(); renderPage(); }
  };

  const picked = (type, id) => { try { const m = chooseModel(type, id); return m && m.configured !== false ? { connectionId: m.connectionId, model: m.model } : undefined; } catch { return undefined; } };
  async function runDialog(id) {
    const tpl = pl.data?.templates.find((x) => x.id === id);
    if (!tpl) return;
    const f = wb.film;
    if (!f.idea.trim()) return showToast(t('plNeedIdea'), true);
    const body = { templateId: tpl.id, idea: f.idea.trim(), platform: f.platform, shots: f.count, seconds: f.seconds, style: f.style, projectId: f.projectId,
      text: picked('chat', wb.pipe.textModel), image: picked('image', wb.pipe.imageModel), video: picked('video', wb.pipe.videoModel),
      characterIds: records(f.characterIds), characterReference: f.characterReference === true };
    let estimate = null;
    try { estimate = await api('/pipelines/estimate', { method: 'POST', body: { templateId: tpl.id, shots: f.count, image: body.image, video: body.video } }); } catch {}
    const cost = estimate?.total != null
      ? '<p><strong>' + h('plEstimate', { amount: estimate.total, currency: estimate.currency }) + '</strong></p>' + (estimate.stages.some((s) => s.amount == null && ['image', 'video'].includes(tpl.stages.find((x) => x.id === s.id)?.type)) ? '<p class="hint">' + h('plEstimatePartial', { stages: estimate.stages.filter((s) => s.amount == null && ['image', 'video'].includes(tpl.stages.find((x) => x.id === s.id)?.type)).map((s) => s.name).join('、') }) + '</p>' : '')
      : '<p class="hint">' + h('plEstimateUnknown') + '</p>';
    showDialog(t('plConfirmTitle', { name: tpl.name }), '<p>' + h('plConfirmIdea', { idea: body.idea }) + '</p><p class="hint">' + h('plConfirmShots', { shots: body.shots, platform: t('platform_' + body.platform) }) + '</p>' +
      '<ol class="pl-stages">' + tpl.stages.map((s) => stageChip({ ...s, status: 'pending' }, false)).join('') + '</ol>' + cost, async () => {
      pl.data = null;
      await api('/pipelines/runs', { method: 'POST', body });
      wb.film.idea = '';
      persist();
      showToast(t('plStarted'));
      await loadPipelines();
    }, { confirm: 'plStart', rawTitle: true });
  }
  const runAction = (path, body = {}) => async (id) => {
    try { await api('/pipelines/runs/' + asId(id) + path, { method: path ? 'POST' : 'DELETE', body: path ? body : undefined }); }
    catch (error) { showToast(error.message, true); }
    await loadPipelines();
  };
  Object.assign(actions, {
    'pl-retry': () => { pl.error = ''; return loadPipelines(); },
    'pl-run': runDialog,
    'pl-continue': runAction('/continue'),
    'pl-rerun': runAction('/rerun'),
    'pl-redo': runAction('/rerun', { overwrite: true }),
    'pl-cancel': runAction('/cancel'),
    'pl-remove': runAction('')
  });

  // ---------- 角色与风格库 ----------
  function libraryDialog() {
    const list = records(wb.data?.library);
    const row = (item) => {
      const ref = item.referenceAssetId && findAsset(item.referenceAssetId);
      return '<div class="list-row lib-row">' + (ref ? '<img src="' + esc(assetUrl(ref.url)) + '" alt="" class="lib-face">' : '<span class="lib-face lib-face--empty">' + icon(item.kind === 'style' ? 'spark' : 'agent') + '</span>') +
        '<div><strong>' + esc(item.name) + '</strong> <span class="wb-badge">' + h('libKind_' + item.kind) + '</span><p class="hint">' + esc(item.description) + '</p></div>' +
        '<div class="button-row">' + action('libEdit', 'lib-edit', item.id) + action('libRemove', 'lib-remove', item.id, { variant: 'micro danger' }) + '</div></div>';
    };
    showDialog('libTitle', '<p class="hint">' + h('libGuide') + '</p>' + (list.length ? '<div class="list-table">' + list.map(row).join('') + '</div>' : '<p class="empty-state">' + h('libEmpty') + '</p>') +
      '<div class="button-row">' + action('libNew', 'lib-edit', '', { variant: 'micro primary', iconName: 'plus' }) + '</div>', null, { confirm: 'close' });
    byId('dialog').classList.add('wide');
  }
  function libraryEditor(id) {
    const item = records(wb.data?.library).find((x) => x.id === id) || { kind: 'character', name: '', description: '', referenceAssetId: '' };
    const images = summary.assets.filter((a) => mediaType(a) === 'image').slice(0, 300);
    showDialog(id ? 'libEdit' : 'libNew', '<label class="field"><span>' + h('libKind_character') + ' / ' + h('libKind_style') + '</span><select name="kind">' +
      ['character', 'style'].map((k) => '<option value="' + k + '"' + (item.kind === k ? ' selected' : '') + '>' + h('libKind_' + k) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>' + h('libName') + '</span><input name="name" required maxlength="40" value="' + esc(item.name) + '" autofocus></label>' +
      '<label class="field"><span>' + h('libDescCharacter') + '</span><textarea name="description" rows="4" required maxlength="1200" placeholder="' + h('libDescPlaceholder') + '">' + esc(item.description) + '</textarea></label>' +
      '<label class="field"><span>' + h('libReference') + '</span><select name="referenceAssetId"><option value="">' + h('libNoReference') + '</option>' +
      images.map((a) => '<option value="' + esc(a.id) + '"' + (a.id === item.referenceAssetId ? ' selected' : '') + '>' + esc(a.name || a.id) + '</option>').join('') + '</select></label>', async (data) => {
      await api('/workbench/library', { method: 'PUT', body: { id: id || undefined, kind: data.get('kind'), name: data.get('name'), description: data.get('description'), referenceAssetId: data.get('referenceAssetId') } });
      await loadData();
      showToast(t('libSaved'));
      if (['film', 'plan'].includes(page)) renderPage();
      setTimeout(libraryDialog, 0);
    });
  }
  Object.assign(actions, {
    'lib-manage': async () => { await loadData(); libraryDialog(); },
    'lib-edit': (id) => libraryEditor(id),
    'lib-remove': (id) => {
      const item = records(wb.data?.library).find((x) => x.id === id);
      if (!item) return;
      showDialog('libRemove', '<p>' + h('libRemoveConfirm', { name: item.name }) + '</p>', async () => {
        await api('/workbench/library/' + asId(id), { method: 'DELETE' });
        wb.film.characterIds = records(wb.film.characterIds).filter((x) => x !== id);
        persist();
        await loadData();
        if (page === 'film') renderPage();
        setTimeout(libraryDialog, 0);
      }, { confirm: 'libRemove' });
    }
  });

  // ---------- 设置：配音与字幕 ----------
  const au = { data: null, loading: false, error: '' };
  async function loadAudio() {
    if (au.loading) return;
    au.loading = true;
    try { au.data = await api('/audio'); au.error = ''; } catch (error) { au.error = error.message || 'HTTP'; } finally { au.loading = false; }
    if (page === 'settings' && settingsTab === 'audio') renderPage();
  }
  function audioSection() {
    const ui = globalThis.ikunSettings?.ui;
    if (!ui) return '';
    if (!au.data) {
      if (au.error) return '<p class="row-error">' + esc(au.error) + '</p>' + action('stRetry', 'au-retry', '');
      if (!au.loading) void loadAudio();
      return '<p class="hint">' + h('budgetLoading') + '</p>';
    }
    const { row, card } = ui;
    const s = au.data.settings;
    const conns = (kind, value) => '<select data-audio="' + kind + '.connectionId"><option value="">' + h('auDefaultConn') + '</option>' +
      au.data.connections.map((c) => '<option value="' + esc(c.id) + '"' + (c.id === value ? ' selected' : '') + (c.usable ? '' : ' disabled') + '>' + esc(c.name) + (c.usable ? '' : t('auNotOpenAi')) + '</option>').join('') + '</select>';
    const input = (path, value, attrs = '') => '<input data-audio="' + path + '" value="' + esc(value) + '"' + attrs + ' spellcheck="false">';
    return card('auTts', row('auConnection', '', conns('tts', s.tts.connectionId)) +
        row('auModel', 'auModelHint', input('tts.model', s.tts.model, ' list="auTtsModels" placeholder="tts-1"')) +
        row('auVoice', 'auVoiceHint', input('tts.voice', s.tts.voice, ' list="auVoices"')) +
        row('auSpeed', '', '<input type="number" min="0.25" max="4" step="0.05" data-audio="tts.speed" value="' + esc(s.tts.speed) + '" class="bg-num">') +
        row('auStyle', 'auStyleHint', input('tts.instructions', s.tts.instructions, ' maxlength="1000"')) +
        row('auTry', '', action('auTry', 'au-try', '', { iconName: 'music' })), 'auGuide') +
      card('auAsr', row('auConnection', '', conns('asr', s.asr.connectionId)) +
        row('auAsrModel', 'auAsrModelHint', input('asr.model', s.asr.model, ' placeholder="whisper-1"')) +
        row('auLanguage', 'auLanguageHint', input('asr.language', s.asr.language, ' maxlength="12" class="bg-num"'))) +
      '<datalist id="auTtsModels"><option value="tts-1"><option value="tts-1-hd"><option value="gpt-4o-mini-tts"><option value="FunAudioLLM/CosyVoice2-0.5B"><option value="fishaudio/fish-speech-1.5"></datalist>' +
      '<datalist id="auVoices">' + au.data.voices.map((v) => '<option value="' + esc(v) + '">').join('') + '<option value="FunAudioLLM/CosyVoice2-0.5B:alex"><option value="FunAudioLLM/CosyVoice2-0.5B:anna"></datalist>';
  }
  document.addEventListener('change', async (event) => {
    const path = event.target.dataset?.audio;
    if (!path) return;
    const [group, key] = path.split('.');
    const value = key === 'speed' ? Number(event.target.value || 1) : event.target.value.trim();
    try { au.data = { ...au.data, ...(await api('/audio', { method: 'PUT', body: { [group]: { [key]: value } } })) }; showToast(t('auSaved')); }
    catch (error) { showToast(error.message, true); }
  });
  actions['au-retry'] = () => { au.error = ''; return loadAudio(); };
  actions['au-try'] = async () => {
    try {
      const asset = await api('/audio/speech', { method: 'POST', body: { text: t('auTryText'), name: t('auTry') } });
      await refresh();
      const player = new Audio(assetUrl(asset.url));
      await player.play();
    } catch (error) { showToast(error.message, true); }
  };

  const previousTab = actions['settings-tab'];
  actions['settings-tab'] = async (id) => { await previousTab(id); if (id === 'audio') { au.error = ''; await loadAudio(); } };
  if (globalThis.ikunSettings?.sections) globalThis.ikunSettings.sections.audio = audioSection;

  // ---------- 后台版本检查：界面已经更新、后台还是旧进程时提示，而不是让新功能反复报错 ----------
  Object.assign(IKUN_I18N, {
    staleTitle: ['后台程序还是旧版本', 'The background service is outdated'],
    staleText: ['界面是 {ui}，后台还是 {api}，新功能会用不了。请在托盘图标上右键选「退出」，再重新打开工作台。如果还是这样，用项目文件夹里的「IKUN Studio.exe」打开，它会自动关掉旧的后台。', 'The interface is {ui} but the service is still {api}, so new features won’t work. Quit from the tray icon and open the app again. If that doesn’t help, open “IKUN Studio.exe” in the project folder; it closes the old service.'],
    staleReload: ['重新连接', 'Reconnect']
  });
  async function checkBackend() {
    const ui = document.querySelector('meta[name="ikun-version"]')?.content;
    if (!ui) return;
    let health;
    try { health = await (await fetch('/api/health', { cache: 'no-store' })).json(); } catch { return; }
    const stale = health?.version && health.version !== ui;
    let banner = byId('staleBanner');
    if (!stale) { banner?.remove(); return; }
    // 后台已经换成新版本、只是这个页面还是旧的：直接刷新页面（一分钟内最多一次），不用用户手动处理
    try {
      const page = await (await fetch('/', { cache: 'no-store' })).text();
      const served = /<meta name="ikun-version" content="([^"]+)"/.exec(page)?.[1];
      const last = Number(sessionStorage.getItem('ikun.reloadedAt') || 0);
      if (served && served === health.version && Date.now() - last > 60000) {
        sessionStorage.setItem('ikun.reloadedAt', String(Date.now()));
        location.reload();
        return;
      }
    } catch { /* 读不到页面时按旧逻辑提示 */ }
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'staleBanner';
      banner.className = 'stale-banner';
      banner.setAttribute('role', 'alert');
      document.body.append(banner);
    }
    banner.innerHTML = '<strong>' + h('staleTitle') + '</strong><span>' + h('staleText', { ui, api: health.version }) + '</span><button type="button" class="button micro" onclick="location.reload()">' + h('staleReload') + '</button>';
  }
  void checkBackend();
  // 平时每 30 秒查一次；提示还在时每 10 秒查一次，后台换好后提示自动消失
  setInterval(() => { if (byId('staleBanner') || Date.now() % 30000 < 10000) void checkBackend(); }, 10000);
})();
