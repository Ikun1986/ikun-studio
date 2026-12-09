// 创作工作流、节点画布、第三方 API、ComfyUI 与数据看板的 HTTP 路由。
export function registerWorkflowRoutes(route, { workbench, monitor }) {
  const id = '([\\w-]+)'
  const r = (method, path, handler) => route(method, new RegExp('^/api/' + path + '$'), handler)

  // 策划与短片
  r('GET', 'workbench', async () => workbench.summary())
  r('PUT', 'workbench/settings', async ({ body }) => workbench.saveSettings(body))
  r('POST', 'workbench/plans', async ({ body }) => workbench.createPlan(body))
  r('GET', 'workbench/plans/' + id, async ({ params }) => workbench.getPlan(params[0]))
  r('PATCH', 'workbench/plans/' + id, async ({ params, body }) => workbench.updatePlan(params[0], body))
  r('DELETE', 'workbench/plans/' + id, async ({ params }) => workbench.deletePlan(params[0]))
  r('POST', 'workbench/plans/' + id + '/ai', async ({ params, body }) => workbench.aiPlan(params[0], body))
  r('POST', 'workbench/plans/' + id + '/generate', async ({ params, body }) => workbench.generate(params[0], body))
  r('POST', 'workbench/plans/' + id + '/compose', async ({ params, body }) => workbench.compose(params[0], body))
  r('POST', 'workbench/films', async ({ body }) => workbench.createFilm(body))
  // 角色与风格库
  r('PUT', 'workbench/library', async ({ body }) => workbench.saveLibraryItem(body))
  r('DELETE', 'workbench/library/' + id, async ({ params }) => workbench.removeLibraryItem(params[0]))

  // 剪辑
  r('POST', 'workbench/renders', async ({ body }) => workbench.createRender(body))
  r('POST', 'workbench/renders/' + id + '/cancel', async ({ params }) => workbench.cancelRender(params[0]))
  r('DELETE', 'workbench/renders/' + id, async ({ params }) => workbench.removeRender(params[0]))
  r('GET', 'workbench/assets/' + id + '/probe', async ({ params }) => workbench.probe(params[0]))
  r('POST', 'workbench/frame', async ({ body }) => workbench.frame(body))
  r('POST', 'workbench/audio', async ({ body }) => workbench.extractAudio(body))

  // 节点画布
  r('GET', 'workbench/nodes', async () => workbench.nodeCatalog())
  r('POST', 'workbench/canvases', async ({ body }) => workbench.createCanvas(body))
  r('GET', 'workbench/canvases/' + id, async ({ params }) => workbench.getCanvas(params[0]))
  r('PUT', 'workbench/canvases/' + id, async ({ params, body }) => workbench.saveCanvas(params[0], body))
  r('DELETE', 'workbench/canvases/' + id, async ({ params }) => workbench.deleteCanvas(params[0]))
  r('POST', 'workbench/canvases/' + id + '/run', async ({ params, body }) => workbench.runGraph(params[0], body))
  r('GET', 'workbench/canvases/' + id + '/run', async ({ params }) => workbench.graphStatus(params[0]))
  r('POST', 'workbench/canvases/' + id + '/stop', async ({ params }) => workbench.stopGraph(params[0]))

  // 第三方 API 与 ComfyUI
  r('GET', 'workbench/apis', async () => ({ apis: workbench.listApis() }))
  r('POST', 'workbench/apis', async ({ body }) => workbench.saveApi(body))
  r('PUT', 'workbench/apis/' + id, async ({ params, body }) => workbench.saveApi({ ...body, id: params[0] }))
  r('DELETE', 'workbench/apis/' + id, async ({ params }) => workbench.removeApi(params[0]))
  r('POST', 'workbench/apis/' + id + '/test', async ({ params, body }) => workbench.testApi(params[0], body))
  r('POST', 'workbench/apis/curl', async ({ body }) => workbench.importCurl(body))
  r('PUT', 'workbench/comfy', async ({ body }) => workbench.comfyCheck(body))
  r('GET', 'workbench/comfy', async () => workbench.comfyCheck({}))
  r('POST', 'workbench/comfy/analyze', async ({ body }) => workbench.comfyAnalyze(body))

  // 数据看板
  r('GET', 'monitor', async () => monitor.summary())
  r('POST', 'monitor/ingest', async ({ body }) => monitor.ingest(body))
  r('PUT', 'monitor/(douyin|xiaohongshu|bilibili|youtube)/settings', async ({ params, body }) => monitor.configure(params[0], body))
  r('POST', 'monitor/(douyin|xiaohongshu|bilibili|youtube)/sync', async ({ params }) => monitor.sync(params[0]))
  r('DELETE', 'monitor/(douyin|xiaohongshu|bilibili|youtube)', async ({ params }) => monitor.clear(params[0]))
}
