import assert from 'node:assert/strict';
import test from 'node:test';
import { MCP_PRESETS } from '../studio-mcp-presets.mjs';

test('MCP presets distinguish configurable endpoints from provider guides', () => {
  const ids = new Set();
  const endpoints = new Set();
  for (const preset of MCP_PRESETS) {
    assert.match(preset.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!ids.has(preset.id), 'duplicate id: ' + preset.id);
    ids.add(preset.id);
    assert.ok(['cn', 'global'].includes(preset.region), preset.id);
    assert.ok(['creative', 'search', 'productivity', 'development'].includes(preset.category), preset.id);
    assert.ok(preset.name && preset.enName && preset.description && preset.enDescription, preset.id);
    assert.equal(new URL(preset.docs).protocol, 'https:', preset.id);
    assert.ok(['bearer', 'none', 'query', 'oauth', 'manual'].includes(preset.auth), preset.id);
    assert.equal(Boolean(preset.guideOnly), preset.auth === 'manual' || (preset.auth === 'oauth' && !preset.oauthAvailable), preset.id);
    if (preset.oauthAvailable) assert.equal(preset.auth, 'oauth', preset.id);

    if (preset.auth === 'manual') {
      assert.equal(preset.url, '', preset.id);
      continue;
    }

    assert.ok(!endpoints.has(preset.url), 'duplicate endpoint: ' + preset.url);
    endpoints.add(preset.url);
    assert.ok(['http', 'sse'].includes(preset.transport), preset.id);
    const endpoint = new URL(preset.url);
    assert.equal(endpoint.protocol, 'https:', preset.id);
    assert.ok(!endpoint.password && !endpoint.username && !endpoint.search && !endpoint.hash, preset.id);
    if (preset.auth === 'query') assert.match(preset.tokenQuery, /^[a-z][\w-]*$/i, preset.id);
    if (['query', 'bearer'].includes(preset.auth)) {
      assert.ok(preset.credential && preset.enCredential, preset.id);
    }
  }
});

test('documented maps transports and OAuth-only creative providers are explicit', () => {
  const presets = new Map(MCP_PRESETS.map(preset => [preset.id, preset]));
  assert.equal(presets.get('amap').tokenQuery, 'key');
  assert.equal(presets.get('baidu-maps').tokenQuery, 'ak');
  assert.equal(presets.get('tencent-maps').transport, 'sse');
  assert.equal(presets.get('tencent-maps').tokenQuery, 'key');
  assert.equal(presets.get('runway').auth, 'oauth');
  assert.equal(presets.get('runway').oauthAvailable, true);
  assert.equal(presets.get('figma').oauthAvailable, true);
  assert.equal(presets.get('notion').oauthAvailable, true);
  assert.equal(presets.get('elevenlabs').auth, 'oauth');
  assert.equal(presets.get('elevenlabs').guideOnly, true);
  assert.equal(presets.get('deepseek').auth, 'manual');
  assert.equal(presets.get('kimi').auth, 'manual');
});
