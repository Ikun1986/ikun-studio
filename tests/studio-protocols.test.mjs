import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createMcpClient, validateMcpInput } from '../studio-mcp.mjs';
import { runLanguage } from '../studio-gateway.mjs';

async function withServer(handler, run) {
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      handler(req, res, bytes.length ? JSON.parse(bytes.toString('utf8')) : null);
    } catch (error) {
      res.writeHead(500).end();
      server.emit('fixture-error', error);
    }
  });
  const errors = [];
  server.on('fixture-error', error => errors.push(error));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    await run(url);
    assert.deepEqual(errors, []);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

function json(res, value, headers = {}) {
  res.writeHead(200, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(value));
}

function frame(res, value) {
  res.write('data: ' + (typeof value === 'string' ? value : JSON.stringify(value)) + '\r\n\r\n');
}

test('OpenAI SSE collects real text deltas and split function arguments', async () => {
  const actual = [];
  await withServer((req, res, body) => {
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer model-key');
    assert.equal(body.stream, true);
    assert.equal(body.messages[0].content[0].image_url.url, 'data:image/png;base64,AA==');
    assert.equal(body.tools[0].function.name, 'asset_list');
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    frame(res, { choices: [{ delta: { content: '你' } }] });
    frame(res, { choices: [{ delta: { content: '好', tool_calls: [{ index: 0, id: 'call-1', function: { name: 'asset_list', arguments: '{"count":' } }] } }] });
    frame(res, { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '2}' } }] }, finish_reason: 'tool_calls' }] });
    frame(res, '[DONE]');
    res.end();
  }, async url => {
    const output = await runLanguage({
      connection: { preset: 'openai-compatible', baseURL: url + '/v1', auth: 'bearer' },
      key: 'model-key', model: 'fixture',
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] }],
      tools: [{ type: 'function', function: { name: 'asset_list', parameters: { type: 'object' } } }],
      onDelta: value => actual.push(value)
    });
    assert.deepEqual(actual, ['你', '好']);
    assert.deepEqual(output, { text: '你好', calls: [{ id: 'call-1', name: 'asset_list', args: { count: 2 } }] });
  });
});

test('model adapters send native Anthropic and Gemini JSON shapes', async () => {
  const history = [
    { role: 'system', content: '使用中文' },
    { role: 'user', content: [{ type: 'text', text: '描述画面' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] },
    { role: 'assistant', content: '', tool_calls: [{ id: 'tool-one', type: 'function', function: { name: 'asset_list', arguments: '{}' }, providerPart: { functionCall: { id: 'native-id', name: 'asset_list', args: {} }, thoughtSignature: 'fixture' } }] },
    { role: 'tool', tool_call_id: 'tool-one', content: '素材清单' }
  ];
  await withServer((req, res, body) => {
    if (req.url === '/v1/messages') {
      assert.equal(req.headers['x-api-key'], 'test-key');
      assert.equal(req.headers['anthropic-version'], '2026-10-21');
      assert.equal(body.system, '使用中文');
      assert.equal(body.messages[0].content[1].source.data, 'AA==');
      assert.equal(body.messages[2].content[0].tool_use_id, 'tool-one');
      json(res, { content: [{ type: 'text', text: 'Claude 答复' }] });
    } else {
      assert.equal(req.url, '/v1beta/models/test:generateContent');
      assert.equal(req.headers['x-goog-api-key'], 'test-key');
      assert.equal(body.systemInstruction.parts[0].text, '使用中文');
      assert.equal(body.contents[0].parts[1].inlineData.data, 'AA==');
      assert.equal(body.contents[1].parts[0].thoughtSignature, 'fixture');
      assert.equal(body.contents[2].parts[0].functionResponse.id, 'native-id');
      json(res, { candidates: [{ content: { parts: [{ text: 'Gemini 答复' }] } }] });
    }
  }, async url => {
    for (const [preset, base, expected] of [['anthropic', '/v1', 'Claude 答复'], ['gemini', '/v1beta', 'Gemini 答复']]) {
      const result = await runLanguage({
        connection: { preset, baseURL: url + base, auth: 'api-key', stream: false },
        key: 'test-key', model: 'test', messages: history
      });
      assert.deepEqual(result, { text: expected, calls: [] });
    }
  });
});

test('partial or malformed model output fails instead of producing a tool call', async () => {
  await withServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    frame(res, { choices: [{ delta: { content: 'partial' } }] });
    res.end();
  }, async url => {
    const request = {
      connection: { preset: 'openai-compatible', baseURL: url, auth: 'none' },
      model: 'test', messages: [{ role: 'user', content: 'hello' }]
    };
    await assert.rejects(runLanguage(request), /完成信号之前/);
  });
});

test('compatible API-key authentication matches model discovery', async () => {
  await withServer((req, res) => {
    assert.equal(req.headers['x-api-key'], 'fixture-key');
    assert.equal(req.headers.authorization, undefined);
    json(res, { choices: [{ message: { content: 'connected' } }] });
  }, async url => {
    const result = await runLanguage({
      connection: { preset: 'openai-compatible', baseURL: url, auth: 'api-key', stream: false },
      key: 'fixture-key', model: 'fixture', messages: [{ role: 'user', content: 'hello' }]
    });
    assert.equal(result.text, 'connected');
  });
});

test('MCP Streamable HTTP initializes, sends version/session and pages before calling a tool', async () => {
  const methods = [];
  const schema = { type: 'object', properties: { input: { type: 'string' } }, required: ['input'], additionalProperties: false };
  const client = createMcpClient({ spawn, createInterface });
  await withServer((req, res, msg) => {
    assert.equal(req.url, '/mcp');
    assert.equal(req.headers.authorization, 'Bearer local-mcp-key');
    if (req.method === 'DELETE') return res.writeHead(204).end();
    assert.equal(req.headers.accept, 'application/json, text/event-stream');
    methods.push(msg.method);
    if (msg.method === 'initialize') {
      assert.equal(msg.params.protocolVersion, '2025-11-25');
      return json(res, { jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-11-25', capabilities: { tools: {} } } }, { 'MCP-Session-Id': 'fixture-session' });
    }
    assert.equal(req.headers['mcp-protocol-version'], '2025-11-25');
    assert.equal(req.headers['mcp-session-id'], 'fixture-session');
    if (msg.method === 'notifications/initialized') return res.writeHead(202).end();
    if (msg.method === 'tools/list') {
      const second = msg.params.cursor === 'second';
      return json(res, {
        jsonrpc: '2.0', id: msg.id,
        result: { tools: [{ name: second ? 'echo' : 'clock', inputSchema: schema }], ...(second ? {} : { nextCursor: 'second' }) }
      });
    }
    assert.equal(msg.method, 'tools/call');
    assert.deepEqual(msg.params, { name: 'echo', arguments: { input: 'hello' } });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    frame(res, { jsonrpc: '2.0', method: 'notifications/message', params: { message: 'processing' } });
    frame(res, { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'hello' }] } });
    res.end();
  }, async url => {
    const conf = { transport: 'http', url: url + '/mcp', token: 'local-mcp-key' };
    assert.deepEqual((await client.list(conf)).map(tool => tool.name), ['clock', 'echo']);
    assert.deepEqual(await client.call(conf, 'echo', { input: 'hello' }), { content: [{ type: 'text', text: 'hello' }] });
    assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list', 'tools/list',
      'initialize', 'notifications/initialized', 'tools/list', 'tools/list', 'tools/call']);
    await assert.rejects(client.call(conf, 'echo', { input: 9 }), /输入规范/);
    assert.equal(methods.filter(method => method === 'tools/call').length, 1);
  });
});

test('MCP schema validates nested references and rejects unvalidated constraints', () => {
  const schema = {
    type: 'object',
    properties: { items: { type: 'array', items: { $ref: '#/$defs/item' }, minItems: 1 } },
    required: ['items'],
    additionalProperties: false,
    $defs: { item: { type: 'object', properties: { color: { enum: ['red', 'green'] } }, required: ['color'], additionalProperties: false } }
  };
  assert.equal(validateMcpInput(schema, { items: [{ color: 'red' }] }), true);
  assert.throws(() => validateMcpInput(schema, { items: [{ color: 'unknown' }] }), /输入规范/);
  assert.throws(() => validateMcpInput(schema, { items: [{ color: 'green', hidden: true }] }), /输入规范/);
  assert.throws(() => validateMcpInput({ $ref: 'https://example.invalid/schema' }, {}), /无法验证/);
  assert.throws(() => validateMcpInput({ properties: { name: { pattern: 'a' } } }, { name: 'a' }), /无法验证/);
});

test('MCP stdio runs JSON-RPC without a shell and cannot inherit an API key', async () => {
  const cli = [
    "const rl = require('node:readline').createInterface({input: process.stdin});",
    'rl.on("line", line => {',
    'const msg = JSON.parse(line);',
    'if (!Object.hasOwn(msg,"id")) return;',
    'const result = msg.method==="initialize" ? {protocolVersion:"2025-11-25",capabilities:{tools:{}}}',
    ': msg.method==="tools/list" ? {tools:[{name:"echo",inputSchema:{type:"object"}}]}',
    ': {content:[{type:"text",text:msg.params.arguments.value}],leaked:!!process.env.IKUN_TEST_PROVIDER_KEY};',
    'console.log(JSON.stringify({jsonrpc:"2.0",id:msg.id,result}));',
    '});'
  ].join('\n');
  const client = createMcpClient({ spawn, createInterface });
  const conf = { transport: 'stdio', command: process.execPath, args: ['-e', cli] };
  const previous = process.env.IKUN_TEST_PROVIDER_KEY;
  process.env.IKUN_TEST_PROVIDER_KEY = 'credential-never-sent';
  try {
    assert.equal((await client.list(conf))[0].name, 'echo');
    const result = await client.call(conf, 'echo', { value: 'hello' });
    assert.equal(result.content[0].text, 'hello');
    assert.equal(result.leaked, false);
    await assert.rejects(client.list({ ...conf, command: 'node' }), /绝对路径/);
  } finally {
    if (previous === undefined) delete process.env.IKUN_TEST_PROVIDER_KEY;
    else process.env.IKUN_TEST_PROVIDER_KEY = previous;
  }
});

