// config/ 目录：.env 解析、优先级（进程环境变量 > .env.local > .env）、相对路径、示例文件
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { configEnvExample, loadConfigEnv, parseEnvFile, projectRoot, readEnvLayers } from '../studio-config.mjs'
import { dotEnvExample, ENV_NAMES } from '../studio-env-keys.mjs'

test('parseEnvFile：export 前缀、引号、注释、BOM', () => {
  const out = parseEnvFile('﻿# 注释\nexport A=1\nB = "x # y"\nC=\'z\'\nD=plain # tail\nbad line\nE=\n')
  assert.deepEqual(out, { A: '1', B: 'x # y', C: 'z', D: 'plain', E: '' })
})

test('loadConfigEnv：从 dist/runtime 找到项目根；.env.local 覆盖 .env；进程变量优先；路径按项目根解析', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ikun-config-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'server.mjs'), '')
  await mkdir(join(root, 'dist', 'runtime'), { recursive: true })
  await mkdir(join(root, 'config'))
  await writeFile(join(root, 'config', '.env'), 'IKUN_PORT=6000\nIKUN_HOME=./my-data\nIKUN_GATEWAY_URL=http://a/v1\nKEEP=from-file\nEMPTY=\nikun_config_dir=./ignored\n')
  await writeFile(join(root, 'config', '.env.local'), 'IKUN_GATEWAY_URL=http://b/v1\n')
  assert.equal(projectRoot(join(root, 'dist', 'runtime')), root)
  const env = { KEEP: 'from-process' }
  const out = loadConfigEnv({ start: join(root, 'dist', 'runtime'), env })
  assert.equal(out.dir, join(root, 'config'))
  assert.equal(out.paths.envExampleFile, join(root, 'config', '.env.example'))
  assert.equal(env.IKUN_PORT, '6000')
  assert.equal(env.IKUN_HOME, join(root, 'my-data'))
  assert.equal(env.IKUN_GATEWAY_URL, 'http://b/v1', '.env.local 优先')
  assert.equal(env.KEEP, 'from-process', '进程环境变量优先')
  assert.ok(!('EMPTY' in env), '空值不写入')
  assert.ok(!('IKUN_CONFIG_DIR' in env) && !('ikun_config_dir' in env), '配置根目录应由启动进程决定')
  assert.deepEqual(out.files.map((f) => f.names.length), [6, 1])
  assert.ok(!JSON.stringify(out).includes('http://b/v1'), '返回值只有变量名')
})

test('Windows 配置文件按不区分大小写的变量名合并', () => {
  const { values, origins } = readEnvLayers(['base', 'local'], {
    exists: () => true,
    read: (path) => path === 'base' ? 'OPENAI_API_KEY=unused-fixture' : 'openai_api_key=',
    caseInsensitive: true
  })
  assert.equal(values.OPENAI_API_KEY, '')
  assert.equal(origins.OPENAI_API_KEY, 'local')
})

test('configEnvExample：包含运行、网关和服务商变量，全部注释掉', () => {
  const text = configEnvExample(dotEnvExample())
  for (const name of ['IKUN_PORT', 'IKUN_GATEWAY_URL', 'IKUN_GATEWAY_PROTOCOL', ...ENV_NAMES]) assert.match(text, new RegExp('^# ' + name + '=$', 'm'))
  assert.deepEqual(Object.keys(parseEnvFile(text)), [], '示例里没有生效的行')
})
