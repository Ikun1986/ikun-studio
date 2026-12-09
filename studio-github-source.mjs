import { githubSkills } from './studio-github-skills.mjs';

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 10_000;
const githubBlob = 'https://github.com/';
const githubRaw = 'https://raw.githubusercontent.com/';
const catalog = new Map(githubSkills.map(({ id, repo, path, url }) => [id, { id, repo, path, url }]));

function sourceError(code, message, cause) {
  return Object.assign(new Error(message, { cause }), { code });
}

function sourceFor(entry) {
  const source = catalog.get(entry?.id);
  if (!source || source.repo !== entry.repo || source.url !== entry.url) {
    throw sourceError(404, '未找到登记的 GitHub 技能');
  }
  const repoParts = source.repo.split('/');
  const validSegment = (part) => /^[a-zA-Z0-9_.-]+$/.test(part) && part !== '.' && part !== '..';
  const blobPrefix = githubBlob + source.repo + '/blob/';
  if (repoParts.length !== 2 || !repoParts.every(validSegment) || !source.url.startsWith(blobPrefix)) {
    throw sourceError(502, 'GitHub 技能来源不符合要求');
  }
  const path = source.url.slice(blobPrefix.length);
  const parts = path.split('/');
  const directory = source.path || parts.slice(1, -1).join('/');
  const suffix = '/' + directory + '/SKILL.md';
  if (parts.length < 3 || !parts.every(validSegment) || !directory || !path.endsWith(suffix) ||
      path.length === suffix.length || (entry.path != null && entry.path !== directory)) {
    throw sourceError(502, 'GitHub 技能文件路径不符合要求');
  }
  return { ...source, rawUrl: githubRaw + source.repo + '/' + path };
}

function scalarText(value) {
  const text = value.trim();
  if (/^["']/.test(text)) {
    const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')[ \t]*(?:#.*)?$/.exec(text);
    return (quoted?.[1] ?? quoted?.[2] ?? '').trim();
  }
  if (/^[\[\]{}!&*]/.test(text)) return '';
  return text.replace(/(?:^|[ \t]+)#.*$/, '').trim();
}

function skillName(content) {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!match) return '';
  const lines = match[1].split(/\r?\n/);
  const nameFields = lines.filter((line) => /^name[ \t]*:/.test(line));
  const descriptionIndex = lines.findIndex((line) => /^description[ \t]*:/.test(line));
  if (nameFields.length !== 1 || descriptionIndex < 0 ||
      lines.slice(descriptionIndex + 1).some((line) => /^description[ \t]*:/.test(line))) return '';

  const name = scalarText(nameFields[0].slice(nameFields[0].indexOf(':') + 1));
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) return '';
  const descriptionLine = lines[descriptionIndex];
  const description = scalarText(descriptionLine.slice(descriptionLine.indexOf(':') + 1));
  if (/^[|>](?:[1-9][+-]?|[+-][1-9]?)?$/.test(description)) {
    for (const line of lines.slice(descriptionIndex + 1)) {
      if (line.trim() && !/^[ \t]/.test(line)) break;
      if (/^ +\S/.test(line)) return name;
    }
    return '';
  }
  return description && !/^(?:~|null|true|false)$/i.test(description) ? name : '';
}

async function readSkillResponse(response, rawUrl) {
  if (response.status !== 200 || response.redirected || (response.url && response.url !== rawUrl) ||
      Number(response.headers.get('content-length')) > MAX_BYTES || !response.body) {
    if (response.body) void response.body.cancel().catch(() => {});
    throw sourceError(502, '无法读取 GitHub 技能文件，或文件超过 512 KB');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw sourceError(502, 'GitHub 技能文件超过 512 KB');
      chunks.push(value);
    }
    finished = true;
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
  } finally {
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function fetchGithubSkill(entry, fetcher = fetch) {
  const source = sourceFor(entry);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let content;
  try {
    const response = await fetcher(source.rawUrl, {
      signal, redirect: 'error', credentials: 'omit',
      headers: { Accept: 'text/plain' }
    });
    content = await readSkillResponse(response, source.rawUrl);
  } catch (error) {
    if (signal.aborted) throw sourceError(504, '读取 GitHub 技能文件超时', error);
    if (error?.code === 502) throw error;
    throw sourceError(502, '无法读取 GitHub 技能文件或内容不是有效的 UTF-8', error);
  }
  const name = !content.includes('\0') && skillName(content);
  if (!name) throw sourceError(502, 'GitHub 技能文件缺少有效的 name 或 description');
  return { content, url: source.url, dir: source.id, name };
}
