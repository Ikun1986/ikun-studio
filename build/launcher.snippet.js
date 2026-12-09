// 由 build/build.mjs 注入到 main.cjs 的启动段（此文件不参与运行，仅作构建源）
// 说明：故意不用模板字符串/箭头函数，避免跟构建脚本的字符串拼接打架。
function openBrowser(url) {
  const cp = require('node:child_process')
  const fsn = require('node:fs')
  const pathn = require('node:path')
  const log = function (msg) {
    try { fsn.appendFileSync(pathn.join(DATA, 'launch.log'), new Date().toISOString() + ' ' + msg + '\n') } catch (e) { /* 日志失败不影响 */ }
    console.log('  ' + msg)
  }
  // rundll32 是本机实测有效的默认浏览器触发器；失败再退 explorer
  const tries = [
    ['rundll32.exe', ['url.dll,FileProtocolHandler', url]],
    ['explorer.exe', [url]]
  ]
  for (let i = 0; i < tries.length; i++) {
    const cmd = tries[i][0]
    const args = tries[i][1]
    try {
      const child = cp.spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false })
      child.on('error', function (e) { log('打开浏览器失败 ' + cmd + ': ' + e.message) })
      child.unref()
      if (child.pid) {
        log('已请求打开浏览器: ' + cmd + ' pid=' + child.pid + ' url=' + url)
        return cmd
      }
      log('未能启动 ' + cmd + '，换下一个')
    } catch (e) {
      log('启动 ' + cmd + ' 异常: ' + e.message)
    }
  }
  log('全部打开方式失败，请手动访问 ' + url)
  return 'none'
}

async function findRunning(startPort) {
  for (let p = startPort; p <= startPort + 20; p++) {
    try {
      const r = await fetch('http://' + HOST + ':' + p + '/api/health', { signal: AbortSignal.timeout(700) })
      if (!r.ok) continue
      const j = await r.json()
      if (j && j.app === 'ikun-studio') return p
    } catch (e) { /* 没在跑 */ }
  }
  return 0
}

function launch(port, left) {
  server.once('error', function (err) {
    if (err.code === 'EADDRINUSE' && left > 0) return launch(port + 1, left - 1)
    console.error('启动失败:', err.message)
    process.exit(1)
  })
  server.listen(port, HOST, function () {
    const url = 'http://' + HOST + ':' + port
    console.log('')
    console.log('  ikun 视频工作台 → ' + url)
    console.log('  数据目录: ' + DATA)
    if (process.env.IKUN_NO_OPEN === '1') {
      console.log('  未自动打开浏览器（IKUN_NO_OPEN=1）')
    } else if (IS_SEA || process.env.IKUN_OPEN === '1') {
      openBrowser(url)
    } else {
      console.log('  源码模式：请手动在浏览器打开上面的地址。')
    }
    console.log('')
    if (IS_SEA) console.log('  关闭此窗口即退出工作台。')
  })
}

findRunning(PORT).then(function (running) {
  if (running > 0) {
    const url = 'http://' + HOST + ':' + running
    console.log('')
    console.log('  ikun 视频工作台已经在运行 → ' + url)
    if (process.env.IKUN_NO_OPEN !== '1') openBrowser(url)
    console.log('')
    return
  }
  launch(PORT, 20)
})
