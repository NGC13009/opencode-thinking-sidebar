// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009

import { describe, expect, test } from "bun:test"
import { FOLLOW, SmoothFollow, scrollEnd } from "../src/follow"

/** 以固定行速持续追加内容，返回最后一次可见的整数滚动行。 */
function stream(follow: SmoothFollow, from: number, to: number, height: number, rate: number, viewport: number) {
  let visible = Math.floor(follow.position)
  for (let now = from; now <= to; now += FOLLOW.tickMs) {
    const grown = height + ((now - from) / 1000) * rate
    const top = follow.advance(now, grown, viewport, false)
    if (top !== undefined) {
      expect(top).toBeGreaterThanOrEqual(visible)
      expect(top - visible).toBeLessThanOrEqual(1)
      visible = top
    }
  }
  return visible
}

describe("SmoothFollow", () => {
  test("内容未溢出时停在顶部", () => {
    const follow = new SmoothFollow()
    follow.reset(0, 5)
    for (let now = FOLLOW.tickMs; now <= 2_000; now += FOLLOW.tickMs) {
      expect(follow.advance(now, 5, 10, false)).toBeUndefined()
    }
    expect(follow.position).toBe(0)
  })

  test("滚动时每个 tick 最多推进一行", () => {
    const follow = new SmoothFollow()
    follow.reset(0, 0)
    const visible = stream(follow, FOLLOW.tickMs, 5_000, 0, 10, 10)
    expect(visible).toBeGreaterThan(20)
    expect(visible).toBeLessThanOrEqual(scrollEnd(50, 10) - FOLLOW.bufferRows)
  })

  test("填满视口并多出缓冲区后立即按填充期平均速度起步", () => {
    const follow = new SmoothFollow()
    const viewport = 10
    follow.reset(0, 0)
    // 20 行/秒：填满 10 行并多出 2 行缓冲区需要 0.6 秒。
    for (let now = FOLLOW.tickMs; now <= 600; now += FOLLOW.tickMs) {
      follow.advance(now, (now / 1000) * 20, viewport, false)
    }
    expect(follow.velocity).toBeCloseTo(20, 1)
  })

  test("填充期不足最短窗口时先等窗口，再按总内容估速", () => {
    const follow = new SmoothFollow()
    const viewport = 4
    follow.reset(0, 0)
    // 16 行/秒：填满 4 行 + 2 行缓冲区只要 0.375 秒，低于 500ms 的最短窗口。
    for (let now = FOLLOW.tickMs; now <= 540; now += FOLLOW.tickMs) {
      follow.advance(now, (now / 1000) * 16, viewport, false)
    }
    expect(follow.velocity).toBeCloseTo(16, 1)
  })

  test("速度调整间隔不低于 2 秒，单次幅度低于 20%", () => {
    const follow = new SmoothFollow()
    follow.reset(0, 0)
    let last = 0
    let changedAt = 0
    let previous = 0
    for (let now = FOLLOW.tickMs; now <= 30_000; now += FOLLOW.tickMs) {
      // 前 10 秒 4 行/秒，之后 12 行/秒，迫使速度重估。
      const height = now <= 10_000 ? (now / 1000) * 4 : 40 + ((now - 10_000) / 1000) * 12
      follow.advance(now, height, 10, false)
      const speed = follow.velocity
      if (speed === last) continue
      if (previous > 0) {
        const ratio = speed / previous
        expect(now - changedAt).toBeGreaterThanOrEqual(2_000)
        expect(ratio).toBeLessThanOrEqual(1.1801)
        expect(ratio).toBeGreaterThanOrEqual(0.8199)
      }
      last = speed
      previous = speed
      changedAt = now
    }
    expect(previous).toBeGreaterThan(4)
  })

  test("流式过程中保留固定缓冲区，结束后才滚到真正末端", () => {
    const follow = new SmoothFollow()
    const viewport = 10
    follow.reset(0, 0)
    let rows = 0
    for (let now = FOLLOW.tickMs; now <= 15_000; now += FOLLOW.tickMs) {
      rows = (now / 1000) * 10
      follow.advance(now, rows, viewport, false)
    }
    const end = scrollEnd(rows, viewport)
    // 填充期定速后基本没有启动滞后，只差一个 tick 的推进量。
    expect(follow.position).toBeLessThanOrEqual(end - FOLLOW.bufferRows)
    expect(follow.position).toBeGreaterThanOrEqual(end - FOLLOW.bufferRows - 1)

    for (let now = 15_030; now <= 20_000; now += FOLLOW.tickMs) {
      follow.advance(now, rows, viewport, true)
    }
    expect(Math.floor(follow.position)).toBe(end)
  })

  test("本轮在填满缓冲区前结束也能收尾到底部", () => {    const follow = new SmoothFollow()
    const viewport = 10
    follow.reset(0, 0)
    follow.advance(300, 11, viewport, false)
    expect(follow.position).toBe(0)

    const end = scrollEnd(11, viewport)
    for (let now = 330; now <= 2_000; now += FOLLOW.tickMs) {
      follow.advance(now, 11, viewport, true)
    }
    expect(Math.floor(follow.position)).toBe(end)
  })

  test("面板首次出现时内容还没填满，仍按挂载后的增长测速", () => {
    const follow = new SmoothFollow()
    const viewport = 10
    follow.jump(0, 3, viewport)
    expect(follow.position).toBe(0)
    for (let now = FOLLOW.tickMs; now <= 1_000; now += FOLLOW.tickMs) {
      follow.advance(now, 3 + (now / 1000) * 10, viewport, false)
    }
    expect(follow.velocity).toBeCloseTo(10, 1)
  })

  test("中途挂载没有填充样本时退回溢出窗口测速", () => {
    const follow = new SmoothFollow()
    const viewport = 10
    follow.jump(0, 100, viewport)
    expect(follow.position).toBe(90)
    for (let now = FOLLOW.tickMs; now <= 3_000; now += FOLLOW.tickMs) {
      follow.advance(now, 100 + (now / 1000) * 10, viewport, false)
    }
    expect(follow.velocity).toBeGreaterThan(8)
    expect(follow.velocity).toBeLessThan(12)
  })

  test("跳转直接到末尾，重置回到顶部", () => {
    const follow = new SmoothFollow()
    follow.jump(0, 100, 10)
    expect(follow.position).toBe(90)
    expect(follow.velocity).toBe(0)

    follow.reset(1_000, 0)
    expect(follow.position).toBe(0)
    expect(follow.velocity).toBe(0)
  })
})
