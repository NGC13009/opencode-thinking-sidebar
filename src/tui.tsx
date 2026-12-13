/** @jsxImportSource @opentui/solid */
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009
import { BoxRenderable, CliRenderEvents, type CliRenderer, ScrollBoxRenderable, TextRenderable, TextAttributes } from "@opentui/core"
import { Plugin } from "@opencode/plugin/tui"
import type { ResolvedTheme } from "@opencode/theme/tui"
import { Show, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import { FOLLOW, SmoothFollow, scrollEnd } from "./follow"
import { applyReasoning, type ReasoningInput, type ReasoningKind, type Thinking } from "./state"

/** 合并流式片段的刷新间隔：思考 token 很密，逐条重排文本会拖慢侧栏。 */
const FLUSH_MS = 60
/** 思考文本保留上限，同时作为默认值；只兜住异常长的输出，正常思考远到不了这里。 */
const MAX_CHARS = 1_000_000
/** 内存里最多保留多少个会话的思考状态。 */
const MAX_SESSIONS = 24
/** 未配置或配置为自动时，在测到侧栏空间之前先用这个行数显示。 */
const DEFAULT_PANEL_HEIGHT = 10
/** 标题行始终存在；测量出的剩余行数都留给正文滚动区。 */
const PANEL_HEADER_ROWS = 1
/** 侧栏内容已经占满视口时，正文仍保留的最小高度。 */
const MIN_PANEL_HEIGHT = 3
/** `height` 的自动取值：跟随侧栏剩余空间。 */
const AUTO_HEIGHT = -1

/**
 * `-1` 表示自适应；其它值按 3–30 行的固定高度处理。
 * 非法输入退回自适应，避免配置错误让面板直接消失。
 */
export function resolveHeight(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return AUTO_HEIGHT
  const rows = Math.round(value)
  return rows < 0 ? AUTO_HEIGHT : Math.min(30, Math.max(MIN_PANEL_HEIGHT, rows))
}

/**
 * 面板在侧栏内容里的起点上方已有其它内容；用视口高度减去它，就能让面板正好填满
 * 侧栏剩余空间。返回值是正文滚动体的行数，测不到宿主时调用方退回默认高度。
 */
export function fitPanelHeight(viewport: number, offset: number) {
  return Math.max(MIN_PANEL_HEIGHT, viewport - offset - PANEL_HEADER_ROWS)
}

export default Plugin.define({
  id: "opencode-thinking-sidebar",
  setup(context) {
    // 默认 -1 跟随侧栏剩余空间；显式配置正数则保持固定高度。
    const height = resolveHeight(context.options.height)
    const limits = {
      now: 0,
      maxChars: option("maxChars", MAX_CHARS, 500, MAX_CHARS),
      maxSessions: MAX_SESSIONS,
    }

    const stored: Record<string, Thinking> = {}
    const [snapshot, setSnapshot] = createSignal<Record<string, Thinking>>({})
    let timer: ReturnType<typeof setTimeout> | undefined

    const flush = () => {
      timer = undefined
      setSnapshot({ ...stored })
    }
    const schedule = () => {
      if (timer === undefined) timer = setTimeout(flush, FLUSH_MS)
    }
    const apply = (kind: ReasoningKind, event: ReasoningInput, immediate = false) => {
      limits.now = Date.now()
      applyReasoning(stored, kind, event, limits)
      if (immediate) flush()
      else schedule()
    }

    const stops = [
      context.data.on("session.reasoning.started", (event) => apply("started", event.data)),
      context.data.on("session.reasoning.delta", (event) => apply("delta", event.data)),
      context.data.on("session.reasoning.ended", (event) => apply("ended", event.data, true)),
    ]

    // 在内存里保存开关状态：跨插件热重载保留，TUI 退出后恢复显示。
    const [visibility, setVisibility] = context.storage.memory("visibility", { initial: { visible: true } })
    let release: (() => void) | undefined
    // 关闭时注销整个槽位，侧栏不会留下空占位，效果与未加载本插件一致。
    const sync = () => {
      if (visibility.visible) {
        release ??= context.ui.slot({
          // 放在侧栏内容末尾；与同样 append 的插件之间由 plugins 的启用顺序决定。
          append: "sidebar.content",
          render: ({ sessionID }) => (
            <ThinkingPanel
              sessionID={sessionID}
              state={snapshot}
              theme={context.theme}
              height={height}
              renderer={context.renderer}
            />
          ),
        })
      } else if (release) {
        release()
        release = undefined
      }
    }
    sync()

    context.keymap.layer(() => ({
      // 提示符输入框、自动补全等模式都要能发现这个斜杠指令。
      mode: "global",
      commands: [
        {
          id: "opencode-thinking-sidebar.toggle",
          title: "Toggle thinking panel",
          description: "Show or hide the reasoning panel in the session sidebar",
          group: "Thinking",
          slash: { name: "thinking-sidebar" },
          run: () => {
            setVisibility((draft) => {
              draft.visible = !draft.visible
            })
            sync()
            context.ui.toast.show({
              title: "Thinking sidebar",
              message: visibility.visible ? "Panel shown" : "Panel hidden",
              variant: "info",
              duration: 1500,
            })
          },
        },
      ],
    }))

    return () => {
      for (const stop of stops) stop()
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      release?.()
      release = undefined
    }

    function option(key: string, fallback: number, min: number, max: number) {
      const value = context.options[key]
      if (typeof value !== "number" || !Number.isFinite(value)) return fallback
      return Math.min(max, Math.max(min, Math.round(value)))
    }
  },
})

export function ThinkingPanel(props: {
  sessionID: string
  state: () => Record<string, Thinking>
  theme: ResolvedTheme
  height: number
  renderer: CliRenderer
}) {
  const current = () => props.state()[props.sessionID]
  // 贴底跟随是面板自己的状态：用户上滚时暂停，回到底部或开始新一轮时恢复。
  const [following, setFollowing] = createSignal(true)
  // 自适应高度；尚未测到宿主尺寸时先按默认行数显示。
  const [fitted, setFitted] = createSignal<number>()
  let box: ScrollBoxRenderable | undefined
  let panel: BoxRenderable | undefined
  let body: TextRenderable | undefined
  let host: ScrollBoxRenderable | undefined
  // 上次贴合时看到的视口高度与面板起点；任一变化都说明可用高度变了。
  let seen: { viewport: number; top: number } | undefined
  // 平滑跟随控制器；滚动位置由它逐行推进，而不是让 scrollbox 直接贴底。
  const follower = new SmoothFollow()
  // 上一次由自动跟随写入的滚动行；用于区分用户手动滚动。
  let shown = 0

  /**
   * 侧栏内容不足一屏时，OpenTUI 会把内容高度夹到视口高度，上面的条目再变矮就收不到
   * `resize`；所以逐帧比较真实布局，变了就重新贴合。
   */
  const fit = () => {
    if (props.height !== AUTO_HEIGHT) return
    if (!panel || !host || panel.isDestroyed || host.isDestroyed) return
    const viewport = host.viewport.height
    const top = panel.getLayout().top
    if (seen?.viewport === viewport && seen.top === top) return
    seen = { viewport, top }
    setFitted(fitPanelHeight(viewport, top))
  }

  const sync = () => {
    if (props.height !== AUTO_HEIGHT) return
    const next = panel && !panel.isDestroyed ? findScrollBox(panel) : undefined
    if (next === host) return
    host = next
    seen = undefined
  }

  // 挂载或换宿主之后，下一次渲染的帧回调里才有可信的布局；固定高度不需要测量。
  if (props.height === AUTO_HEIGHT) {
    const onFrame = () => {
      sync()
      fit()
    }
    props.renderer.on(CliRenderEvents.FRAME, onFrame)
    onCleanup(() => props.renderer.off(CliRenderEvents.FRAME, onFrame))
  }

  // 写入整数滚动行，并记录自动跟随的当前位置。
  const apply = (top: number) => {
    if (!box || box.isDestroyed) return
    const row = Math.floor(top)
    if (row !== Math.floor(box.scrollTop)) box.scrollTop = row
    shown = box.scrollTop
  }

  // 文本的真实行数；内容不足一屏时 scrollbox 会把内容高度夹到视口，不能拿它测速。
  const contentRows = () => {
    if (body && !body.isDestroyed) return Math.max(0, body.scrollHeight)
    if (box && !box.isDestroyed) return Math.max(0, box.scrollHeight)
    return 0
  }

  const reset = (top: number) => {
    if (!box || box.isDestroyed) {
      follower.reset(performance.now(), 0, top)
      return
    }
    follower.reset(performance.now(), contentRows(), top)
    apply(top)
  }

  // 只有轮次真正变化时才重置；snapshot 每次刷新都会换对象，不能直接听它。
  const key = createMemo(() => {
    const entry = current()
    return entry ? `${entry.messageID}:${entry.ordinal}` : undefined
  })

  createEffect(
    on(
      key,
      (value) => {
        if (!value) return
        // 新一轮从顶部开始；内容重置后 scrollbox 自己也会夹到 0。
        setFollowing(true)
        reset(0)
      },
      { defer: true },
    ),
  )

  // 每个 tick 最多推进一行；根据真实 offset 判断用户是否接管了滚动。
  const timer = setInterval(() => {
    if (!box || box.isDestroyed) return
    const now = performance.now()
    const height = contentRows()
    const bottom = scrollEnd(height, box.viewport.height)
    const actual = box.scrollTop
    if (!following()) {
      // 用户手动滚回底部附近后恢复跟随；留出缓冲区，避免内容增长时错过贴底。
      if (actual >= bottom - FOLLOW.bufferRows) {
        setFollowing(true)
        follower.resume(now, height, actual)
        shown = actual
      }
      return
    }
    if (actual !== shown) {
      // 自动跟随没有移动 offset，说明是用户滚动或内容变短后的原生夹取。
      if (actual >= bottom - 1) {
        follower.resume(now, height, actual)
        shown = actual
      } else {
        setFollowing(false)
      }
      return
    }
    const top = follower.advance(now, height, box.viewport.height, current()?.phase === "done")
    if (top !== undefined) apply(top)
  }, FOLLOW.tickMs)

  onCleanup(() => clearInterval(timer))

  return (
    <Show when={current()}>
      {(entry: Accessor<Thinking>) => (
        <box
          ref={(value: BoxRenderable) => {
            panel = value
          }}
          flexDirection="column"
          flexShrink={0}
        >
          <text
            fg={entry().phase === "thinking" ? props.theme.text.base : props.theme.text.muted}
            attributes={entry().phase === "thinking" ? TextAttributes.BOLD : TextAttributes.DIM}
          >
            {entry().phase === "thinking" ? "Thinking…" : "Thought"}
          </text>
          <scrollbox
            ref={(value: ScrollBoxRenderable) => {
              box = value
              // Solid 在插入父节点前就调用 ref；等当前渲染结束再读布局。
              queueMicrotask(() => {
                if (!box || box.isDestroyed) return
                // 首次出现时沿用旧的贴底行为：已经有内容就直接看到末尾。
                box.afterLayout(() => {
                  if (!box || box.isDestroyed) return
                  follower.jump(performance.now(), contentRows(), box.viewport.height)
                  apply(follower.position)
                })
              })
            }}
            height={props.height === AUTO_HEIGHT ? (fitted() ?? DEFAULT_PANEL_HEIGHT) : props.height}
            flexShrink={0}
            stickyScroll={false}
            verticalScrollbarOptions={{ visible: false }}
          >
            <text
              ref={(value: TextRenderable) => {
                body = value
              }}
              fg={props.theme.text.muted}
              wrapMode="word"
            >
              {entry().text}
            </text>
          </scrollbox>
        </box>
      )}
    </Show>
  )
}

/** 宿主把槽位内容放在侧栏的滚动区里；往上找到它才能知道侧栏实际能显示多少行。 */
function findScrollBox(start: BoxRenderable) {
  for (let node = start.parent; node; node = node.parent) {
    if (node instanceof ScrollBoxRenderable) return node
  }
  return undefined
}

