import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/tui"
import plugin, { resolveHeight } from "../src/tui"

interface Command {
  slash?: { name: string }
  run: () => void
}

/** 用最小桩替代宿主：只记录槽位注册数与注册的 keymap 指令。 */
function host(options: Record<string, unknown> = {}) {
  const state = { visible: true }
  const view = { claims: 0, commands: [] as Command[] }
  const context = {
    options,
    data: { on: () => () => {} },
    storage: {
      memory: () => [state, (mutate: (draft: typeof state) => void) => mutate(state)],
    },
    ui: {
      slot: () => {
        view.claims += 1
        return () => {
          view.claims -= 1
        }
      },
      toast: { show: () => {} },
    },
    keymap: {
      layer: (factory: () => { commands?: readonly Command[] }) => {
        view.commands = [...(factory().commands ?? [])]
      },
    },
  } as unknown as Context
  return { context, state, view }
}

describe("height 配置", () => {
  test("未配置或 -1 时自适应", () => {
    expect(resolveHeight(undefined)).toBe(-1)
    expect(resolveHeight(-1)).toBe(-1)
  })

  test("正数按固定高度处理，非法值退回自适应", () => {
    expect(resolveHeight(10)).toBe(10)
    expect(resolveHeight(1)).toBe(3)
    expect(resolveHeight(99)).toBe(30)
    expect(resolveHeight("10")).toBe(-1)
  })
})

describe("thinking 面板开关", () => {
  test("启动时注册槽位", () => {
    const { context, view } = host()
    const cleanup = plugin.setup(context) as () => void
    expect(view.claims).toBe(1)
    cleanup()
  })

  test("斜杠指令在显示与隐藏之间切换，隐藏时注销槽位", () => {
    const { context, state, view } = host()
    plugin.setup(context)
    const command = view.commands.find((item) => item.slash?.name === "thinking-sidebar")
    expect(command).toBeDefined()

    command!.run()
    expect(state.visible).toBe(false)
    expect(view.claims).toBe(0)

    command!.run()
    expect(state.visible).toBe(true)
    expect(view.claims).toBe(1)
  })

  test("卸载时注销槽位", () => {
    const { context, view } = host()
    const cleanup = plugin.setup(context) as () => void
    cleanup()
    expect(view.claims).toBe(0)
  })

  test("只注册一个独特的斜杠指令名", () => {
    const { context, view } = host()
    plugin.setup(context)
    expect(view.commands.map((item) => item.slash?.name)).toEqual(["thinking-sidebar"])
  })
})
