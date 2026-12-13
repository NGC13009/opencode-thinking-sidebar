/** @jsxImportSource @opentui/solid */
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009
import { describe, expect, test } from "bun:test"
import { type Renderable, ScrollBoxRenderable } from "@opentui/core"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal } from "solid-js"
import type { Thinking } from "../src/state"
import { ThinkingPanel } from "../src/tui"

const theme = { text: { base: "#ffffff", muted: "#888888" } } as never

/** 面板需要宿主渲染器逐帧读取布局；测试里从上下文取。 */
function Panel(props: { state: () => Record<string, Thinking> }) {
  const renderer = useRenderer()
  return <ThinkingPanel sessionID="ses" state={props.state} theme={theme} height={-1} renderer={renderer} />
}

function collect(node: Renderable, out: ScrollBoxRenderable[] = []) {
  if (node instanceof ScrollBoxRenderable) out.push(node)
  for (const child of node.getChildren?.() ?? []) collect(child, out)
  return out
}

function entry(lines: number): Record<string, Thinking> {
  return {
    ses: {
      text: Array.from({ length: lines }, (_, index) => `line ${index}`).join("\n"),
      phase: "thinking",
      messageID: "msg",
      ordinal: 0,
      updated: lines,
    },
  }
}

/** 复刻宿主侧栏：标题 + 可滚动内容（上方会话条目 + 本插件面板）+ 页脚。 */
async function sidebar(filler: number) {
  const state = createSignal<Record<string, Thinking>>(entry(200))[0]
  let fillerBox!: Renderable
  const setup = await testRender(
    () => (
      <box flexDirection="column" width="100%" height="100%">
        <box height={2} flexShrink={0} />
        <scrollbox flexGrow={1} minHeight={0}>
          <box flexShrink={0} gap={1} paddingRight={1}>
            <box
              height={filler}
              flexShrink={0}
              ref={(value: Renderable) => {
                fillerBox = value
              }}
            />
            <Panel state={state} />
          </box>
        </scrollbox>
        <box height={2} flexShrink={0} />
      </box>
    ),
    { width: 60, height: 30 },
  )
  // 等布局稳定后再取元素；面板正文很长，内部滚动不影响自己的高度。
  const boxes = collect(setup.renderer.root)
  const host = boxes[0]!
  const panel = boxes[1]!.parent!
  const settle = async () => {
    for (let frame = 0; frame < 3; frame++) await setup.renderOnce()
  }
  await settle()
  return { host, panel, fillerBox, setup, settle }
}

/** 面板正文加上标题行后正好顶到侧栏视口底部，说明可用空间被完整利用。 */
function filled(host: ScrollBoxRenderable, panel: Renderable) {
  return panel.getLayout().top + panel.getLayout().height === host.viewport.height
}

describe("面板高度随侧栏可用空间自适应", () => {
  test("上方条目变矮时立刻占用多出来的空间", async () => {
    const view = await sidebar(6)
    expect(filled(view.host, view.panel)).toBe(true)

    // 内容高度会一直夹在视口高度上，不会触发任何 resize 事件。
    view.fillerBox.height = 1
    await view.settle()
    expect(filled(view.host, view.panel)).toBe(true)
    view.setup.renderer.destroy()
  })

  test("终端变高变矮都重新贴合", async () => {
    const view = await sidebar(6)
    expect(filled(view.host, view.panel)).toBe(true)

    view.setup.resize(60, 40)
    await view.settle()
    expect(filled(view.host, view.panel)).toBe(true)

    view.setup.resize(60, 18)
    await view.settle()
    expect(filled(view.host, view.panel)).toBe(true)
    view.setup.renderer.destroy()
  })
})
