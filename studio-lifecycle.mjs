// 后端进程的生命周期：
// 1. 桌面窗口（ikun.exe）退出或崩溃后，后端跟着退出，不再留下没人管的旧后端（旧后端会让新界面连到旧接口而卡住）。
// 2. 源码运行时，程序文件更新后自动换成新代码：先检查新代码能加载，再起一个新进程接替同一个端口，旧进程退出。
import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** 源码目录里会影响后端的文件：根目录的 .mjs 和 package.json。 */
export function codeStamp(root) {
  let latest = 0
  let names = []
  try { names = readdirSync(root).filter((name) => name.endsWith('.mjs') || name === 'package.json') } catch { return 0 }
  for (const name of names) {
    try { latest = Math.max(latest, statSync(join(root, name)).mtimeMs) } catch {}
  }
  return latest
}

const run = (file, args, options) => new Promise((resolve) => {
  execFile(file, args, { encoding: 'utf8', windowsHide: true, ...options }, (error, stdout, stderr) => resolve({ status: error ? (error.code ?? 1) : 0, stderr, error }))
})

/**
 * 检查新代码：语法检查每个 .mjs，再确认 server.mjs 引用的每个名字在对应模块里都存在。返回错误说明，没有问题返回空字符串。
 * 全部异步执行：检查期间后台照常响应界面请求（以前同步检查几十个文件，Windows 上会让后台停住十几秒，界面看起来像死机）。
 */
export async function preflight(root, nodePath = process.execPath) {
  const files = readdirSync(root).filter((name) => name.endsWith('.mjs'))
  const queue = [...files]
  let problem = ''
  const worker = async () => {
    while (queue.length && !problem) {
      const name = queue.shift()
      const check = await run(nodePath, ['--check', join(root, name)], { timeout: 20000 })
      if (check.status !== 0 && !problem) problem = name + '：' + String(check.stderr || check.error?.message || '语法错误').split('\n').filter(Boolean).slice(0, 3).join(' ')
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (problem) return problem
  const source = readFileSync(join(root, 'server.mjs'), 'utf8')
  const wanted = [...source.matchAll(/^import \{([^}]*)\} from '(\.\/[^']+)'/gm)].map((m) => ({ file: m[2], names: m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean) }))
  const script = 'const wanted = ' + JSON.stringify(wanted) + ';const root = ' + JSON.stringify(pathToFileURL(root + '/').href) + ';' +
    'for (const w of wanted) { const m = await import(new URL(w.file, root)); for (const n of w.names) if (!(n in m)) { console.error(w.file + " 缺少导出 " + n); process.exit(2) } }'
  const loaded = await run(nodePath, ['--input-type=module', '-e', script], { timeout: 30000, cwd: root })
  if (loaded.status !== 0) return String(loaded.stderr || loaded.error?.message || '模块加载失败').split('\n').filter(Boolean).slice(0, 3).join(' ')
  return ''
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

/**
 * 启动看护。options:
 *  root            源码目录
 *  sourceMode      是否源码运行（SEA 单文件不自动换代码）
 *  hostPid         桌面窗口进程号；它退出后后端退出（0 表示不看护）
 *  loadedConfigVars 源自配置文件的变量名，子进程会从文件重新读取这些值
 *  busy()          有导出等长任务在跑时返回 true，这时先不换代码
 *  shutdown()      关闭服务（停止监听、定时器），返回 Promise
 */
export function startLifecycle({ root, sourceMode, hostPid = 0, loadedConfigVars = [], busy = () => false, shutdown, log = console }) {
  const timers = []
  if (hostPid > 0 && hostPid !== process.pid) {
    const watch = setInterval(() => {
      if (alive(hostPid)) return
      log.log('IKUN Studio：桌面窗口已经退出，后端随之关闭')
      void Promise.resolve(shutdown()).finally(() => process.exit(0))
    }, 3000)
    watch.unref()
    timers.push(watch)
  }
  if (sourceMode && existsSync(join(root, 'server.mjs'))) {
    const started = codeStamp(root)
    let seen = started
    let stableSince = 0
    let failedStamp = 0
    let checking = false
    const check = setInterval(async () => {
      if (checking) return
      const now = codeStamp(root)
      if (now === started || now === failedStamp) return
      if (now !== seen) { seen = now; stableSince = Date.now(); return }
      // 文件写完后再等几秒，避免拿到写了一半的代码
      if (Date.now() - stableSince < 5000 || busy()) return
      checking = true
      let problem
      try { problem = await preflight(root) } catch (error) { problem = error.message } finally { checking = false }
      // 检查期间文件又变了：等它稳定后重新检查
      if (codeStamp(root) !== now) return
      if (problem) {
        failedStamp = now
        log.warn('IKUN Studio：程序文件已更新，但新代码没通过检查，继续用当前版本运行：' + problem)
        return
      }
      clearInterval(check)
      log.log('IKUN Studio：程序文件已更新，正在切换到新版本…')
      const canonical = (name) => process.platform === 'win32' ? name.toUpperCase() : name
      const loaded = new Set(loadedConfigVars.map(canonical))
      const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !loaded.has(canonical(name))))
      env.IKUN_RESTART_WAIT = '1'
      env.IKUN_HOST_PID = String(hostPid || '')
      const child = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
        cwd: process.cwd(), detached: true, stdio: 'ignore', windowsHide: true, env
      })
      child.unref()
      void Promise.resolve(shutdown()).finally(() => setTimeout(() => process.exit(0), 200))
    }, 2000)
    check.unref()
    timers.push(check)
  }
  return () => timers.forEach((timer) => clearInterval(timer))
}

/** 是不是源码运行（node.exe 跑 server.mjs），而不是打包好的 ikun-core.exe。 */
export const isSourceRun = () => /^node(\.exe)?$/i.test(basename(process.execPath))
