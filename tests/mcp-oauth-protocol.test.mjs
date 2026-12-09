import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createMcpOAuth } from '../studio-mcp-oauth.mjs'

const resource = 'https://mcp.example/skills/mcp'
const issuer = 'https://auth.example/tenant'
const tokenEndpoint = 'https://auth.example/tenant/token'
const redirectUri = 'http://127.0.0.1:18743/oauth/callback'
const prm = 'https://metadata.example/mcp'
const asPrefix = 'https://auth.example/.well-known/oauth-authorization-server/tenant'
const oidcPath = issuer + '/.well-known/openid-configuration'
const notFound = () => new Response(null, { status: 404 })
const advertised = (fields = {}) => ({
  issuer, authorization_endpoint: issuer + '/authorize?audience=tools',
  token_endpoint: tokenEndpoint, code_challenge_methods_supported: ['S256'],
  response_types_supported: ['code'], token_endpoint_auth_methods_supported: ['none'],
  ...fields
})

function fixture(routes) {
  const calls = []
  const oauth = createMcpOAuth({ fetcher: async (url, options) => {
    const method = options.method || 'GET'
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    calls.push({ url, method, body: options.body })
    const result = routes(url, options)
    assert.notEqual(result, undefined, 'Unexpected request: ' + method + ' ' + url)
    return result
  } })
  return { oauth, calls }
}

test('MCP OAuth discovers a Bearer challenge, registers a public client and exchanges PKCE', async () => {
  let refreshed = false
  const { oauth, calls } = fixture((url, options) => {
    if (url === resource) {
      assert.equal(JSON.parse(options.body).method, 'initialize')
      return new Response(null, { status: 401, headers: {
        'WWW-Authenticate': 'Basic realm="one,two", Bearer realm=mcp, scope="tools:read assets:read", resource_metadata="' + prm + '"'
      } })
    }
    if (url === prm) return Response.json({
      resource, authorization_servers: [issuer], scopes_supported: ['all:write'],
      bearer_methods_supported: ['header']
    })
    if (url === asPrefix || url === 'https://auth.example/.well-known/openid-configuration/tenant') return notFound()
    if (url === oidcPath) return Response.json(advertised({
      registration_endpoint: issuer + '/register', grant_types_supported: ['authorization_code', 'refresh_token'],
      authorization_response_iss_parameter_supported: true
    }))
    if (url === issuer + '/register') {
      assert.deepEqual(JSON.parse(options.body), {
        client_name: 'IKUN Studio', redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
        token_endpoint_auth_method: 'none'
      })
      return Response.json({ client_id: 'test-public-client', token_endpoint_auth_method: 'none', redirect_uris: [redirectUri] },
        { status: 201 })
    }
    if (url === tokenEndpoint) {
      assert.equal(options.headers['Content-Type'], 'application/x-www-form-urlencoded')
      const form = new URLSearchParams(options.body)
      assert.equal(form.get('resource'), resource)
      assert.equal(form.get('client_id'), 'test-public-client')
      if (form.get('grant_type') === 'refresh_token') {
        assert.equal(form.get('refresh_token'), 'fixture-refresh')
        assert.equal(form.has('code'), false)
        assert.equal(form.has('code_verifier'), false)
        refreshed = true
        return Response.json({ access_token: 'fixture-renewed', token_type: 'Bearer' })
      }
      assert.equal(form.get('grant_type'), 'authorization_code')
      assert.equal(form.get('code'), 'fixture-callback')
      assert.equal(form.get('redirect_uri'), redirectUri)
      assert.equal(form.get('code_verifier'), session.codeVerifier)
      return Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600 })
    }
  })
  const session = await oauth.begin({ endpoint: resource, redirectUri })
  const authorization = new URL(session.authorizationUrl)
  assert.equal(authorization.pathname, '/tenant/authorize')
  assert.deepEqual(Object.fromEntries(authorization.searchParams), {
    audience: 'tools', response_type: 'code', client_id: 'test-public-client', redirect_uri: redirectUri,
    state: session.state, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(session.codeVerifier).digest('base64url'),
    resource, scope: 'tools:read assets:read'
  })
  assert.match(session.state, /^[\w-]{43}$/)
  assert.equal(authorization.searchParams.has('code_verifier'), false)

  await assert.rejects(oauth.exchange(session, { code: 'fixture-callback', issuer, state: 'mismatch' }),
    { oauthCode: 'state_mismatch' })
  await assert.rejects(oauth.exchange(session, { code: 'fixture-callback', state: session.state }),
    { oauthCode: 'issuer_mismatch' })
  await assert.rejects(oauth.exchange(session, { code: 'fixture-callback', issuer: issuer + '/', state: session.state }),
    { oauthCode: 'issuer_mismatch' })
  assert.equal(calls.filter(call => call.url === tokenEndpoint).length, 0)

  const token = await oauth.exchange(session, { code: 'fixture-callback', issuer, state: session.state })
  assert.equal(token.accessToken, 'fixture-access')
  assert.equal(token.refreshToken, 'fixture-refresh')
  assert.equal(token.scope, 'tools:read assets:read')
  assert.ok(token.expiresAt > Date.now() + 3500000)
  assert.equal(Object.hasOwn(token, 'codeVerifier'), false)
  await assert.rejects(oauth.exchange(session, { code: 'fixture-callback', issuer, state: session.state }),
    { oauthCode: 'state_mismatch' })
  const renew = await oauth.refresh(token)
  assert.equal(refreshed, true)
  assert.equal(renew.accessToken, 'fixture-renewed')
  assert.equal(renew.refreshToken, token.refreshToken)
  assert.equal(renew.expiresAt, null)
})

test('MCP OAuth falls back to root PRM while targeting the intended MCP endpoint', async () => {
  const { oauth, calls } = fixture((url, options) => {
    if (url === resource) return new Response(null, { status: options.method === 'POST' ? 405 : 401 })
    if (url === 'https://mcp.example/.well-known/oauth-protected-resource/skills/mcp') return notFound()
    if (url === 'https://mcp.example/.well-known/oauth-protected-resource') {
      return Response.json({ resource: 'https://mcp.example/', authorization_servers: [issuer], scopes_supported: ['read'] })
    }
    if (url === asPrefix) return Response.json(advertised())
  })
  const session = await oauth.begin({ endpoint: resource, redirectUri, clientId: 'preset-client' })
  assert.equal(session.resource, resource)
  assert.equal(session.clientId, 'preset-client')
  assert.equal(new URL(session.authorizationUrl).searchParams.get('scope'), 'read')
  assert.deepEqual(calls.filter(call => call.url === resource).map(call => call.method), ['POST', 'GET'])
  await assert.rejects(oauth.begin({ endpoint: resource, redirectUri }), { oauthCode: 'client_id_required' })
})

test('OIDC path discovery preserves the authority with an issuer path beginning in //', async () => {
  const pathIssuer = 'https://auth.example//name.example/tenant'
  const { oauth, calls } = fixture((url) => {
    if (url === resource) return new Response(null, { status: 401, headers: {
      'WWW-Authenticate': 'Bearer resource_metadata="' + prm + '"'
    } })
    if (url === prm) return Response.json({ resource, authorization_servers: [pathIssuer] })
    if (url === pathIssuer + '/.well-known/openid-configuration') return Response.json(advertised({ issuer: pathIssuer }))
    if (url.startsWith('https://auth.example/.well-known/')) return notFound()
  })
  const session = await oauth.begin({ endpoint: resource, redirectUri, clientId: 'preset-client' })
  assert.equal(session.issuer, pathIssuer)
  assert.equal(calls.at(-1).url, pathIssuer + '/.well-known/openid-configuration')
  assert.ok(calls.every(call => new URL(call.url).hostname !== 'name.example'))
})

test('MCP OAuth rejects insecure URLs and private metadata before making requests', async () => {
  const { oauth, calls } = fixture((url) => {
    if (url === resource) return new Response(null, { status: 401, headers: {
      'WWW-Authenticate': 'Bearer resource_metadata="https://[::ffff:127.0.0.1]/private"'
    } })
  })
  for (const endpoint of [
    'http://mcp.example/mcp', 'https://0x7f000001/mcp', 'https://169.254.169.254',
    'https://10.0.0.3', 'https://172.16.0.3', 'https://192.168.0.1', 'https://[fd00::1]',
    'https://svc.internal', 'https://user:secret@mcp.example/mcp', resource + '?token=private', resource + '#'
  ]) await assert.rejects(oauth.begin({ endpoint, redirectUri }), { code: 400 })
  await assert.rejects(oauth.begin({ endpoint: resource, redirectUri: 'http://mcp.example:18743/callback' }), { code: 400 })
  assert.equal(calls.length, 0)
  await assert.rejects(oauth.begin({ endpoint: resource, redirectUri }), { code: 400 })
  assert.equal(calls.length, 1)
})

test('MCP OAuth blocks redirects, unrelated metadata, unavailable PKCE, and oversized documents', async () => {
  const challenge = () => new Response(null, { status: 401, headers: {
    'WWW-Authenticate': 'Bearer resource_metadata="' + prm + '"'
  } })
  const cases = new Map([
    ['redirect', {
      response: new Response(null, { status: 302, headers: { location: 'https://other.example' } }),
      error: /重定向/
    }],
    ['resource mismatch', {
      response: Response.json({ resource: 'https://other.example', authorization_servers: [issuer] }),
      error: /元数据与服务地址不匹配/
    }],
    ['issuer mismatch', {
      metadata: advertised({ issuer: 'https://other.example' }),
      error: /不匹配的 issuer/
    }],
    ['no PKCE', {
      metadata: advertised({ code_challenge_methods_supported: ['plain'] }),
      error: /PKCE S256/
    }],
    ['oversized', {
      response: Response.json({ value: 'x'.repeat(150000) }),
      error: /过大/
    }]
  ])
  for (const [name, { response, metadata, error }] of cases) {
    const { oauth } = fixture((url) => {
      if (url === resource) return challenge()
      if (url === prm) return response ?? Response.json({ resource, authorization_servers: [issuer] })
      if (url === asPrefix) return Response.json(metadata)
    })
    await assert.rejects(oauth.begin({ endpoint: resource, redirectUri, clientId: 'fixture' }), error, name)
  }
})
