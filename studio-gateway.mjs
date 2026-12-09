const LANGUAGE_WIRE_LIMIT = 12 * 1024 * 1024;

function languageError(message, code = 502) {
  return Object.assign(new Error(message), { code });
}

function languageUrl(base, path) {
  let value;
  try { value = new URL(base); } catch { throw languageError('模型连接的 Base URL 无效', 400); }
  if (!['http:', 'https:'].includes(value.protocol) || value.username || value.password || value.search || value.hash) {
    throw languageError('Base URL 必须使用 HTTP 或 HTTPS；凭据应填写在专用配置中', 400);
  }
  return value.href.replace(/\/+$/, '') + path;
}

function languageHeaders(connection, key) {
  const { preset, auth } = connection;
  if (auth !== 'none' && !key) throw languageError('此模型连接未配置 API Key', 400);
  let authorization;
  if (auth !== 'none') {
    // 网关 / 中转可能用 Bearer 转发 Anthropic、Gemini 协议；明确选了 bearer 时尊重这个选择
    if (auth === 'bearer' && ['anthropic', 'gemini'].includes(preset)) authorization = { Authorization: 'Bearer ' + key };
    else if (preset === 'anthropic') authorization = { 'x-api-key': key };
    else if (preset === 'gemini') authorization = { 'x-goog-api-key': key };
    else if (auth === 'api-key') authorization = { 'x-api-key': key };
    else authorization = { Authorization: 'Bearer ' + key };
  }
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(preset === 'anthropic' ? { 'anthropic-version': '2026-10-21' } : {}),
    ...authorization
  };
}

function languageToolArgs(value) {
  let args;
  try { args = typeof value === 'string' ? JSON.parse(value || '{}') : value ?? {}; } catch {
    throw languageError('模型返回了无效的工具参数 JSON');
  }
  if (!args || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 65536) {
    throw languageError('模型返回的工具参数不是有效的 JSON 对象');
  }
  return args;
}

function languageText(content) {
  if (typeof content === 'string') return content;
  return Array.isArray(content)
    ? content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n')
    : '';
}

function languageImageParts(content, type) {
  const textPart = text => type === 'claude' ? { type: 'text', text } : { text };
  if (typeof content === 'string') return content ? [textPart(content)] : [];
  if (!Array.isArray(content)) return [];
  return content.map(part => {
    if (part?.type === 'text') return textPart(part.text);
    if (part?.type !== 'image_url') throw languageError('该模型连接目前支持文字与图片消息', 400);
    const src = part.image_url?.url || '';
    const embedded = /^data:(image\/[a-z0-9+.-]+);base64,([a-z0-9+/=]+)$/i.exec(src);
    if (type === 'claude') {
      if (embedded) return { type: 'image', source: { type: 'base64', media_type: embedded[1], data: embedded[2] } };
      if (/^https?:\/\/[^/\s]+/i.test(src)) return { type: 'image', source: { type: 'url', url: src } };
    } else if (embedded) return { inlineData: { mimeType: embedded[1], data: embedded[2] } };
    throw languageError('请上传本地图片或引用已归档图片', 400);
  });
}

function languageHistory(messages, type) {
  const system = [];
  const history = [];
  const previousCalls = new Map();
  function append(role, parts) {
    if (!parts.length) return;
    const last = history[history.length - 1];
    const key = type === 'claude' ? 'content' : 'parts';
    if (last?.role === role) last[key].push(...parts);
    else history.push({ role, [key]: parts });
  }
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') {
      system.push(languageText(message.content));
      continue;
    }
    if (message.role === 'tool') {
      const original = previousCalls.get(message.tool_call_id);
      if (!original) throw languageError('对话记录中缺少工具请求', 400);
      const output = languageText(message.content);
      const result = type === 'claude'
        ? { type: 'tool_result', tool_use_id: message.tool_call_id, content: output }
        : { functionResponse: { name: original.name, ...(original.providerPart?.functionCall?.id ? { id: original.providerPart.functionCall.id } : {}), response: { output } } };
      append('user', [result]);
      continue;
    }
    if (!['user', 'assistant'].includes(message.role)) throw languageError('不支持该消息角色', 400);
    const parts = languageImageParts(message.content, type);
    if (message.role === 'assistant') {
      for (const call of message.tool_calls ?? []) {
        const fn = call.function;
        const args = languageToolArgs(fn?.arguments);
        const native = call.providerPart;
        previousCalls.set(call.id, { name: fn?.name, providerPart: native });
        parts.push(type === 'claude'
          ? { type: 'tool_use', id: call.id, name: fn?.name, input: args }
          : (native?.functionCall?.name === fn?.name
            ? { functionCall: { name: fn?.name, args, ...(native.functionCall.id ? { id: native.functionCall.id } : {}) }, ...(native.thoughtSignature ? { thoughtSignature: native.thoughtSignature } : {}) }
            : { functionCall: { name: fn?.name, args } }));
      }
    }
    append(message.role === 'assistant' && type === 'gemini' ? 'model' : message.role, parts);
  }
  return { system: system.filter(Boolean).join('\n\n'), history };
}

/** OpenAI Responses API：把对话消息转换成 input 列表（system 合并为 instructions，工具调用和结果单独成项）。 */
function responsesInput(messages) {
  const instructions = [];
  const input = [];
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') { instructions.push(languageText(message.content)); continue; }
    if (message.role === 'tool') {
      input.push({ type: 'function_call_output', call_id: message.tool_call_id, output: languageText(message.content) });
      continue;
    }
    if (!['user', 'assistant'].includes(message.role)) throw languageError('不支持该消息角色', 400);
    const assistant = message.role === 'assistant';
    const parts = (typeof message.content === 'string' ? (message.content ? [{ type: 'text', text: message.content }] : []) : Array.isArray(message.content) ? message.content : []).map((part) => {
      if (part?.type === 'text') return { type: assistant ? 'output_text' : 'input_text', text: part.text };
      if (part?.type === 'image_url' && !assistant) return { type: 'input_image', image_url: part.image_url?.url || '' };
      throw languageError('该模型连接目前支持文字与图片消息', 400);
    }).filter((part) => part.text !== '');
    if (parts.length) input.push({ role: message.role, content: parts });
    for (const call of message.tool_calls ?? []) {
      input.push({ type: 'function_call', call_id: call.id, name: call.function?.name, arguments: typeof call.function?.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function?.arguments ?? {}) });
    }
  }
  return { instructions: instructions.filter(Boolean).join('\n\n'), input };
}

function languageRequest(connection, model, messages, functions, stream, temperature) {
  if (connection.preset === 'responses') {
    const { instructions, input } = responsesInput(messages);
    return {
      url: languageUrl(connection.baseURL, '/responses'),
      body: {
        model, input, stream,
        ...(instructions ? { instructions } : {}),
        ...(typeof temperature === 'number' ? { temperature } : {}),
        ...(functions.length ? { tools: functions.map(fn => ({ type: 'function', name: fn.name, description: fn.description || fn.name, parameters: fn.parameters ?? { type: 'object' } })) } : {})
      }
    };
  }
  if (connection.preset === 'anthropic') {
    const { system, history } = languageHistory(messages, 'claude');
    return {
      url: languageUrl(connection.baseURL, '/messages'),
      body: {
        model, messages: history, stream, max_tokens: 4096,
        ...(system ? { system } : {}),
        ...(functions.length ? { tools: functions.map(fn => ({ name: fn.name, description: fn.description, input_schema: fn.parameters ?? { type: 'object' } })) } : {})
      }
    };
  }
  if (connection.preset === 'gemini') {
    const { system, history } = languageHistory(messages, 'gemini');
    const name = model.replace(/^models\//, '');
    return {
      url: languageUrl(connection.baseURL, '/models/' + encodeURIComponent(name) + (stream ? ':streamGenerateContent?alt=sse' : ':generateContent')),
      body: {
        contents: history,
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        ...(functions.length ? { tools: [{ functionDeclarations: functions.map(fn => ({ name: fn.name, description: fn.description || fn.name, parametersJsonSchema: fn.parameters ?? { type: 'object' } })) }] } : {})
      }
    };
  }
  const sanitized = messages.map(({ role, content, name, tool_call_id, tool_calls }) => ({
    role, content,
    ...(name ? { name } : {}),
    ...(tool_call_id ? { tool_call_id } : {}),
    ...(tool_calls ? { tool_calls: tool_calls.map(({ id, function: fn }) => ({ id, type: 'function', function: fn })) } : {})
  }));
  return {
    url: languageUrl(connection.baseURL, '/chat/completions'),
    body: {
      model, messages: sanitized, stream,
      ...(typeof temperature === 'number' ? { temperature } : {}),
      ...(connection.providerPreset === 'deepseek' && functions.length ? { thinking: { type: 'disabled' } } : {}),
      ...(connection.providerPreset === 'minimax' ? { reasoning_split: true } : {}),
      ...(functions.length ? { tools: functions.map(fn => ({ type: 'function', function: fn })) } : {})
    }
  };
}

async function* languageFrames(response, isEvents) {
  if (!response.body) throw languageError('模型没有返回响应内容');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let bytes = 0;
  let event = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) buffer += decoder.decode();
      else {
        bytes += value.byteLength;
        if (bytes > LANGUAGE_WIRE_LIMIT) throw languageError('模型响应超过大小限制');
        buffer += decoder.decode(value, { stream: true });
      }
      if (isEvents) {
        for (;;) {
          const end = buffer.indexOf('\n');
          if (end < 0 && !done) break;
          const line = (end < 0 ? buffer : buffer.slice(0, end)).replace(/\r$/, '');
          buffer = end < 0 ? '' : buffer.slice(end + 1);
          if (line.startsWith('data:')) event.push(line.slice(5).replace(/^ /, ''));
          if ((line === '' || (done && end < 0)) && event.length) {
            yield event.join('\n');
            event = [];
          }
          if (end < 0) break;
        }
      }
      if (done) break;
    }
    if (!isEvents) yield buffer;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function runLanguage({ connection, key, model, messages, tools = [], signal, onDelta, temperature }) {
  if (!connection || !['openai-compatible', 'openai', 'responses', 'anthropic', 'gemini', 'ollama'].includes(connection.preset) ||
      typeof model !== 'string' || !model.trim() || !Array.isArray(messages) || !messages.length) {
    throw languageError('请配置可用的语言模型并填写消息', 400);
  }
  const functions = tools.filter(item => item?.type === 'function' && typeof item?.function?.name === 'string').map(item => item.function);
  const stream = connection.stream !== false && connection.streaming !== false;
  const request = languageRequest(connection, model.trim(), messages, functions, stream, temperature);
  const timeout = AbortSignal.timeout(180000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const send = (body) => fetch(request.url, {
    method: 'POST', headers: languageHeaders(connection, key), body: JSON.stringify(body),
    signal: combined, redirect: 'error'
  });
  let response;
  try {
    response = await send(request.body);
    // 自建网关 / 中转常见情况：路由到的模型不支持 tools 或某些参数，返回 400。去掉工具和可选参数再试一次，对话仍可用
    if ([400, 422].includes(response.status) && !['anthropic', 'gemini'].includes(connection.preset) && (request.body.tools || request.body.max_tokens || request.body.temperature !== undefined)) {
      await response.body?.cancel().catch(() => {});
      const { tools: _tools, max_tokens: _max, thinking: _thinking, reasoning_split: _split, temperature: _temperature, ...plain } = request.body;
      response = await send(plain);
    }
  } catch (error) {
    if (error.code || combined.aborted) throw error;
    const cause = error?.cause?.code || '';
    throw languageError('连接模型失败（' + (cause === 'ECONNREFUSED' ? '连接被拒绝，网关没启动或端口不对' : cause === 'ENOTFOUND' ? '找不到主机' : /redirect/i.test(String(error.message)) ? '网关返回了重定向，请把 Base URL 改成重定向后的地址' : cause || '网络错误') + '），请检查 Base URL：' + connection.baseURL);
  }
  if (!response.ok) {
    let detail = '';
    try {
      const raw = (await response.text()).slice(0, 4000);
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch { /* 非 JSON */ }
      detail = String(parsed?.error?.message || parsed?.message || (typeof parsed?.error === 'string' ? parsed.error : '') || (parsed ? '' : raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())).slice(0, 300);
      if (key && key.length >= 6) detail = detail.split(key).join('••••');
    } catch { /* 读不到错误正文 */ }
    const hint = response.status === 401 || response.status === 403 ? '：Key 无效或鉴权方式不对（Bearer / x-api-key）'
      : response.status === 404 ? '：接口或模型不存在，检查 Base URL 是否到 /v1、模型名是否是网关里的路由名' : '';
    throw languageError('模型请求失败（HTTP ' + response.status + hint + (detail ? '）：' + detail : '）'), response.status === 429 ? 429 : 502);
  }
  const isEvents = (response.headers.get('content-type') || '').toLowerCase().includes('text/event-stream');
  const callsByIndex = new Map();
  let text = '';
  let reasoning = '';
  let finished = !isEvents;
  function addText(value) {
    const delta = typeof value === 'string' ? value : '';
    if (!delta) return;
    text += delta;
    onDelta?.(delta);
  }
  function openAiCalls(items) {
    for (const item of items || []) {
      const index = item.index ?? callsByIndex.size;
      const previous = callsByIndex.get(index) || { id: '', name: '', arguments: '' };
      if (item.id) previous.id = item.id;
      if (item.function?.name) previous.name += item.function.name;
      if (item.function?.arguments) previous.arguments += item.function.arguments;
      callsByIndex.set(index, previous);
    }
  }
  function claudeBlock(block, index) {
    if (!block) return;
    if (block.type === 'text') addText(block.text);
    if (block.type === 'tool_use') callsByIndex.set(index, { id: block.id, name: block.name, arguments: '', input: block.input });
  }
  for await (const frame of languageFrames(response, isEvents)) {
    if (frame === '[DONE]') {
      finished = true;
      break;
    }
    let item;
    try { item = JSON.parse(frame); } catch { throw languageError('模型响应不是有效 JSON'); }
    if (!item || typeof item !== 'object' || item.error || item.type === 'error') {
      const detail = String(item?.error?.message || (typeof item?.error === 'string' ? item.error : '') || item?.message || '').slice(0, 300);
      throw languageError('模型流返回错误' + (detail ? '：' + detail : '；请核对模型、额度及权限'));
    }
    if (connection.preset === 'anthropic') {
      if (item.type === 'content_block_start') claudeBlock(item.content_block, item.index);
      else if (item.type === 'content_block_delta') {
        if (item.delta?.type === 'text_delta') addText(item.delta.text);
        if (item.delta?.type === 'input_json_delta' && callsByIndex.has(item.index)) {
          callsByIndex.get(item.index).arguments += item.delta.partial_json;
        }
      } else if (item.type === 'message_stop') finished = true;
      else if (!isEvents && Array.isArray(item.content)) item.content.forEach(claudeBlock);
    } else if (connection.preset === 'responses') {
      const type = String(item.type || '');
      if (type === 'response.failed' || type === 'response.incomplete' && !item.response?.output?.length) {
        throw languageError('模型返回失败：' + String(item.response?.error?.message || item.response?.incomplete_details?.reason || type).slice(0, 300));
      }
      if (type === 'response.output_text.delta') addText(item.delta);
      else if (type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') reasoning += typeof item.delta === 'string' ? item.delta : '';
      else if (type === 'response.output_item.added' && item.item?.type === 'function_call') {
        callsByIndex.set(item.item.id || item.output_index, { id: item.item.call_id || item.item.id, name: item.item.name || '', arguments: item.item.arguments || '' });
      } else if (type === 'response.function_call_arguments.delta') {
        const call = callsByIndex.get(item.item_id) || callsByIndex.get(item.output_index);
        if (call) call.arguments += item.delta || '';
      } else if (type === 'response.function_call_arguments.done') {
        const call = callsByIndex.get(item.item_id) || callsByIndex.get(item.output_index);
        if (call && typeof item.arguments === 'string') call.arguments = item.arguments;
      } else if (type === 'response.completed' || type === 'response.done') finished = true;
      else if (!type && Array.isArray(item.output)) {
        // 非流式：完整的 response 对象
        for (const out of item.output) {
          if (out.type === 'message') for (const part of out.content ?? []) { if (part.type === 'output_text') addText(part.text); }
          else if (out.type === 'function_call') callsByIndex.set(out.id || callsByIndex.size, { id: out.call_id || out.id, name: out.name, arguments: out.arguments || '' });
          else if (out.type === 'reasoning') reasoning += (out.summary ?? []).map((x) => x.text || '').join('');
        }
        if (typeof item.output_text === 'string' && !text) addText(item.output_text);
      }
    } else if (connection.preset === 'gemini') {
      const candidate = item.candidates?.[0];
      finished ||= Boolean(candidate?.finishReason);
      for (const part of candidate?.content?.parts ?? []) {
        if (part.thought === true) reasoning += typeof part.text === 'string' ? part.text : '';
        else addText(part.text);
        if (part.functionCall) {
          const index = callsByIndex.size;
          const native = part.functionCall;
          callsByIndex.set(index, {
            id: native.id || 'gemini-call-' + index,
            name: native.name,
            input: native.args,
            providerPart: { functionCall: native, ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}) }
          });
        }
      }
    } else {
      const choice = item.choices?.[0];
      finished ||= Boolean(choice?.finish_reason);
      const payload = choice?.delta ?? choice?.message;
      addText(languageText(payload?.content) || payload?.refusal);
      if (typeof payload?.reasoning_summary === 'string') reasoning += payload.reasoning_summary;
      openAiCalls(payload?.tool_calls);
    }
  }
  if (!finished) throw languageError('模型流在完成信号之前断开');
  const calls = Array.from(callsByIndex.values(), call => {
    if (!call.id || typeof call.name !== 'string' || !call.name) throw languageError('模型返回的工具调用缺少名称或编号');
    return {
      id: call.id, name: call.name, args: languageToolArgs(call.arguments || call.input),
      ...(call.providerPart ? { providerPart: call.providerPart } : {})
    };
  });
  if (!text && !calls.length && !reasoning) throw languageError('模型没有返回可显示的内容');
  return { text, ...(reasoning ? { reasoning } : {}), calls };
}

