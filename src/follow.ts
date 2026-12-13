// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 NGC13009

/** 自动跟随的调参。滚动位置与速度都以可视行、秒为单位。 */
export const FOLLOW = {
  /** 动画步进间隔；每个 tick 最多滚动一行。 */
  tickMs: 30,
  /** 保持在底部上方的缓冲区行数，用来吸收流式输出的抖动。 */
  bufferRows: 2,
  /** 速度重估周期；按要求每 2 秒重估一次。 */
  controlMs: 2_000,
  /** 单次速度调整的最大幅度；小于 20%。 */
  step: 0.18,
  /** 速度范围（行/秒）。 */
  minSpeed: 0.5,
  maxSpeed: 30,
  /** 积压内容的目标追赶时间。 */
  catchUpSeconds: 8,
  /** 初始测速的最短窗口；避免把单次突发当成稳定速度。 */
  rateMs: 500,
  /** 单次推进最多跨过的行数。 */
  maxStepRows: 1,
} as const

/** 贴底位置；内容不足一屏时停在顶部。 */
export function scrollEnd(height: number, viewport: number) {
  return Math.max(0, height - viewport)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/**
 * 平滑自动跟随控制器。
 *
 * 思考文本仍按原来的节奏追加，控制器只负责把滚动位置一次一行地推向底部：
 * 内容未溢出时不动；溢出并多出缓冲区后按内容增长速度滚动，并保留少量缓冲区。
 *
 * 初始速度取“本轮开始到内容填满视口 + 缓冲区”的平均行速：窗口覆盖整个填充期，
 * 比只看溢出后的短窗口稳定，也能在需要开始滚动时立刻起步。内容已经填满后才挂载、
 * 或用户恢复跟随时没有完整的填充样本，退回按溢出后的一小段窗口测速。
 *
 * 速度最多每 2 秒重估一次，单次变化不超过 18%，避免忽快忽慢。
 */
export class SmoothFollow {
  private top = 0
  private speed = 0
  private lastAt = 0
  private controlAt = 0
  private sampleHeight = 0
  /** 新一轮填充期的起点；undefined 表示没有可用的填充样本。 */
  private fillAt: number | undefined
  /** 填充期起点处已有的内容行数；新一轮从 0 开始。 */
  private fillHeight = 0
  /** 兜底测速窗口：溢出后才开始计时。 */
  private overflowAt: number | undefined
  private overflowHeight = 0

  /** 当前滚动位置；带小数，用来累计不足一行的步进。 */
  get position() {
    return this.top
  }

  /** 当前滚动速度（行/秒），供测试与调试。 */
  get velocity() {
    return this.speed
  }

  /** 开始新一轮或重新挂载：回到顶部并清空速度。 */
  reset(now: number, height: number, top = 0) {
    this.top = Math.max(0, top)
    this.speed = 0
    this.lastAt = now
    this.controlAt = now
    this.sampleHeight = height
    this.fillAt = now
    this.fillHeight = 0
    this.overflowAt = undefined
    this.overflowHeight = 0
  }

  /** 直接跳到内容末尾，用于面板首次出现时沿用原来的贴底行为。 */
  jump(now: number, height: number, viewport: number) {
    this.reset(now, height, scrollEnd(height, viewport))
    // 内容已经填满时观察不到填充期，退回溢出后的短窗口测速；
    // 刚出现时只把当前高度作为基线，仍按挂载后的增长测速。
    if (height >= viewport) this.fillAt = undefined
    else this.fillHeight = height
  }

  /** 用户回到底部后恢复跟随：从真实位置重新起步，不倒退。 */
  resume(now: number, height: number, top: number) {
    this.reset(now, height, top)
    this.fillAt = undefined
  }

  /** 推进一个 tick；返回需要应用的整数行数，没有变化时返回 undefined。 */
  advance(now: number, height: number, viewport: number, settled: boolean) {
    const dt = Math.max(0, Math.min(0.25, (now - this.lastAt) / 1000))
    this.lastAt = now

    const end = scrollEnd(height, viewport)
    const buffer = settled ? 0 : FOLLOW.bufferRows
    const target = Math.max(0, end - buffer)
    this.tune(now, height, viewport, end, buffer, settled)

    const before = Math.floor(this.top)
    if (this.top < target) {
      const step = Math.min(FOLLOW.maxStepRows, Math.max(0, this.speed) * dt)
      this.top = Math.min(target, this.top + step)
    } else if (this.top > end) {
      // 内容变短（新一轮或宽度变化）时直接夹回可见范围。
      this.top = end
    }
    const after = Math.floor(this.top)
    return after === before ? undefined : after
  }

  /** 首次定速后再进入 2 秒一次的速度重估。 */
  private tune(now: number, height: number, viewport: number, end: number, buffer: number, settled: boolean) {
    if (this.speed <= 0 && !this.prime(now, height, viewport, end, buffer, settled)) return

    const elapsed = (now - this.controlAt) / 1000
    if (elapsed * 1000 < FOLLOW.controlMs) return

    const rate = Math.max(0, height - this.sampleHeight) / elapsed
    const backlog = Math.max(0, end - this.top - buffer)
    const desired = clamp(rate + backlog / FOLLOW.catchUpSeconds, 0, FOLLOW.maxSpeed)
    if (desired > 0) {
      this.speed = clamp(desired, this.speed * (1 - FOLLOW.step), this.speed * (1 + FOLLOW.step))
      this.speed = clamp(this.speed, FOLLOW.minSpeed, FOLLOW.maxSpeed)
    }
    // 内容暂停时保留上次速度：目标不再前进，跟着停下；恢复时可以直接接上。
    this.controlAt = now
    this.sampleHeight = height
  }

  /** 根据内容增长确定初始速度；返回是否已经定速。 */
  private prime(now: number, height: number, viewport: number, end: number, buffer: number, settled: boolean) {
    const backlog = Math.max(0, end - this.top)

    // 新一轮：用整个填充期的平均行速起步，填满视口并多出缓冲区时即可用。
    if (this.fillAt !== undefined) {
      const elapsed = (now - this.fillAt) / 1000
      // 阈值看的是绝对内容高度；测速则只算填充期起点之后的增长。
      const ready = settled ? height > viewport : height >= viewport + buffer
      if (elapsed * 1000 < FOLLOW.rateMs || !ready) return false
      const measured = Math.max(0, height - this.fillHeight) / elapsed
      this.start(now, height, Math.max(measured, backlog / FOLLOW.catchUpSeconds))
      return true
    }

    // 中途挂载或恢复跟随：没有填充样本，等溢出后的一小段窗口再测速。
    if (end <= 0) {
      this.overflowAt = undefined
      return false
    }
    if (this.overflowAt === undefined) {
      this.overflowAt = now
      this.overflowHeight = height
      return false
    }
    const elapsed = (now - this.overflowAt) / 1000
    if (elapsed * 1000 < FOLLOW.rateMs) return false
    const measured = Math.max(0, height - this.overflowHeight) / elapsed
    const pending = Math.max(0, end - this.top - buffer)
    if (measured <= 0 && pending <= 0) {
      // 溢出后暂时没有新内容：重置窗口，等真正有增长时再起步。
      this.overflowAt = undefined
      return false
    }
    this.start(now, height, measured > 0 ? measured : pending / FOLLOW.catchUpSeconds)
    return true
  }

  private start(now: number, height: number, speed: number) {
    this.speed = clamp(speed, FOLLOW.minSpeed, FOLLOW.maxSpeed)
    this.controlAt = now
    this.sampleHeight = height
  }
}
