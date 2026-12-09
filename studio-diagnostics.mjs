// 运行日志：把启动、警告、错误、后台卡顿、慢请求和界面报错写到 data/logs/ikun.log，出问题时有据可查。
// 日志只记录接口路径和耗时，不记录请求内容；错误文字写入前去掉密钥。
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX_BYTES = 1024 * 1024

export function createDiagnostics({ file, redact = (text) => text, now = () => new Date() } = {}) {
  let size = 0
  let ready = false
  function write(level, message) {
    try {
      if (!ready) { mkdirSync(dirname(file), { recursive: true }); size = existsSync(file) ? statSync(file).size : 0; ready = true }
      if (size > MAX_BYTES) { renameSync(file, file.replace(/\.log$/, '.old.log')); size = 0 }
      const line = now().toISOString() + ' ' + level.padEnd(5) + ' ' + redact(String(message)).replace(/\r?\n/g, ' ⏎ ').slice(0, 2000) + '\r\n'
      appendFileSync(file, line, 'utf8')
      size += Buffer.byteLength(line)
    } catch { /* 日志写不了不影响运行 */ }
  }
  const log = {
    info: (message) => write('INFO', message),
    warn: (message) => write('WARN', message),
    error: (message) => write('ERROR', message)
  }

  /** 把 console.warn / console.error 同时写进日志。 */
  function mirrorConsole() {
    for (const [name, level] of [['warn', 'warn'], ['error', 'error']]) {
      const original = console[name].bind(console)
      console[name] = (...args) => { original(...args); log[level](args.map((a) => a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a)).join(' ')) }
    }
  }

  /** 未捕获的异常只记日志不退出：后台退出后界面就只能卡在那里。 */
  function catchCrashes() {
    process.on('uncaughtException', (error) => log.error('未捕获的异常：' + (error?.stack || error)))
    process.on('unhandledRejection', (error) => log.error('未处理的 Promise 错误：' + (error?.stack || error)))
  }

  /** 后台卡顿检测：定时器迟到超过 threshold 毫秒就记下当时正在处理的请求。 */
  const active = new Map()
  let seq = 0
  function watchStalls({ interval = 500, threshold = 1500 } = {}) {
    let last = Date.now()
    const timer = setInterval(() => {
      const late = Date.now() - last - interval
      last = Date.now()
      if (late > threshold) log.warn('后台卡住了 ' + late + ' 毫秒' + (active.size ? '，当时在处理：' + [...active.values()].slice(0, 5).join('，') : ''))
    }, interval)
    timer.unref()
    return () => clearInterval(timer)
  }

  /** 记录一次请求：返回结束时调用的函数。超过 slowMs 的请求写进日志。 */
  function request(method, path, slowMs = 4000) {
    const id = ++seq
    const label = method + ' ' + path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id')
    const started = Date.now()
    active.set(id, label)
    return (status) => {
      active.delete(id)
      const took = Date.now() - started
      if (took > slowMs) log.warn('慢请求 ' + label + ' ' + took + ' 毫秒（' + status + '）')
      else if (status >= 500) log.warn('请求出错 ' + label + '（' + status + '）')
    }
  }

  return { file, log, mirrorConsole, catchCrashes, watchStalls, request }
}
