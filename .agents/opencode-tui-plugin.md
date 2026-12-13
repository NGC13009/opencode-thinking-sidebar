# OpenCode TUI 插件开发笔记

- 有时候用户会启动多个进程去修改本仓库，因此当你发现一些文件似乎发生变动的话，这是正常的，因为大家在协作工作。
- 本仓库是 TUI-only 插件：只导出 `./tui`，通过全局 `~/.config/opencode/cli.json` 的 `plugins` 加载，不经过 server。已发布到 npm，用户配置里写包名 `opencode-thinking-sidebar`；只有开发调试时才把该项临时换成仓库绝对路径。
- 自动测试统一放在根目录 `test/`，不要和 `src/` 源码混放；测试通过 `../src/*` 引用源码，`tsconfig.json` 的 `include` 只覆盖 `src`。
- `sidebar.content` 槽位挂在内置 `scrollbox` 内部的 `<box gap={1}>` 里；`append` 可能落在折叠线以下，需要第一眼可见时用 `prepend`。
- 侧栏默认 `session.sidebar: "auto"`，终端可用宽度 > 120 列才显示；否则只能通过命令面板的 Show sidebar 打开。
- reasoning 事件：`session.reasoning.started / delta / ended`。delta 数据是 `{ sessionID, assistantMessageID, ordinal, delta }`，ended 带完整 `text`。
- `@opencode/plugin` 等依赖由 OpenCode 在运行时解析；本地的 `bun install` 只用于类型检查和 `bun test`。
- 侧栏布局与槽位实现参考 opencode 仓库的 `packages/tui/src/routes/session/sidebar.tsx`、`component/session-frame.tsx`、`plugin/render.tsx`。
- 修改 `cli.json` 会触发 CLI 的 plugin reconciliation；本地插件源码改动不一定热更新，必要时执行 `opencode service restart` 或重新打开 TUI。
- 插件斜杠指令通过 `context.keymap.layer` 注册，`slash.name` 可含连字符；layer 必须写 `mode: "global"`，否则提示符自动补全弹出（autocomplete 模式）时指令不可达并从列表消失。
- `ui.slot()` 返回注销函数，可运行时反复注册/注销来实现整块显隐；插件注册表是响应式的，动态增删立即反映到 `<Slot>`。
- `storage.memory` 跨插件热重载共享，适合存放这种显隐开关；`storage.store` 会持久化到磁盘。
- OpenTUI `stickyScroll` 在用户上滚后会在原生层暂停；把内容清空（新一轮思考）并不会自动重新贴底。需要自己用 `verticalScrollbarOptions.onChange` 跟踪位置，并在轮次变化时把 `stickyScroll` 重新置为 `true`。
- Bun 的 JSX 转换不会把 `{expr}` 包成 getter，`bun test` 里 `testRender` 的响应式文本/属性不会更新；涉及 Solid 响应式的行为要手写 `setProp` 或做手工验证，不能只靠这类测试下结论。
- `@opentui/solid` 调用 `ref` 时元素还没挂到父节点（`parent` 为 `undefined`）；要向上找祖先或测布局，需 `queueMicrotask` 等本轮插入完成。
- 侧栏的 `scrollbox.content` 高度至少等于视口高度；要让追加内容正好填满剩余空间，用 `host.viewport.height - panel.getLayout().top`，并在 `host.viewport/content` 的 `resize` 事件里重算，读取尺寸统一放进 `host.afterLayout()`。
- `testRender` 里 `scrollbox.content.height` 会被视口高度抬高，不能拿它判断是否填满；应断言 `panel.top + panel.height === viewport.height`。
