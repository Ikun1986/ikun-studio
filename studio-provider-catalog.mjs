const MAX_CATALOG_MODELS = 300;

export const modelCapabilityKeys = Object.freeze(['vision', 'tools', 'streaming', 'reasoning', 'structuredOutput']);

const modalityNames = new Set(['text', 'image', 'video', 'audio', 'file', 'pdf', 'embedding', '3d']);
const knownKinds = new Map([
  ['llm', 'text'], ['vlm', 'text'], ['chat', 'text'], ['chatcompletion', 'text'],
  ['chatcompletions', 'text'], ['conversation', 'text'], ['textgeneration', 'text'],
  ['text2text', 'text'], ['texttotext', 'text'], ['text', 'text'],
  ['imagegeneration', 'image'], ['text2image', 'image'], ['texttoimage', 'image'],
  ['image2image', 'image'], ['imagetoimage', 'image'], ['imageediting', 'image'], ['image', 'image'],
  ['videogeneration', 'video'], ['text2video', 'video'], ['texttovideo', 'video'],
  ['image2video', 'video'], ['imagetovideo', 'video'], ['video2video', 'video'], ['video', 'video'],
  ['embedding', 'other'], ['embeddings', 'other'], ['rerank', 'other'], ['reranker', 'other'],
  ['moderation', 'other'], ['audio', 'other'], ['audiogeneration', 'other'], ['speech', 'other'],
  ['asr', 'other'], ['tts', 'other'], ['3dgeneration', 'other']
]);

function catalogObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function catalogToken(value) {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
}

function catalogString(value, limit = 256) {
  if (typeof value !== 'string') return undefined;
  const safe = value.trim();
  return safe && safe.length <= limit && !/[\x00-\x1f\x7f]/.test(safe) ? safe : undefined;
}

function catalogList(...values) {
  for (const value of values) {
    if (!Array.isArray(value)) continue;
    const items = value.map(item => catalogString(item, 32)?.toLowerCase()).filter(item => modalityNames.has(item));
    if (items.length) return [...new Set(items)];
  }
  return [];
}

function catalogFlag(...values) {
  return values.find(value => typeof value === 'boolean');
}

function catalogCount(...values) {
  return values.find(value => Number.isSafeInteger(value) && value > 0);
}

function catalogTags(...values) {
  return new Set(values.flatMap(value => {
    if (Array.isArray(value)) return value.map(catalogToken);
    return typeof value === 'string' ? value.split(/[,\s]+/).map(catalogToken) : [];
  }).filter(Boolean));
}

function anyTag(tags, names) {
  return names.some(name => tags.has(name)) ? true : undefined;
}

function catalogKind(row, tags) {
  const category = [row.domain, row.type, row.model_type].map(item => knownKinds.get(catalogToken(item))).find(Boolean);
  if (category) return category;
  if (tags.has('tg')) return 'text';
  if (tags.has('ig') && !tags.has('vg')) return 'image';
  if (tags.has('vg') && !tags.has('ig')) return 'video';
  if (tags.has('asr') || tags.has('tts') || tags.has('me') || tags.has('tr')) return 'other';
  return undefined;
}

function catalogSelectable(row, kind, category, outputModalities, preset) {
  if (['offline', 'shutdown', 'disabled', 'deprecated'].includes(catalogToken(row.status))) return false;
  const wanted = kind === 'chat' ? 'text' : kind;
  if (!['text', 'image', 'video'].includes(wanted)) return true;
  if (category && category !== wanted) return false;
  if (outputModalities.length && !outputModalities.includes(wanted)) return false;
  if (wanted === 'text' && Array.isArray(row.supportedGenerationMethods) &&
      row.supportedGenerationMethods.length &&
      !row.supportedGenerationMethods.some(method => ['generatecontent', 'generatetext'].includes(catalogToken(method)))) {
    return false;
  }
  if (wanted === 'text' && /qianfan|baidu/.test(preset || '') && Array.isArray(row.endpoints) &&
      row.endpoints.length && !row.endpoints.some(endpoint => typeof endpoint === 'string' && /\/chat\/completions\/?$/.test(endpoint))) {
    return false;
  }
  return true;
}

function catalogStructured(options) {
  const settings = catalogObject(options);
  if (settings.json_object === true || settings.json_schema === true) return true;
  return settings.json_object === false && settings.json_schema === false ? false : undefined;
}

function normalizeCatalogRow(value, { kind, preset }) {
  const row = typeof value === 'string' ? { id: value } : catalogObject(value);
  const rawId = catalogString(row.id) || catalogString(row.model) || catalogString(row.name);
  if (!rawId) return null;
  const id = ['gemini', 'omni'].includes(preset) ? rawId.replace(/^models\//, '') : rawId;
  if (!id) return null;
  const name = catalogString(row.displayName) || catalogString(row.display_name) ||
    catalogString(row.model_name) || catalogString(row.name) || id;
  const modality = catalogObject(row.modalities);
  const architecture = catalogObject(row.architecture);
  const inference = catalogObject(row.inference_metadata);
  const inputModalities = catalogList(row.input_modalities, row.inputModalities, modality.input_modalities,
    architecture.input_modalities, inference.request_modality);
  const outputModalities = catalogList(row.output_modalities, row.outputModalities, modality.output_modalities,
    architecture.output_modalities, inference.response_modality);
  const caps = catalogObject(row.capabilities);
  const features = catalogObject(row.features);
  const effort = catalogObject(row.effort);
  const tags = catalogTags(row.capabilities, row.features, row.supported_parameters);
  const vision = catalogFlag(row.supports_image_in, row.supports_image_input, row.supports_vision, caps.vision,
    caps.image_input, features.vision, inputModalities.length ? inputModalities.includes('image') : undefined,
    anyTag(tags, ['vision', 'imageinput', 'visualunderstanding', 'vu']));
  const tools = catalogFlag(row.supports_tools, row.supports_tool_calling, row.supports_function_calling,
    caps.tools, caps.tool_calling, caps.function_calling, features.function_calling,
    catalogObject(features.tools).function_calling,
    anyTag(tags, ['tools', 'toolcalling', 'toolcalls', 'functioncalling', 'functioncall']));
  const streaming = catalogFlag(row.supports_streaming, row.streaming, caps.streaming, features.streaming,
    anyTag(tags, ['stream', 'streaming']));
  const reasoning = catalogFlag(row.supports_reasoning, row.reasoning, caps.reasoning, features.reasoning,
    anyTag(tags, ['reasoning', 'thinking', 'includereasoning']),
    Array.isArray(effort.supported_levels) &&
      effort.supported_levels.some(level => ['minimal', 'low', 'medium', 'high', 'max', 'xhigh'].includes(catalogToken(level)))
      ? true : undefined);
  const structuredOutput = catalogFlag(row.supports_structured_output, row.supports_structured_outputs,
    caps.structuredOutput, caps.structured_output, caps.structured_outputs,
    features.structured_output, features.structured_outputs, catalogStructured(features.structured_outputs),
    anyTag(tags, ['structuredoutput', 'structuredoutputs', 'jsonschema']));
  const capabilities = Object.fromEntries(Object.entries({ vision, tools, streaming, reasoning, structuredOutput })
    .filter(([, enabled]) => enabled !== undefined));
  const limits = catalogObject(row.token_limits);
  const info = catalogObject(row.model_info);
  const top = catalogObject(row.top_provider);
  const contextWindow = catalogCount(row.context_window, row.context_length, row.inputTokenLimit, limits.context_window, info.context_window);
  const maxOutputTokens = catalogCount(row.max_output_tokens, row.outputTokenLimit, limits.max_output_token_length,
    info.max_output_tokens, top.max_completion_tokens, row.max_tokens, row.max_completions_tokens);
  const category = catalogKind(row, tags);
  if (row.supports_video_in === true && !inputModalities.includes('video')) inputModalities.push('video');
  return {
    id, name, capabilities, inputModalities, outputModalities,
    ...(contextWindow === undefined ? {} : { contextWindow }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    selectable: catalogSelectable(row, kind, category, outputModalities, preset)
  };
}

export function parseModelCatalog(payload, { kind, preset } = {}) {
  const response = catalogObject(payload);
  const rows = [response.data, response.models, catalogObject(response.output).models, payload].find(Array.isArray);
  if (!rows) return null;
  const known = new Set();
  const models = [];
  for (const row of rows) {
    const model = normalizeCatalogRow(row, { kind, preset });
    if (!model || known.has(model.id)) continue;
    known.add(model.id);
    models.push(model);
    if (models.length >= MAX_CATALOG_MODELS) break;
  }
  return rows.length && !models.length ? null : models;
}
