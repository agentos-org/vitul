# Vitul Notes · mp-agentos

Vitul Notes is an AgentOS mini program built with `@litevar/vitul-mp-agentos`.
Use Node.js 22.12+, pnpm and the Vitul CLI. In the Vitul source checkout, install workspace
dependencies and run `pnpm --filter @litevar/vitul-cli run build:debug` from
the repository root first. For a standalone scaffold, install its dependencies
with `pnpm install`. Before the npm release, use local links to the checkout's
`packages/cli` and `packages/mp-agentos` for those two packages.

```sh
pnpm check
pnpm dev
# In a second terminal
pnpm build
```

The scripts select `--target mp-agentos`. Open the printed preview URL.
The browser preview starts at `http://127.0.0.1:1522/` and tries the next
free port if needed. Use `pnpm dev --port 1522` to require that exact port.
The QR code uses a separate temporary port on the local network.
Try adding and removing a note, rotating the phone and changing the language.
Use `pnpm dev --no-qr` for a browser-only preview. For a device, connect both
devices to the same private network. Use Scan in a signed-in AgentOS Mobile
development build, review the address and permissions, and allow the session.
The QR code is a one-time credential. Keep it private.

The build writes one Android/iOS package in `dist-mp-agentos/`. Import it into
My Files in the development host, open it and compare its SHA-256 with the
build output. The browser, live device preview and local package have separate
data. Grant the current chat access via the native capsule to test
`notes_list` and `notes_add`. Only the UI can call `notes_remove`.

- `vitul.conf.json` sets the app identity. Its `mpAgentos` section defines the entries, icon and storage permission.
- `src/main.tsx` and `src/style.css` keep controls clear of the capsule and insets.
- `src/opentool.ts` runs in a fresh QuickJS instance on each call.
- `src/opentool.json` lists the functions available for explicit chat grants.

## 中文

这是使用 `@litevar/vitul-mp-agentos` 的 AgentOS 小程序。目标为 `mp-agentos`，
小程序配置在 `vitul.conf.json` 的 `mpAgentos` 字段下。
使用 Node.js 22.12+ 和 pnpm。在 Vitul 源码仓库中先安装工作区依赖并构建 CLI。
单独创建的项目在 npm 发版前需要将两个 Vitul 依赖链接到本地源码。执行
`pnpm dev` 预览，`pnpm check` 检查类型，`pnpm build` 生成双端通用包。
浏览器预览从 `http://127.0.0.1:1522/` 开始寻找空闲端口，实际地址以终端为准。
用 `pnpm dev --port 1522` 固定端口。二维码使用独立的局域网临时端口。
同一局域网内，用已登录的 AgentOS Mobile 开发版「扫一扫」配对，或使用
`pnpm dev --no-qr` 仅在浏览器预览。不要分享二维码。

将 `dist-mp-agentos/` 下的包导入「我的文件」，核对 SHA-256 后运行。调试数据与本地包
隔离。通过胶囊菜单授权当前对话，即可让模型列出或新增笔记。删除只供页面调用。
修改示例时，请一并更新根配置、图标、工具说明及页面文案。
