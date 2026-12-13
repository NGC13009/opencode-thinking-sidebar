// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009

export type Phase = "thinking" | "done"

export interface Thinking {
  text: string
  phase: Phase
  messageID: string
  ordinal: number
  updated: number
}

export type ReasoningKind = "started" | "delta" | "ended"

export interface ReasoningInput {
  sessionID: string
  assistantMessageID: string
  ordinal: number
  delta?: string
  text?: string
}

export interface ReasoningLimits {
  now: number
  maxChars: number
  maxSessions: number
}

/**
 * 把一条思考事件并入按会话保存的状态。
 *
 * 同一 assistantMessageID + ordinal 视为同一轮思考：started 只重置一次，
 * delta 顺序追加，ended 用完整文本收尾并停在 done（不折叠）。
 * ordinal 变大或消息 ID 变化意味着一轮新的思考，直接重置。
 */
export function applyReasoning(
  stored: Record<string, Thinking>,
  kind: ReasoningKind,
  input: ReasoningInput,
  limits: ReasoningLimits,
) {
  const { sessionID, assistantMessageID: messageID, ordinal } = input
  const current = stored[sessionID]
  const same = current?.messageID === messageID && current.ordinal === ordinal

  if (kind === "started") {
    // 重放或重复的 started 不能清掉本轮已经累积的内容。
    if (same) return
    stored[sessionID] = { text: "", phase: "thinking", messageID, ordinal, updated: limits.now }
  } else if (kind === "delta") {
    if (current?.messageID === messageID) {
      // 迟到的旧片段，或结束之后才到的尾部片段。
      if (ordinal < current.ordinal) return
      if (same && current.phase === "done") return
    }
    stored[sessionID] = {
      text: tail(same ? current.text + (input.delta ?? "") : (input.delta ?? ""), limits.maxChars),
      phase: "thinking",
      messageID,
      ordinal,
      updated: limits.now,
    }
  } else {
    if (current?.messageID === messageID && ordinal < current.ordinal) return
    stored[sessionID] = {
      text: tail(input.text || (same ? current.text : ""), limits.maxChars),
      phase: "done",
      messageID,
      ordinal,
      updated: limits.now,
    }
  }

  prune(stored, limits.maxSessions)
}

/** 只保留文本尾部；面板只显示底部，更长的历史没有意义。 */
function tail(text: string, maxChars: number) {
  if (text.length <= maxChars) return text
  const slice = text.slice(text.length - maxChars)
  const newline = slice.indexOf("\n")
  return newline >= 0 && newline < 200 ? slice.slice(newline + 1) : slice
}

function prune(stored: Record<string, Thinking>, maxSessions: number) {
  const ids = Object.keys(stored)
  if (ids.length <= maxSessions) return
  ids.sort((a, b) => stored[a].updated - stored[b].updated)
  for (const id of ids.slice(0, ids.length - maxSessions)) delete stored[id]
}
