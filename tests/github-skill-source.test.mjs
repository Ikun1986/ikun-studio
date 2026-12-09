import assert from 'node:assert/strict';
import test from 'node:test';
import { githubSkills } from '../studio-github-skills.mjs';
import { fetchGithubSkill } from '../studio-github-source.mjs';

const entry = githubSkills[0];
const content = '---\nname: imagegen\ndescription: "Create #images"\n---\n# 图像生成\n';
const limit = 512 * 1024;

test('the catalog fetches the exact public raw file and retains the readable source URL', async () => {
  for (const item of githubSkills) {
    const result = await fetchGithubSkill(item, async (url, options) => {
      assert.equal(url, item.url.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/'));
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.ok(options.signal instanceof AbortSignal);
      return new Response(content);
    });
    assert.deepEqual(result, { content, url: item.url, dir: item.id, name: 'imagegen' });
  }
});

test('unverified repositories, paths and URLs are rejected before fetch', async () => {
  for (const invalid of [
    { ...entry, id: 'github-unknown' },
    { ...entry, repo: 'untrusted/skills' },
    { ...entry, path: '../imagegen' },
    { ...entry, url: entry.url + '?download=1' },
    { ...entry, url: entry.url.replace('github.com', 'github.example') },
    { ...entry, url: entry.url.replace('/imagegen/', '/%2e%2e/') }
  ]) {
    await assert.rejects(fetchGithubSkill(invalid, () => assert.fail('fetch must not run')),
      (error) => [404, 502].includes(error.code) && !error.cause);
  }
});

test('redirect, partial and spoofed responses are rejected', async () => {
  const redirected = Object.defineProperty(new Response(content), 'redirected', { value: true });
  const spoofed = Object.defineProperty(new Response(content), 'url', { value: 'https://example.com/SKILL.md' });
  for (const response of [Response.redirect('https://example.com'), redirected, spoofed,
    new Response(content, { status: 206 })]) {
    await assert.rejects(fetchGithubSkill(entry, async () => response), { code: 502 });
  }
});

test('the local limit covers the response header and actual streamed bytes', async () => {
  await assert.rejects(fetchGithubSkill(entry, async () => new Response(content,
    { headers: { 'Content-Length': limit + 1 } })), { code: 502 });
  let canceled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(limit));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() { canceled = true; }
  });
  await assert.rejects(fetchGithubSkill(entry, async () => new Response(stream,
    { headers: { 'Content-Length': 1 } })), { code: 502 });
  assert.equal(canceled, true);
});

test('UTF-8 and required frontmatter are validated', async () => {
  const block = '\ufeff---\r\nname: imagegen\r\ndescription: >-\r\n  Create and edit images.\r\n---\r\n# Uses\r\n';
  const result = await fetchGithubSkill(entry, async () => new Response(block));
  assert.equal(result.content, block.slice(1));
  assert.equal(result.name, 'imagegen');
  for (const invalid of [
    '<html>not Markdown</html>',
    '---\nname: missing-description\n---\n',
    '---\nname: imagegen\nname: duplicate\ndescription: text\n---\n',
    '---\nname: imagegen\ndescription: >\n---\n',
    '---\nname: imagegen\ndescription: [one, two]\n---\n',
    content + '\0',
    Buffer.concat([Buffer.from(content), Buffer.from([0xc3, 0x28])])
  ]) {
    await assert.rejects(fetchGithubSkill(entry, async () => new Response(invalid)), { code: 502 });
  }
});

test('expired fetch requests get a timeout error', async (t) => {
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    assert.equal(ms, 10_000);
    return AbortSignal.abort();
  });
  await assert.rejects(fetchGithubSkill(entry, async (_url, options) => {
    options.signal.throwIfAborted();
  }), { code: 504 });
});
