import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

const MAX_RESPONSE = 128 * 1024
const TIMEOUT = 15000
const SESSION_AGE = 10 * 60 * 1000
const SECRETS_IN_QUERY = /^(?:key|ak|token|auth|authorization|(?:api|access|refresh|id)[_.-]?(?:key|token)|(?:client[_.-]?)?secret|password|code|code_verifier|assertion)$/i

function oauthError(message, code = 502, oauthCode = undefined) {
  return Object.assign(new Error(message), { code, oauthCode })
}

function parseUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f\\#]/.test(value)) return null
  try {
    const result = new URL(value)
    return result.username || result.password || result.hash ? null : result
  } catch { return null }
}

function publicHost(host) {
  const name = host.replace(/^\[|\]$|\.$/g, '').toLowerCase()
  if (isIP(name) === 4) {
    const [a, b, c] = name.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 ||
      a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2)) ||
      a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) ||
      a === 203 && b === 0 && c === 113)
  }
  if (isIP(name) === 6) return /^[23][\da-f]{3}:/.test(name) && !/^(?:2001:db8:|2002:|3fff:)/.test(name)
  return name.includes('.') && !/(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)$/.test(name)
}

function remoteUrl(value, { query = false } = {}) {
  const url = parseUrl(value)
  if (!url || url.protocol !== 'https:' || !publicHost(url.hostname) ||
      (!query && url.search) || [...url.searchParams.keys()].some(key => SECRETS_IN_QUERY.test(key))) {
    throw oauthError('MCP OAuth 服务地址必须是无凭据的公开 HTTPS URL', 400)
  }
  return url
}

function localRedirect(value) {
  const url = parseUrl(value)
  if (!url || url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      !url.port || url.search) throw oauthError('OAuth 回调必须使用随机端口的本机回环地址', 400)
  return url.href
}

function resourceId(url) {
  return url.pathname === '/' ? url.origin : url.href
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function changesPath(url, path) {
  return url.origin + path
}

function authorizationMetadata(issuer) {
  const path = issuer.pathname === '/' ? '' : issuer.pathname
  const oidc = '/.well-known/openid-configuration'
  return [...new Set([
    changesPath(issuer, '/.well-known/oauth-authorization-server' + path),
    changesPath(issuer, oidc + path),
    changesPath(issuer, path.replace(/\/$/, '') + oidc)
  ])]
}

// Split authentication challenges on commas outside quoted parameter values.
function bearerChallenge(header) {
  if (typeof header !== 'string' || header.length > 8192) return {}
  const bearer = []
  let fields
  for (const part of header.match(/(?:[^,"]+|"(?:[^"\\]|\\.)*")+/g) || []) {
    let value = part.trim()
    const scheme = /^([A-Za-z][\w+.-]*)(?:\s+(?=[^=\s])([\s\S]+)|$)/.exec(value)
    if (scheme) {
      fields = scheme[1].toLowerCase() === 'bearer' ? Object.create(null) : null
      if (fields) bearer.push(fields)
      value = scheme[2] || ''
    }
    if (!fields || !value) continue
    const setting = /^([a-z\d_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s"]+))$/i.exec(value)
    if (!setting) continue
    const key = setting[1].toLowerCase()
    if (Object.hasOwn(fields, key)) throw oauthError('MCP OAuth 挑战包含重复参数')
    fields[key] = setting[2] === undefined ? setting[3] : setting[2].replace(/\\(.)/g, '$1')
  }
  return bearer.find(fields => fields.resource_metadata) || bearer[0] || {}
}

function scopeValue(value) {
  if (value === undefined || value === '') return ''
  if (typeof value !== 'string' || value.length > 2048 ||
      !/^[\x21\x23-\x5b\x5d-\x7e]+(?: +[\x21\x23-\x5b\x5d-\x7e]+)*$/.test(value)) {
    throw oauthError('MCP OAuth 权限范围格式无效')
  }
  return [...new Set(value.split(/ +/))].join(' ')
}

function opaque(value, max = 8192) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && /^[\x21-\x7e]+$/.test(value)
}

function tokens(doc, previous) {
  const { access_token, refresh_token, token_type, expires_in, scope } = doc
  if (!opaque(access_token) || (typeof token_type !== 'string' || token_type.toLowerCase() !== 'bearer') ||
      refresh_token !== undefined && !opaque(refresh_token)) {
    throw oauthError('MCP OAuth 令牌响应无效')
  }
  const lifetime = typeof expires_in === 'string' && /^\d{1,12}$/.test(expires_in) ? Number(expires_in) : expires_in
  if (lifetime !== undefined && (!Number.isSafeInteger(lifetime) || lifetime < 0 ||
      !Number.isSafeInteger(Date.now() + lifetime * 1000))) throw oauthError('MCP OAuth 令牌有效期无效')
  return {
    accessToken: access_token,
    refreshToken: refresh_token ?? previous.refreshToken ?? '',
    expiresAt: lifetime === undefined ? null : Date.now() + lifetime * 1000,
    tokenEndpoint: previous.tokenEndpoint,
    clientId: previous.clientId,
    resource: previous.resource,
    issuer: previous.issuer,
    scope: scope === undefined ? previous.scope : scopeValue(scope)
  }
}

export function createMcpOAuth({ fetcher = fetch } = {}) {
  const exchanged = new WeakSet()

  async function request(url, signal, options = {}) {
    let response
    try {
      response = await fetcher(url.href, { ...options, signal, redirect: 'error' })
    } catch {
      throw oauthError('无法连接到 MCP OAuth 服务', signal.aborted ? 504 : 502)
    }
    if (response.redirected || response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => {})
      throw oauthError('MCP OAuth 服务返回了重定向')
    }
    return response
  }

  async function document(url, signal, options, { optional = false } = {}) {
    const response = await request(url, signal, {
      ...options, headers: { Accept: 'application/json', ...options?.headers }
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      if (optional && [404, 405, 410].includes(response.status)) return null
      if (options?.method === 'POST' && response.status === 400) {
        throw oauthError('MCP OAuth 服务拒绝了注册或令牌请求，请重新授权或检查客户端配置', 401, 'request_rejected')
      }
      throw oauthError('MCP OAuth 服务响应 HTTP ' + response.status, response.status === 401 ? 401 : 502)
    }
    const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
    if (!response.body || !/^application\/(?:json|[\w.+-]+\+json)$/.test(type || '') ||
        Number(response.headers.get('content-length')) > MAX_RESPONSE) {
      await response.body?.cancel().catch(() => {})
      throw oauthError('MCP OAuth 元数据或令牌响应格式无效')
    }
    const stream = response.body.getReader()
    const chunks = []
    let bytes = 0
    try {
      for (;;) {
        const { value, done } = await stream.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > MAX_RESPONSE) throw oauthError('MCP OAuth 响应过大')
        chunks.push(value)
      }
      const data = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'))
      if (!object(data)) throw oauthError('MCP OAuth 响应必须是 JSON 对象')
      return data
    } catch (error) {
      if (error.oauthCode || error.code >= 400 && error.code <= 599) throw error
      throw oauthError('无法解析 MCP OAuth 响应', signal.aborted ? 504 : 502)
    } finally {
      await stream.cancel().catch(() => {})
      stream.releaseLock()
    }
  }

  async function protectedResource(endpoint, signal) {
    const accept = 'application/json, text/event-stream'
    let reply = await request(endpoint, signal, {
      method: 'POST', headers: { Accept: accept, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
        protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'IKUN Studio', version: '1' }
      } })
    })
    if (reply.status === 405) {
      await reply.body?.cancel().catch(() => {})
      reply = await request(endpoint, signal, { headers: { Accept: accept } })
    }
    const challenge = reply.status === 401 ? reply.headers.get('www-authenticate') : ''
    await reply.body?.cancel().catch(() => {})
    const { resource_metadata: metadata, scope } = bearerChallenge(challenge)
    const endpointResource = resourceId(endpoint)
    const root = changesPath(endpoint, '/.well-known/oauth-protected-resource')
    const candidates = metadata ? [[remoteUrl(metadata, { query: true }), endpointResource]] : [
      [remoteUrl(root + (endpoint.pathname === '/' ? '' : endpoint.pathname)), endpointResource],
      ...(endpoint.pathname === '/' ? [] : [[remoteUrl(root), endpoint.origin]])
    ]
    for (const [url, expectedResource] of candidates) {
      const settings = await document(url, signal, undefined, { optional: !metadata })
      if (!settings) continue
      if (resourceId(remoteUrl(settings.resource)) !== expectedResource ||
          !Array.isArray(settings.authorization_servers) || !settings.authorization_servers.length ||
          settings.signed_metadata !== undefined ||
          (Array.isArray(settings.bearer_methods_supported) && !settings.bearer_methods_supported.includes('header'))) {
        throw oauthError('MCP 资源元数据与服务地址不匹配，或未声明可用的 OAuth 服务')
      }
      return {
        resource: endpointResource, servers: settings.authorization_servers.slice(0, 4),
        scope: scopeValue(scope ?? (Array.isArray(settings.scopes_supported) ? settings.scopes_supported.join(' ') : undefined))
      }
    }
    throw oauthError('该 MCP 服务未公开可用的 OAuth 资源元数据', 400, 'discovery_unavailable')
  }

  async function authorizationServer(servers, signal) {
    for (const issuer of servers) {
      const server = remoteUrl(issuer)
      for (const candidate of authorizationMetadata(server)) {
        const metadata = await document(remoteUrl(candidate), signal, undefined, { optional: true })
        if (!metadata) continue
        if (metadata.issuer !== issuer) throw oauthError('OAuth 服务返回了不匹配的 issuer')
        if (!Array.isArray(metadata.code_challenge_methods_supported) ||
            !metadata.code_challenge_methods_supported.includes('S256')) {
          throw oauthError('此 OAuth 服务未声明 PKCE S256，无法安全登录', 400, 'pkce_unavailable')
        }
        if ((Array.isArray(metadata.response_types_supported) && !metadata.response_types_supported.includes('code')) ||
            (Array.isArray(metadata.token_endpoint_auth_methods_supported) && !metadata.token_endpoint_auth_methods_supported.includes('none'))) {
          throw oauthError('此 OAuth 服务未公开桌面应用授权方式', 400, 'public_client_unavailable')
        }
        return metadata
      }
    }
    throw oauthError('找不到可用的 OAuth 授权服务器元数据', 400, 'discovery_unavailable')
  }

  async function clientRegistration(clientId, metadata, redirectUri, signal) {
    if (clientId !== undefined && clientId !== '') {
      if (!opaque(clientId, 1024)) throw oauthError('OAuth 客户端 ID 无效', 400)
      return clientId
    }
    if (!metadata.registration_endpoint) {
      throw oauthError('此服务需要已注册的公开 OAuth 客户端 ID', 400, 'client_id_required')
    }
    const grants = ['authorization_code']
    if (metadata.grant_types_supported?.includes('refresh_token')) grants.push('refresh_token')
    const registration = await document(remoteUrl(metadata.registration_endpoint, { query: true }), signal, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'IKUN Studio', redirect_uris: [redirectUri], grant_types: grants,
        response_types: ['code'], token_endpoint_auth_method: 'none'
      })
    })
    if (!opaque(registration.client_id, 1024) ||
        (registration.token_endpoint_auth_method != null && registration.token_endpoint_auth_method !== 'none') ||
        (registration.client_secret && registration.token_endpoint_auth_method !== 'none') ||
        (Array.isArray(registration.redirect_uris) && !registration.redirect_uris.includes(redirectUri))) {
      throw oauthError('此服务需要已注册的公开 OAuth 客户端 ID', 400, 'client_id_required')
    }
    return registration.client_id
  }

  async function tokenRequest(flow, form) {
    if (!opaque(flow.clientId, 1024)) throw oauthError('OAuth 客户端 ID 无效', 400)
    remoteUrl(flow.resource)
    remoteUrl(flow.issuer)
    const tokenUrl = remoteUrl(flow.tokenEndpoint, { query: true })
    const body = new URLSearchParams({ ...form, client_id: flow.clientId, resource: flow.resource })
    if ([...body.keys()].some(key => tokenUrl.searchParams.has(key))) {
      throw oauthError('MCP OAuth 令牌端点地址含有重复的授权参数', 400)
    }
    const doc = await document(tokenUrl, AbortSignal.timeout(TIMEOUT), {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    })
    return tokens(doc, flow)
  }

  return {
    async begin({ endpoint, redirectUri, clientId } = {}) {
      const target = remoteUrl(endpoint)
      const redirect = localRedirect(redirectUri)
      const signal = AbortSignal.timeout(TIMEOUT)
      const { resource, servers, scope } = await protectedResource(target, signal)
      const metadata = await authorizationServer(servers, signal)
      const authorizationUrl = remoteUrl(metadata.authorization_endpoint, { query: true })
      const tokenEndpoint = remoteUrl(metadata.token_endpoint, { query: true }).href
      const registeredId = await clientRegistration(clientId, metadata, redirect, signal)
      const state = randomBytes(32).toString('base64url')
      const codeVerifier = randomBytes(32).toString('base64url')
      const challenge = createHash('sha256').update(codeVerifier).digest('base64url')
      for (const [name, value] of Object.entries({
        response_type: 'code', client_id: registeredId, redirect_uri: redirect,
        state, code_challenge_method: 'S256', code_challenge: challenge, resource
      })) authorizationUrl.searchParams.set(name, value)
      if (scope) authorizationUrl.searchParams.set('scope', scope)
      else authorizationUrl.searchParams.delete('scope')
      return {
        authorizationUrl: authorizationUrl.href, state, codeVerifier, redirectUri: redirect,
        issuer: metadata.issuer, requireIssuer: metadata.authorization_response_iss_parameter_supported === true,
        tokenEndpoint, clientId: registeredId, resource, scope, createdAt: Date.now()
      }
    },

    async exchange(session, { code, issuer, state } = {}) {
      if (!object(session) || !opaque(state, 256) || !opaque(session.state, 256) || state.length !== session.state.length ||
          !timingSafeEqual(Buffer.from(state), Buffer.from(session.state)) ||
          !Number.isSafeInteger(session.createdAt) || Math.abs(Date.now() - session.createdAt) > SESSION_AGE ||
          exchanged.has(session)) {
        throw oauthError('OAuth 登录请求已过期或状态不匹配', 400, 'state_mismatch')
      }
      if (issuer == null ? session.requireIssuer : issuer !== session.issuer) {
        throw oauthError('OAuth 回调来自其他授权服务器', 400, 'issuer_mismatch')
      }
      if (!opaque(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(session.codeVerifier ?? '')) {
        throw oauthError('OAuth 登录缺少有效授权码', 400)
      }
      const redirect = localRedirect(session.redirectUri)
      exchanged.add(session)
      return tokenRequest(session, {
        grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: session.codeVerifier
      })
    },

    async refresh(credentials) {
      if (!opaque(credentials?.refreshToken)) throw oauthError('MCP OAuth 需要重新登录', 401, 'reauthorization_required')
      return tokenRequest(credentials, { grant_type: 'refresh_token', refresh_token: credentials.refreshToken })
    }
  }
}
