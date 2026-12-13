// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009

/** @jsxImportSource @opentui/solid */
import { describe, expect, test } from "bun:test"
import { type Renderable, ScrollBoxRenderable } from "@opentui/core"
import { testRender, useRenderer } from "@opentui/solid"
import { createSignal } from "solid-js"
import type { Thinking } from "../src/state"
import { ThinkingPanel } from "../src/tui"

function find<T>(node: Renderable, type: abstract new (...args: never[]) => T): T | undefined {
  if (node instanceof type) return node
  for (const child of node.getChildren?.() ?? []) {
    const found = find(child, type)
    if (found) return found
  }
  return undefined
}

const theme = { text: { base: "#ffffff", muted: "#888888" } } as never

/** 面板需要宿主渲染器来逐帧读取布局；测试里从上下文取。 */
function Panel(props: { state: () => Record<string, Thinking>; height: number }) {
  const renderer = useRenderer()
  return (
    <ThinkingPanel sessionID="ses" state={props.state} theme={theme} height={props.height} renderer={renderer} />
  )
}


/** 按真实事件节奏更新 snapshot，确保文本和轮次 key 都走 Solid 的响应式更新。 */
function entry(lines: string[]): Record<string, Thinking> {
  return {
    ses: {
      text: lines.join("\n"),
      phase: "thinking",
      messageID: "msg",
      ordinal: 0,
      updated: lines.length,
    },
  }
}

describe("平滑跟随集成", () => {
  test("流式输出时持续跟随，手动滚动后暂停并在回底后恢复", async () => {
    const [state, setState] = createSignal<Record<string, Thinking>>(entry(["line 0"]))
    const setup = await testRender(
      () => <Panel state={state} height={4} />,
      { width: 40, height: 20 },
    )
    const box = find(setup.renderer.root, ScrollBoxRenderable)
    expect(box).toBeDefined()

    const lines = Array.from({ length: 25 }, (_, index) => `line ${index}`)
    for (let count = 2; count <= lines.length; count++) {
      setState(entry(lines.slice(0, count)))
      await setup.renderOnce()
      await Bun.sleep(60)
    }

    const end = Math.max(0, box!.scrollHeight - box!.viewport.height)
    const deadline = Date.now() + 4_000
    while (box!.scrollTop === 0 && Date.now() < deadline) {
      await setup.renderOnce()
      await Bun.sleep(50)
    }
    expect(end).toBeGreaterThan(0)
    expect(box!.scrollTop).toBeGreaterThan(0)
    expect(box!.scrollTop).toBeLessThanOrEqual(Math.max(0, end - 2))

    // 用户上滚后暂停跟随；继续输出也不应把位置拉回顶部。
    const manual = Math.max(0, box!.scrollTop - 3)
    box!.scrollTop = manual
    await Bun.sleep(120)
    setState(entry(lines.concat(Array.from({ length: 10 }, (_, index) => `extra ${index}`))))
    await setup.renderOnce()
    await Bun.sleep(700)
    expect(box!.scrollTop).toBe(manual)

    // 用户重新滚到底部后恢复跟随。
    box!.scrollTop = Math.max(0, box!.scrollHeight - box!.viewport.height)
    await Bun.sleep(120)
    const resumed = box!.scrollTop
    setState(entry(lines.concat(Array.from({ length: 30 }, (_, index) => `resume ${index}`))))
    await setup.renderOnce()
    await Bun.sleep(1_500)
    expect(box!.scrollTop).toBeGreaterThan(resumed)
    setup.renderer.destroy()
  })
})
