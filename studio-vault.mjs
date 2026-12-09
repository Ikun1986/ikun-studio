const SECRET_FIELDS = new Set(['apiKey', 'apiSecret', 'accessKey', 'token'])
const DPAPI_PREFIX = 'dpapi:v1:'
const DPAPI_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Security',
  "$inputText = [Console]::In.ReadToEnd()",
  "$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser",
  "$context = [Text.Encoding]::UTF8.GetBytes('IKUN Studio model credential v1')",
  "if ($env:IKUN_DPAPI_OP -eq 'unprotect-many') {",
  "  $out = @()",
  "  $items = ConvertFrom-Json -InputObject $inputText",
  "  foreach ($item in $items) { $out += [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($item),$context,$scope)) }",
  "  [Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "  [Console]::Write((ConvertTo-Json -InputObject @($out) -Compress))",
  "} elseif ($env:IKUN_DPAPI_OP -eq 'protect') {",
  "  $bytes = [Text.Encoding]::UTF8.GetBytes($inputText)",
  "  [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes,$context,$scope)))",
  "} else {",
  "  $bytes = [Convert]::FromBase64String($inputText)",
  "  [Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "  [Console]::Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$context,$scope)))",
  "}"
].join('\n')

export function createVault(execFileSync, join) {
  const decrypted = new Map()
  const ciphertext = new Map()
  function dpapi(value, op) {
    if (process.platform !== 'win32') throw new Error('此版本的密钥保护需要 Windows DPAPI')
    const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    try {
      return execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
        Buffer.from("[Console]::InputEncoding = [Text.Encoding]::UTF8\n" + DPAPI_SCRIPT, 'utf16le').toString('base64')], {
        input: value, encoding: 'utf8', timeout: 12000,
        windowsHide: true, env: { ...process.env, IKUN_DPAPI_OP: op }, stdio: ['pipe', 'pipe', 'pipe']
      })
    } catch {
      throw new Error(op === 'protect'
        ? 'Windows DPAPI 无法保护密钥。配置未写入，请在当前 Windows 账号下重试。'
        : 'Windows DPAPI 无法打开密钥。请使用原 Windows 账号，或重新配置相应连接。')
    }
  }
  function protect(value) {
    if (!value || value.startsWith(DPAPI_PREFIX)) return value
    if (ciphertext.has(value)) return ciphertext.get(value)
    const result = DPAPI_PREFIX + dpapi(value, 'protect')
    ciphertext.set(value, result)
    decrypted.set(result, value)
    return result
  }
  function unprotect(value) {
    if (!value.startsWith(DPAPI_PREFIX)) return value
    if (decrypted.has(value)) return decrypted.get(value)
    const result = dpapi(value.slice(DPAPI_PREFIX.length), 'unprotect')
    ciphertext.set(result, value)
    decrypted.set(value, result)
    return result
  }
  // 一次 PowerShell 解开所有还没解开的密钥：逐个解开时每个密钥都要启动一次 PowerShell（约 1 秒），连接多了启动会卡很久
  function unprotectMany(values) {
    const pending = [...new Set(values.filter((value) => typeof value === 'string' && value.startsWith(DPAPI_PREFIX) && !decrypted.has(value)))]
    if (pending.length < 2) return
    try {
      const out = JSON.parse(String(dpapi(JSON.stringify(pending.map((value) => value.slice(DPAPI_PREFIX.length))), 'unprotect-many')).replace(/^\uFEFF/, '').trim())
      if (!Array.isArray(out) || out.length !== pending.length) return
      pending.forEach((value, index) => {
        if (typeof out[index] !== 'string') return
        decrypted.set(value, out[index])
        ciphertext.set(out[index], value)
      })
    } catch { /* 批量失败时退回逐个解开，好让出错的那个单独报错 */ }
  }
  function secretsOf(settings) {
    const values = []
    const collect = (record) => { for (const [key, value] of Object.entries(record || {})) if (SECRET_FIELDS.has(key)) values.push(value) }
    for (const kind of ['text', 'image', 'video']) collect(settings?.[kind])
    for (const records of Object.values(settings?.connections || {})) if (Array.isArray(records)) records.forEach(collect)
    return values
  }
  const fields = (record, fn) => Object.fromEntries(Object.entries(record || {}).map(([key, value]) => [
    key, SECRET_FIELDS.has(key) && typeof value === 'string' && value ? fn(value) : value
  ]))
  function transform(settings, fn) {
    return {
      ...settings,
      ...Object.fromEntries(['text', 'image', 'video'].filter((kind) => settings[kind])
        .map((kind) => [kind, fields(settings[kind], fn)])),
      ...(settings.connections ? { connections: Object.fromEntries(Object.entries(settings.connections)
        .filter(([, value]) => Array.isArray(value)).map(([kind, records]) => [kind, records.map((record) => fields(record, fn))])) } : {})
    }
  }
  return {
    protect, unprotect,
    seal: (settings) => transform(settings, protect),
    open: (settings) => { unprotectMany(secretsOf(settings)); return transform(settings, unprotect) }
  }
}
