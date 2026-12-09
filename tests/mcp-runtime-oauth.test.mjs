import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { createStudio } from '../studio-runtime.mjs'

test('MCP OAuth is saved sealed, refreshes once across concurrent discovery, and labels tools', async () => {
  const initial = { accessToken: 'fixture-original-secret', refreshToken: 'fixture-renewal-secret', expiresAt: 1 }
  let saved
  let refreshes = 0
  const studio = createStudio({
    read: () => null,
    save: (state) => { saved = state },
    newId: randomUUID,
    media: () => [],
    seal: (text) => Buffer.from(text).toString('base64'),
    open: (text) => Buffer.from(text, 'base64').toString('utf8')
  }, {
    oauth: {
      async refresh(credentials) {
        assert.equal(credentials.refreshToken, initial.refreshToken)
        refreshes++
        return { ...credentials, accessToken: 'fixture-renewed-secret', expiresAt: Date.now() + 300000 }
      }
    },
    mcp: {
      async list(target) {
        assert.equal(target.token, 'fixture-renewed-secret')
        assert.equal(target.url, 'https://mcp.example.test/mcp')
        return [{ name: 'search_web' }, { name: 'generateVideo' }, { name: 'list_files' }, { name: 'hello' }]
      }
    }
  })
  const preset = { id: 'fixture', name: 'OAuth fixture', url: 'https://mcp.example.test/mcp' }
  const connection = studio.bindMcpOAuth(preset, initial)
  assert.equal(connection.auth, 'oauth')
  assert.equal(connection.oauthAuthorized, true)
  assert.ok(!Object.hasOwn(connection, 'oauth') && !Object.hasOwn(connection, 'token'))
  assert.ok(saved.mcpServers[0].oauth)
  assert.doesNotMatch(JSON.stringify(saved), /fixture-(original|renewal)-secret/)
  const [first, second] = await Promise.all([studio.listMcp(connection.id), studio.listMcp(connection.id)])
  assert.deepEqual(first, second)
  assert.deepEqual(first.tools.map((tool) => tool.category), ['search', 'creative', 'files', 'other'])
  assert.equal(refreshes, 1)
  assert.doesNotMatch(JSON.stringify(studio.summary()), /fixture-(renewed|renewal)-secret/)
  assert.equal(studio.bindMcpOAuth(preset, { ...initial, expiresAt: null }).id, connection.id)
})
