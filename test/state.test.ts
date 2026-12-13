// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009

import { describe, expect, test } from "bun:test"
import { applyReasoning, type Thinking } from "../src/state"

const limits = { now: 1, maxChars: 1_000, maxSessions: 4 }

function empty() {
  return {} as Record<string, Thinking>
}

describe("applyReasoning", () => {
  test("started 建立一轮空思考", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    expect(stored.ses_1).toMatchObject({ text: "", phase: "thinking", ordinal: 0 })
  })

  test("delta 追加文本", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "先看" },
      limits,
    )
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "代码" },
      limits,
    )
    expect(stored.ses_1.text).toBe("先看代码")
  })

  test("没有 started 的 delta 也能开始新一轮", () => {
    const stored = empty()
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "片段" },
      limits,
    )
    expect(stored.ses_1).toMatchObject({ text: "片段", phase: "thinking" })
  })

  test("ordinal 变大时重置，不清空上一轮的残留", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "旧内容" },
      limits,
    )
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 1 }, limits)
    expect(stored.ses_1).toMatchObject({ text: "", phase: "thinking", ordinal: 1 })
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 1, delta: "新内容" },
      limits,
    )
    expect(stored.ses_1.text).toBe("新内容")
  })

  test("重复的 started 保留已累积内容", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "内容" },
      limits,
    )
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    expect(stored.ses_1.text).toBe("内容")
  })

  test("丢弃迟到的旧片段", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 1 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 1, delta: "当前" },
      limits,
    )
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "过期" },
      limits,
    )
    expect(stored.ses_1.text).toBe("当前")
  })

  test("ended 用完整文本收尾，之后保留内容", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "半截" },
      limits,
    )
    applyReasoning(
      stored,
      "ended",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, text: "完整内容" },
      limits,
    )
    expect(stored.ses_1).toMatchObject({ text: "完整内容", phase: "done" })
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "迟到" },
      limits,
    )
    expect(stored.ses_1.text).toBe("完整内容")
  })

  test("ended 缺少文本时用已累积内容兜底", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "内容" },
      limits,
    )
    applyReasoning(
      stored,
      "ended",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, text: "" },
      limits,
    )
    expect(stored.ses_1).toMatchObject({ text: "内容", phase: "done" })
  })

  test("新消息 ID 的思考会重置", () => {
    const stored = empty()
    applyReasoning(stored, "started", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 3 }, limits)
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 3, delta: "旧" },
      limits,
    )
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_2", ordinal: 0, delta: "新" },
      limits,
    )
    expect(stored.ses_1).toMatchObject({ text: "新", messageID: "msg_2", ordinal: 0 })
  })

  test("文本只保留尾部", () => {
    const stored = empty()
    applyReasoning(
      stored,
      "delta",
      { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "0123456789abcdef" },
      { ...limits, maxChars: 10 },
    )
    expect(stored.ses_1.text).toBe("6789abcdef")
  })

  test("按会话数上限淘汰最旧的思考", () => {
    const stored = empty()
    for (const [index, id] of ["a", "b", "c"].entries()) {
      applyReasoning(
        stored,
        "started",
        { sessionID: `ses_${id}`, assistantMessageID: "msg_1", ordinal: 0 },
        { ...limits, now: index + 1, maxSessions: 2 },
      )
    }
    expect(Object.keys(stored).sort()).toEqual(["ses_b", "ses_c"])
  })
})
