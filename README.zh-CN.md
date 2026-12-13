# opencode-thinking-sidebar

[![npm version](https://img.shields.io/npm/v/opencode-thinking-sidebar)](https://www.npmjs.com/package/opencode-thinking-sidebar)
[![license](https://img.shields.io/badge/license-GPL--3.0--only-blue)](LICENSE)

[English](README.md) | 简体中文

OpenCode 2.x 的 TUI-only 插件：把当前会话的模型思考（reasoning）实时滚动显示在会话侧栏。

因为 Open Code 的官方迟迟不做滚动的动态思考卡片，所以我自己做了一个。我没办法把它直接加到主显示区，只能加到侧栏，反正凑合也能用。

支持平滑自动贴底，以及人工滚动查看。

![title](title.png)

## 环境要求

- OpenCode 2.x（使用 `@opencode/plugin/tui` 的 `setup`、`data.on`、`ui.slot` API）
- 侧栏处于可见状态：终端宽度足够时由 `session.sidebar: "auto"`（默认）自动显示，也可以用命令面板的 **Show sidebar** 打开
- 模型或 provider 确实会输出 reasoning

## 安装

```bash
opencode plugin add opencode-thinking-sidebar
```

该命令会把插件注册进 `~/.config/opencode/cli.json`。也可以手动配置：

```json
{
  "plugins": ["opencode-thinking-sidebar"]
}
```

TUI-only 插件在 TUI 连接到远程服务器时仍然生效。

## 使用

- 让模型开始思考，侧栏会实时显示 reasoning。
- 在提示符输入 `/thinking-sidebar` 可以显示或隐藏面板。关闭时插件会注销整个侧栏槽位，侧栏与未加载本插件时完全一致。
- 开关状态保存在 TUI 内存中：插件热重载后保持，退出 TUI 后恢复显示。

## 配置项

通过 `cli.json` 的对象形式传入，均可省略。

```json
{
  "plugins": [
    {
      "package": "opencode-thinking-sidebar",
      "options": {
        "height": -1,
        "maxChars": 1000000
      }
    }
  ]
}
```

| 选项 | 默认值 | 范围 | 说明 |
| --- | ---: | ---: | --- |
| `height` | `-1` | `-1` 或 3–30 | `-1` 自动填满侧栏的剩余空间；正数表示固定高度（行） |
| `maxChars` | `1000000` | 500–1000000 | 每个会话保留的思考文本尾部长度 |

## 行为说明

状态机在 `src/state.ts`，按 `sessionID` 保存：

- `session.reasoning.started`，或 `ordinal` 变化：开始新一轮，清空旧文本
- `session.reasoning.delta`：按 `assistantMessageID` + `ordinal` 追加；乱序或迟到的旧片段丢弃
- `session.reasoning.ended`：用完整文本收尾，标记 `done` 并立即刷新；之后同轮的 delta 不再追加

渲染在 `src/tui.tsx`：

- 占用 `sidebar.content` 槽位的 `append` 位置，排在其它 `append` 贡献之后；彼此的先后由插件启用顺序决定
- 斜杠指令 `/thinking-sidebar` 控制整体显隐：关闭时注销槽位，开启时重新注册
- 使用贴底的 `scrollbox`：思考文本仍按原节奏追加，滚动位置由独立控制器平滑推进，每次只移动一行
- 自动跟随时在底部保留两行缓冲区，初始速度取填充期的平均内容速度，之后每 2 秒重新估速；速度限制在 0.5–30 行/秒，单次变化不超过 18%
- 用户向上滚动时暂停跟随并接管位置；重新滚到底部或开始新一轮时恢复跟随
- 测量侧栏可见内容区，把面板高度设为其它条目之下剩余的空间；终端或侧栏布局变化时重新测量
- 流式片段按 60ms 合并刷新，避免每个 token 都重排文本

## 已知限制

- 侧栏不可见时没有效果：窄终端下 OpenCode 会隐藏侧栏，插件无法强制打开
- 只在 OpenCode 2.x 可用；思考状态保存在 TUI 内存中，重启后清空
- 插件加载前的历史思考不会回填，只显示加载后产生的 reasoning
- 模型或 provider 不输出 reasoning 时没有内容可显示
- 面板内部是独立的滚动区域，鼠标滚轮在面板上滚动的是思考文本，而不是外层侧栏
- 每次刷新都会重排保留的全部文本：约 40k 字符 1ms、200k 字符 5ms、默认的 1M 约 28ms。真实思考远达不到这个量级，只在极端情况下才会出现卡顿；真遇到时调小 `maxChars` 即可

## 开发

```bash
bun install
bun test
bunx tsc --noEmit
```

| 文件 | 职责 |
| --- | --- |
| `src/tui.tsx` | 插件入口：订阅事件、注册槽位与斜杠指令、渲染面板 |
| `src/state.ts` | 纯状态机：合并 started/delta/ended，截断与淘汰 |
| `src/follow.ts` | 平滑跟随控制器：按内容增长速度逐行推进滚动位置 |
| `test/state.test.ts` | 状态机单元测试 |
| `test/tui.test.ts` | 面板开关与槽位注册测试 |
| `test/follow.test.ts` | 平滑跟随的速度、步进与缓冲测试 |
| `test/layout.test.ts` | 面板高度自适应侧栏的布局测试 |
| `test/autofit.test.tsx` | 侧栏可用空间变化时面板重新贴合的组件测试 |
| `test/scroll.test.tsx` | 流式输出时平滑跟随的组件测试 |

本地调试时，把 `cli.json` 的插件项指向本目录，而不是已发布的包名。

平滑跟随的设计思路见 [docs/如何实现更丝滑的滚动.md](docs/如何实现更丝滑的滚动.md)。

## 许可证

GPL-3.0-only，详见 [LICENSE](LICENSE)。
