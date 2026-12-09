import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createMcpClient } from '../studio-mcp.mjs';

const client = createMcpClient({});
const tool = { name: 'list_assets', description: 'List fixture assets', inputSchema: { type: 'object' } };

async function fixture(t, handle) {
  const errors = [];
  const server = createServer(async (request, response) => {
    try {
      let body = '';
      for await (const chunk of request.setEncoding('utf8')) body += chunk;
      await handle(request, response, body ? JSON.parse(body) : undefined);
    } catch (error) {
      errors.push(error);
      if (response.headersSent) response.destroy();
      else response.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
    assert.deepEqual(errors, []);
  });
  return 'http://127.0.0.1:' + server.address().port;
}

function sse(res, event, data) {
  res.write('event: ' + event + '\r\ndata: ' + data + '\r\n\r\n');
}

function reply(request, result) {
  return JSON.stringify({ jsonrpc: '2.0', id: request.id, result });
}

test('legacy MCP SSE authenticates GET and POST and completes tool discovery', async (t) => {
  const requests = [];
  const token = 'fixture key/+?';
  let stream;
  const origin = await fixture(t, (req, res, message) => {
    const url = new URL(req.url, 'http://fixture.invalid');
    assert.equal(url.searchParams.get('api_key'), token);
    assert.equal(req.headers.authorization, undefined);
    if (req.method === 'GET') {
      assert.equal(url.pathname, '/sse');
      assert.equal(url.searchParams.get('workspace'), 'studio');
      assert.equal(req.headers.accept, 'text/event-stream');
      stream = res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      stream.write(': open\r\n\r\n');
      sse(stream, 'endpoint', '/messages?sessionId=fixture&api_key=server-placeholder');
      return;
    }
    assert.equal(req.method, 'POST');
    assert.equal(url.pathname, '/messages');
    assert.equal(url.searchParams.get('sessionId'), 'fixture');
    assert.equal(url.searchParams.getAll('api_key').length, 1);
    requests.push(message.method);
    if (message.method === 'initialize') {
      assert.equal(message.params.protocolVersion, '2024-11-05');
      sse(stream, 'message', reply(message, { protocolVersion: '2024-11-05', capabilities: { tools: {} } }));
    } else if (message.method === 'notifications/initialized') {
      assert.equal(Object.hasOwn(message, 'id'), false);
    } else {
      assert.equal(message.method, 'tools/list');
      assert.deepEqual(message.params, {});
      sse(stream, 'message', reply(message, { tools: [tool] }));
    }
    res.writeHead(202).end();
  });
  const tools = await client.list({ transport: 'sse', url: origin + '/sse?workspace=studio', tokenQuery: 'api_key', token },
    AbortSignal.timeout(4000));
  assert.deepEqual(tools, [tool]);
  assert.deepEqual(requests, ['initialize', 'notifications/initialized', 'tools/list']);
});

test('legacy MCP SSE reports stream closure during discovery', async (t) => {
  let stream;
  const origin = await fixture(t, (req, res, message) => {
    if (req.method === 'GET') {
      stream = res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      sse(stream, 'endpoint', '/messages');
      return;
    }
    res.writeHead(202).end();
    if (message.method === 'initialize') {
      sse(stream, 'message', reply(message, { protocolVersion: '2024-11-05', capabilities: { tools: {} } }));
    }
    if (message.method === 'tools/list') stream.end();
  });
  await assert.rejects(client.list({ transport: 'sse', url: origin + '/sse' },
    AbortSignal.timeout(4000)), /MCP SSE 连接已结束/);
});

test('legacy MCP SSE rejects a different origin before forwarding credentials', async (t) => {
  let forwarded = 0;
  const other = await fixture(t, (_req, res) => {
    forwarded++;
    res.writeHead(202).end();
  });
  const origin = await fixture(t, (req, res) => {
    assert.equal(req.method, 'GET');
    assert.equal(new URL(req.url, 'http://fixture.invalid').searchParams.get('api_key'), 'fixture-secret');
    const stream = res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    sse(stream, 'endpoint', other + '/messages');
  });
  await assert.rejects(client.list({
    transport: 'sse', url: origin + '/sse', tokenQuery: 'api_key', token: 'fixture-secret'
  }, AbortSignal.timeout(4000)), /MCP SSE 消息地址必须和连接地址同源/);
  assert.equal(forwarded, 0);
});

test('streamable MCP attaches a custom API key header to the session', async (t) => {
  const requests = [];
  const origin = await fixture(t, (req, res, message) => {
    assert.equal(req.headers['x-fixture-api-key'], 'fixture-secret');
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.url, '/mcp');
    requests.push(message?.method || req.method);
    if (message?.method === 'initialize') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'MCP-Session-Id': 'fixture' });
      return res.end(reply(message, { protocolVersion: '2025-11-25', capabilities: { tools: {} } }));
    }
    assert.equal(req.headers['mcp-session-id'], 'fixture');
    if (message?.method === 'tools/list') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(reply(message, { tools: [tool] }));
    }
    res.writeHead(204).end();
  });
  const tools = await client.list({
    transport: 'http', url: origin + '/mcp', tokenHeader: 'X-Fixture-API-Key', token: 'fixture-secret'
  }, AbortSignal.timeout(4000));
  assert.deepEqual(tools, [tool]);
  assert.deepEqual(requests, ['initialize', 'notifications/initialized', 'tools/list', 'DELETE']);
});
