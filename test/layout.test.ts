import { describe, expect, test } from "bun:test"
import { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import { fitPanelHeight } from "../src/tui"

/** 复刻宿主侧栏：标题 + 可滚动内容区（多条内容 + 本插件面板）+ 页脚。 */
async function sidebar(preceding: number[], viewport: number) {
  const { renderer, renderOnce } = await createTestRenderer({ width: 60, height: viewport + 5 })
  const root = new BoxRenderable(renderer, { width: "100%", height: "100%", flexDirection: "column" })
  root.add(new BoxRenderable(renderer, { height: 2, flexShrink: 0 }))
  const scroll = new ScrollBoxRenderable(renderer, { flexGrow: 1, minHeight: 0 })
  const content = new BoxRenderable(renderer, { flexShrink: 0, gap: 1, paddingRight: 1 })
  for (const height of preceding) {
    content.add(new BoxRenderable(renderer, { height, flexShrink: 0 }))
  }
  const panel = new BoxRenderable(renderer, { flexDirection: "column", flexShrink: 0 })
  panel.add(new BoxRenderable(renderer, { height: 1, flexShrink: 0 }))
  const body = new BoxRenderable(renderer, { height: 3, flexShrink: 0 })
  panel.add(body)
  content.add(panel)
  scroll.add(content)
  root.add(scroll)
  root.add(new BoxRenderable(renderer, { height: 2, flexShrink: 0 }))
  renderer.root.add(root)

  await renderOnce()
  return { renderer, renderOnce, scroll, body, panel }
}

describe("面板高度自适应", () => {
  test("填满侧栏滚动区在其它内容之后剩下的空间", async () => {
    const view = await sidebar([3, 4], 30)
    const expected = fitPanelHeight(view.scroll.viewport.height, view.panel.getLayout().top)
    expect(expected).toBe(view.scroll.viewport.height - 9 - 1)

    view.body.height = expected
    await view.renderOnce()

    // 面板总高（标题 + 正文）刚好顶到视口底部。
    expect(view.panel.getLayout().top + view.panel.getLayout().height).toBe(view.scroll.viewport.height)
    view.renderer.destroy()
  })

  test("其它内容已占满视口时保留最小高度", async () => {
    const view = await sidebar([20, 20], 30)
    const height = fitPanelHeight(view.scroll.viewport.height, view.panel.getLayout().top)
    expect(height).toBe(3)
    view.renderer.destroy()
  })
})
