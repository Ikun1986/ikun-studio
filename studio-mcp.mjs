const MCP_VERSIONS = new Set(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);
const MCP_MAX_WIRE = 4 * 1024 * 1024;
const MCP_MAX_ARGUMENTS = 256 * 1024;
const MCP_SCHEMA_KEYS = new Set([
  '$schema', '$id', '$defs', 'definitions', '$comment', '$ref', 'title',
  'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly',
  'type', 'const', 'enum', 'properties', 'required', 'additionalProperties',
  'minProperties', 'maxProperties', 'items', 'prefixItems', 'minItems', 'maxItems',
  'uniqueItems', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum',
  'exclusiveMaximum', 'anyOf', 'allOf', 'oneOf', 'not'
]);

function mcpObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mcpEqual(left, right, depth = 0) {
  if (depth > 40) throw mcpError('MCP 工具参数的嵌套层级过多', 400);
  if (left === right) return true;
  if (Array.isArray(left)) return Array.isArray(right) && left.length === right.length &&
    left.every((item, index) => mcpEqual(item, right[index], depth + 1));
  if (!mcpObject(left) || !mcpObject(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.hasOwn(right, key) && mcpEqual(left[key], right[key], depth + 1));
}

/** Validates the common local JSON Schema subset before a tool can run. */
export function validateMcpInput(schema, args) {
  if (!mcpObject(args)) throw mcpError('MCP 工具参数须为 JSON 对象', 400);
  let budget = 12000;
  function unsupported() {
    throw mcpError('MCP 工具使用了当前客户端无法验证的参数结构', 400);
  }
  function findReference(ref) {
    if (ref === '#') return schema;
    if (typeof ref !== 'string' || !ref.startsWith('#/')) unsupported();
    let target = schema;
    for (const part of ref.slice(2).split('/')) {
      const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
      if (!target || !Object.hasOwn(target, key)) unsupported();
      target = target[key];
    }
    return target;
  }
  function kindOf(value, type) {
    if (type === 'array') return Array.isArray(value);
    if (type === 'object') return mcpObject(value);
    if (type === 'null') return value === null;
    if (type === 'integer') return Number.isInteger(value);
    if (type === 'number') return Number.isFinite(value);
    if (type === 'string' || type === 'boolean') return typeof value === type;
    unsupported();
  }
  function sizeFits(rule, actual, min, max) {
    if (rule[min] !== undefined && (!Number.isInteger(rule[min]) || rule[min] < 0)) unsupported();
    if (rule[max] !== undefined && (!Number.isInteger(rule[max]) || rule[max] < 0)) unsupported();
    return actual >= (rule[min] ?? 0) && actual <= (rule[max] ?? Infinity);
  }
  function matches(value, rule, depth) {
    if (--budget < 0 || depth > 40) unsupported();
    if (typeof rule === 'boolean') return rule;
    if (!mcpObject(rule) || Object.keys(rule).some(key => !MCP_SCHEMA_KEYS.has(key))) unsupported();
    const next = (candidate, child) => matches(candidate, child, depth + 1);
    if (rule.$ref !== undefined && !next(value, findReference(rule.$ref))) return false;
    if (rule.type !== undefined) {
      const types = Array.isArray(rule.type) ? rule.type : [rule.type];
      if (!types.length || types.some(type => !['object', 'array', 'null', 'string', 'boolean', 'integer', 'number'].includes(type))) unsupported();
      if (!types.some(type => kindOf(value, type))) return false;
    }
    if (Object.hasOwn(rule, 'const') && !mcpEqual(value, rule.const)) return false;
    if (rule.enum !== undefined) {
      if (!Array.isArray(rule.enum) || !rule.enum.length) unsupported();
      if (!rule.enum.some(candidate => mcpEqual(candidate, value))) return false;
    }
    for (const [key, min, max] of [['allOf', 0, Infinity], ['anyOf', 1, Infinity], ['oneOf', 1, 1]]) {
      if (rule[key] === undefined) continue;
      const options = rule[key];
      if (!Array.isArray(options) || !options.length || options.length > 64) unsupported();
      const accepted = options.filter(child => next(value, child)).length;
      if (key === 'allOf' ? accepted !== options.length : accepted < min || accepted > max) return false;
    }
    if (Object.hasOwn(rule, 'not') && next(value, rule.not)) return false;
    if (typeof value === 'string' && !sizeFits(rule, Array.from(value).length, 'minLength', 'maxLength')) return false;
    if (typeof value === 'number') {
      if (['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'].some(key =>
        rule[key] !== undefined && !Number.isFinite(rule[key]))) unsupported();
      if (value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity) ||
          value <= (rule.exclusiveMinimum ?? -Infinity) || value >= (rule.exclusiveMaximum ?? Infinity)) return false;
    }
    if (Array.isArray(value)) {
      if (!sizeFits(rule, value.length, 'minItems', 'maxItems')) return false;
      const prefix = rule.prefixItems === undefined ? [] : rule.prefixItems;
      const items = rule.items === undefined ? true : rule.items;
      if (!Array.isArray(prefix) || Array.isArray(rule.items) ||
          (rule.uniqueItems !== undefined && typeof rule.uniqueItems !== 'boolean')) unsupported();
      if (rule.uniqueItems && value.length > 256) unsupported();
      if (rule.uniqueItems && value.some((item, index) => value.slice(0, index).some(other => mcpEqual(item, other)))) return false;
      if (!value.every((item, index) => next(item, index < prefix.length ? prefix[index] : items))) return false;
    }
    if (mcpObject(value)) {
      if (!sizeFits(rule, Object.keys(value).length, 'minProperties', 'maxProperties')) return false;
      const required = rule.required === undefined ? [] : rule.required;
      const properties = rule.properties === undefined ? {} : rule.properties;
      const additional = rule.additionalProperties === undefined ? true : rule.additionalProperties;
      if (!Array.isArray(required) || required.some(key => typeof key !== 'string') || !mcpObject(properties)) unsupported();
      if (!required.every(key => Object.hasOwn(value, key))) return false;
      for (const [key, item] of Object.entries(value)) {
        const property = Object.hasOwn(properties, key) ? properties[key] : additional;
        if (!next(item, property)) return false;
      }
    }
    return true;
  }
  if (!matches(args, schema, 0)) throw mcpError('MCP 工具参数不符合服务端公开的输入规范', 400);
  return true;
}

function mcpError(message, code = 502) {
  return Object.assign(new Error(message), { code });
}

function mcpEndpoint(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw mcpError('MCP 服务地址无效', 400);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw mcpError('MCP 地址必须使用 HTTP 或 HTTPS，凭据应填写在专用配置中', 400);
  }
  return url;
}

function mcpValidateToolName(name) {
  if (typeof name !== 'string' || !name.length || name.length > 128 || /[\u0000-\u0020]/.test(name)) {
    throw mcpError('MCP 工具名称无效', 400);
  }
}

async function* mcpEvents(response) {
  if (!response.body || !response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    await response.body?.cancel().catch(() => {});
    throw mcpError('MCP 服务未返回 SSE 事件流');
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let bytes = 0;
  let data = [];
  let event = 'message';
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      bytes += value?.byteLength ?? 0;
      if (bytes > MCP_MAX_WIRE) throw mcpError('MCP 响应超过大小限制');
      buffer += done ? decoder.decode() + '\n\n' : decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('event:')) event = line.slice(6).trim() || 'message';
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        if (!line) {
          if (data.length) yield { event, data: data.join('\n') };
          event = 'message';
          data = [];
        }
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function mcpParse(text) {
  try { return JSON.parse(text); } catch { throw mcpError('MCP 服务返回了无效的 JSON'); }
}

async function mcpReadReply(response, id) {
  const type = response.headers.get('content-type')?.toLowerCase() || '';
  if (type.includes('text/event-stream')) {
    for await (const step of mcpEvents(response)) {
      if (step.event !== 'message') continue;
      const reply = mcpParse(step.data);
      if (reply?.id === id) return reply;
    }
    throw mcpError('MCP 流结束时没有返回请求结果');
  }
  if (!response.body || !type.includes('json')) {
    await response.body?.cancel().catch(() => {});
    throw mcpError('MCP 服务返回了不支持的响应类型');
  }
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for await (const value of response.body) {
    bytes += value.byteLength;
    if (bytes > MCP_MAX_WIRE) throw mcpError('MCP 响应超过大小限制');
    text += decoder.decode(value, { stream: true });
  }
  return mcpParse(text + decoder.decode());
}

function mcpRemote(conf) {
  const endpoint = mcpEndpoint(conf.url);
  const headers = {};
  if (conf.token && !conf.tokenQuery) {
    if (conf.tokenHeader && !/^(?:api-key|x-[a-z0-9-]{1,64})$/i.test(conf.tokenHeader)) {
      throw mcpError('MCP 密钥请求头无效', 400);
    }
    if (conf.tokenHeader) headers[conf.tokenHeader] = conf.token;
    else headers.Authorization = 'Bearer ' + conf.token;
  }
  function target(url) {
    if (conf.tokenQuery && conf.token) url.searchParams.set(conf.tokenQuery, conf.token);
    return url;
  }
  return { endpoint, headers, target };
}

async function mcpFetch(url, options) {
  let response;
  try {
    response = await fetch(url, { ...options, redirect: 'error' });
  } catch {
    if (options.signal?.aborted) throw options.signal.reason;
    throw mcpError('无法连到 MCP 服务，请检查网络和服务地址');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if ([401, 403].includes(response.status)) throw mcpError('MCP 服务未授权（HTTP ' + response.status + '），请检查密钥和权限');
    throw mcpError('MCP 服务返回 HTTP ' + response.status);
  }
  return response;
}

function mcpHttp(conf, signal) {
  const { endpoint, headers: auth, target } = mcpRemote(conf);
  const address = target(endpoint);
  let sessionId;
  let version;
  const headers = () => ({
    Accept: 'application/json, text/event-stream',
    ...auth,
    ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
    ...(version ? { 'MCP-Protocol-Version': version } : {})
  });
  return {
    setVersion(value) { version = value; },
    async send(message) {
      const response = await mcpFetch(address, {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
        signal
      });
      sessionId = response.headers.get('mcp-session-id') || sessionId;
      if (!Object.hasOwn(message, 'id')) {
        await response.body?.cancel().catch(() => {});
        return;
      }
      return mcpReadReply(response, message.id);
    },
    async close() {
      if (!sessionId) return;
      // DELETE ends only the session created by this client.
      await mcpFetch(address, { method: 'DELETE', headers: headers(), signal: AbortSignal.timeout(1000) })
        .then(response => response.body?.cancel()).catch(() => {});
    }
  };
}

function mcpLegacySse(conf, signal) {
  const { endpoint, headers, target } = mcpRemote(conf);
  const controller = new AbortController();
  const connectedSignal = AbortSignal.any([signal, controller.signal]);
  const ready = Promise.withResolvers();
  const pending = new Map();
  let failure;
  let postUrl;
  const receive = async () => {
    const response = await mcpFetch(target(new URL(endpoint)), {
      headers: { ...headers, Accept: 'text/event-stream' }, signal: connectedSignal
    });
    for await (const step of mcpEvents(response)) {
      if (step.event === 'endpoint' && !postUrl) {
        let candidate;
        try { candidate = new URL(step.data, endpoint); } catch {}
        if (!candidate || candidate.origin !== endpoint.origin || candidate.username || candidate.password || candidate.hash) {
          throw mcpError('MCP SSE 消息地址必须和连接地址同源');
        }
        postUrl = target(candidate);
        ready.resolve(postUrl);
      } else if (step.event === 'message') {
        const reply = mcpParse(step.data);
        pending.get(reply?.id)?.resolve(reply);
      }
    }
    throw mcpError('MCP SSE 连接已结束');
  };
  const receiving = receive().catch(error => {
    failure = error;
    ready.reject(error);
    for (const item of pending.values()) item.reject(error);
  });
  async function post(url, message) {
    const response = await mcpFetch(url, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(message), signal: connectedSignal
    });
    await response.body?.cancel().catch(() => {});
  }
  return {
    setVersion() {},
    async send(message) {
      const url = await ready.promise;
      if (failure) throw failure;
      if (!Object.hasOwn(message, 'id')) return post(url, message);
      const reply = Promise.withResolvers();
      pending.set(message.id, reply);
      try {
        const [, response] = await Promise.all([post(url, message), reply.promise]);
        return response;
      } finally {
        pending.delete(message.id);
      }
    },
    async close() {
      controller.abort();
      await receiving;
    }
  };
}

function mcpStdio(conf, signal, spawn, createInterface) {
  const command = conf.command;
  const args = conf.args ?? [];
  const absolute = process.platform === 'win32' ? /^[a-z]:[\\/]/i : /^\//;
  if (typeof command !== 'string' || !absolute.test(command) || /[\u0000-\u001f]/.test(command) ||
      (process.platform === 'win32' && !/\.(exe|com)$/i.test(command)) ||
      !Array.isArray(args) || args.length > 64 ||
      args.some(arg => typeof arg !== 'string' || arg.length > 4096 || arg.includes('\u0000'))) {
    throw mcpError('MCP 本地命令须填写可执行程序的绝对路径和独立参数', 400);
  }
  signal.throwIfAborted();
  // Only pass OS locator variables. Studio/provider keys remain in the parent.
  const allowed = new Set(['path', 'pathext', 'systemroot', 'windir', 'userprofile', 'appdata', 'localappdata', 'temp', 'tmp', 'home', 'lang']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toLowerCase())));
  const child = spawn(command, args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const pending = new Map();
  let ended;
  let bytes = 0;
  let lines;
  function terminate(reason) {
    if (ended) return;
    ended = reason;
    signal.removeEventListener('abort', abort);
    for (const rejectable of pending.values()) rejectable.reject(reason);
    pending.clear();
    lines?.close();
    child.stdin.destroy();
    child.stdout.destroy();
    child.stderr.destroy();
    if (child.exitCode === null) child.kill();
  }
  const abort = () => terminate(signal.reason);
  // Put the wire size guard before the line parser.
  child.stdout.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > MCP_MAX_WIRE) terminate(mcpError('MCP 本地进程输出过多'));
  });
  lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  child.stderr.resume();
  child.stdin.on('error', () => terminate(mcpError('无法写入 MCP 本地进程')));
  child.on('error', () => terminate(mcpError('启动 MCP 本地进程失败')));
  child.on('exit', () => terminate(mcpError('MCP 本地进程已退出')));
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  function write(message) {
    child.stdin.write(JSON.stringify(message) + '\n', 'utf8');
  }
  lines.on('line', line => {
    if (ended) return;
    let reply;
    try { reply = JSON.parse(line); } catch {
      terminate(mcpError('MCP 本地进程在标准输出中返回了非 JSON-RPC 内容'));
      return;
    }
    if (reply?.method && Object.hasOwn(reply, 'id')) {
      write(reply.method === 'ping'
        ? { jsonrpc: '2.0', id: reply.id, result: {} }
        : { jsonrpc: '2.0', id: reply.id, error: { code: -32601, message: 'Client method unavailable' } });
    } else if (pending.has(reply?.id)) {
      const entry = pending.get(reply.id);
      pending.delete(reply.id);
      entry.resolve(reply);
    }
  });
  return {
    setVersion() {},
    async send(message) {
      if (ended) throw ended;
      if (!Object.hasOwn(message, 'id')) return write(message);
      return new Promise((resolve, reject) => {
        pending.set(message.id, { resolve, reject });
        write(message);
      });
    },
    close() { terminate(mcpError('MCP 会话结束')); }
  };
}

export function createMcpClient({ spawn, createInterface }) {
  async function withConnection(conf, signal, execute) {
    if (!conf || !['stdio', 'http', 'sse'].includes(conf.transport)) throw mcpError('请选择 MCP 连接类型', 400);
    const timeout = AbortSignal.timeout(60000);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const transport = {
      http: () => mcpHttp(conf, combined),
      sse: () => mcpLegacySse(conf, combined),
      stdio: () => mcpStdio(conf, combined, spawn, createInterface)
    }[conf.transport]();
    let nextId = 0;
    async function request(method, params) {
      const id = ++nextId;
      const reply = await transport.send({ jsonrpc: '2.0', id, method, params });
      if (reply?.jsonrpc !== '2.0' || reply.id !== id) throw mcpError('MCP 响应编号或版本不匹配');
      if (reply.error) throw mcpError('MCP 调用 ' + method + ' 失败（' +
        (Number.isInteger(reply.error.code) ? reply.error.code : '协议错误') + '）');
      if (!Object.hasOwn(reply, 'result')) throw mcpError('MCP 响应缺少结果');
      return reply.result;
    }
    try {
      const initialized = await request('initialize', {
        protocolVersion: conf.transport === 'sse' ? '2024-11-05' : '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'IKUN Studio', version: '2.5.0' }
      });
      if (!MCP_VERSIONS.has(initialized?.protocolVersion) ||
          (conf.transport === 'http' && initialized.protocolVersion === '2024-11-05')) {
        throw mcpError('MCP 服务协商了当前连接不支持的协议版本');
      }
      transport.setVersion(initialized.protocolVersion);
      await transport.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      if (!Object.hasOwn(initialized.capabilities ?? {}, 'tools')) throw mcpError('此 MCP 服务未提供工具能力');
      return await execute(request);
    } finally {
      await transport.close();
    }
  }

  async function listTools(request) {
    const tools = new Map();
    const seen = new Set();
    let cursor;
    do {
      const result = await request('tools/list', cursor === undefined ? {} : { cursor });
      if (!Array.isArray(result?.tools)) throw mcpError('MCP 工具清单格式错误');
      for (const tool of result.tools) {
        mcpValidateToolName(tool?.name);
        if (!mcpObject(tool.inputSchema) || tools.has(tool.name)) throw mcpError('MCP 工具清单存在无效或重复定义');
        tools.set(tool.name, tool);
      }
      cursor = result.nextCursor;
      if (cursor !== undefined) {
        if (typeof cursor !== 'string' || !cursor.length || cursor.length > 4096 || seen.has(cursor)) {
          throw mcpError('MCP 分页游标无效');
        }
        seen.add(cursor);
      }
      if (seen.size > 16 || tools.size > 256) throw mcpError('MCP 工具清单超过限制');
    } while (cursor !== undefined);
    return tools;
  }

  return {
    list(conf, signal) {
      return withConnection(conf, signal, async request => [...(await listTools(request)).values()]);
    },
    call(conf, name, args, signal) {
      mcpValidateToolName(name);
      if (!args || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > MCP_MAX_ARGUMENTS) {
        throw mcpError('MCP 工具参数须为 JSON 对象且不能超过大小限制', 400);
      }
      return withConnection(conf, signal, async request => {
        const tool = (await listTools(request)).get(name);
        if (!tool) throw mcpError('该 MCP 服务未发现指定工具', 400);
        validateMcpInput(tool.inputSchema, args);
        return request('tools/call', { name, arguments: args });
      });
    }
  };
}

