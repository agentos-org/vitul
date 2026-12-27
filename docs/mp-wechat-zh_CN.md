# 用 Vitul 开发微信小程序

[English](mp-wechat.md) · [双端随手记](../examples/mp-agentos/README.md) · [微信 SDK](../packages/mp-wechat/)

`mp-wechat` 使用 Taro 的 React 渲染器和微信模板生成器，把一个 React 页面和可选的
TypeScript OpenTool 编译为微信小程序工程。创建项目、本机浏览器预览、监听重编译和
生成工程都可在没有微信开发者工具、微信账号和 AppID 的环境完成。

## 同一个项目预览两个目标

在 Vitul 仓库根目录运行。需要 Node.js 22.12+、pnpm 和构建本地 CLI 的 Rust 工具链。
构建 AgentOS 包还需要 tar。

```sh
pnpm install --frozen-lockfile
pnpm --filter @litevar/vitul-cli run build:debug
pnpm --filter vitul-notes check
pnpm --filter vitul-notes run dev:all
```

浏览器分别打开终端打印的两个地址。AgentOS 预览从 `http://127.0.0.1:1522/` 开始，
微信预览从 `http://127.0.0.1:1523/` 开始，端口占用时自动顺延。两端的模拟数据独立。
分别添加一条笔记，旋转、切换语言并删除。修改共享逻辑或微信页面时，微信端重新生成
工程并刷新浏览器，内存数据会清空。修改 `vitul.conf.json` 后需要重启开发服务。

另开终端执行 `pnpm --filter vitul-notes run build:all`。同一份
[项目配置](../examples/mp-agentos/vitul.conf.json) 会在 `examples/mp-agentos/` 下产生两份输出。

| 目标 | 单独预览 | 单独构建 | 产物 |
| --- | --- | --- | --- |
| AgentOS | `pnpm dev:agentos` | `pnpm build:agentos` | `dist-mp-agentos/*.agt` |
| 微信 | `pnpm dev:wechat` | `pnpm build:wechat` | `dist-mp-wechat/` 微信工程目录 |

表中命令在示例目录执行。`pnpm dev` 仍会为 AgentOS Mobile 生成扫码配对码。
`dev:all` 和 `dev:agentos` 只在本机预览。微信端没有扫码配对服务。

## 单独创建微信项目

```sh
vitul create field-notes --template mp-wechat --identifier org.example.fieldnotes
cd field-notes
pnpm install
pnpm vitul dev --target mp-wechat --port 1523
pnpm vitul build --target mp-wechat
```

指定 `--port` 时要求端口可用。模板自带 `pnpm dev` 和 `pnpm build` 快捷命令。
`vitul`、`cargo vitul` 和 npm CLI 都支持 `-t mp-wechat` 和 `--target=mp-wechat`。
单端模板只引入所选平台的 SDK。默认桌面模板继续使用 Rust。

配套 npm 包发布前，将 `VITUL_ROOT` 设为已构建的 Vitul 源码绝对路径。
第一步用 `node "$VITUL_ROOT/packages/cli/vitul.js" create field-notes --template mp-wechat`。
进入新项目后，在 `pnpm install` 前设置本机依赖。

```sh
npm pkg set "dependencies.@litevar/vitul-mp-wechat=link:$VITUL_ROOT/packages/mp-wechat" \
  "devDependencies.@litevar/vitul-cli=link:$VITUL_ROOT/packages/cli"
```

## 给现有项目添加微信目标

添加 `@litevar/vitul-mp-wechat`，保留现有配置，在 v2 根配置里添加 `mpWechat`。
下面的示例仅授权存储。无 OpenTool 的页面可省略 `opentool` 和 `permissions`。

```json
{
  "schemaVersion": 2,
  "identifier": "org.example.notes",
  "productName": "Notes",
  "version": "1.0.0",
  "mpWechat": {
    "frontend": { "entry": "src/wechat/index.tsx" },
    "opentool": { "entry": "src/wechat/opentool.ts" },
    "permissions": ["storage"]
  }
}
```

- 页面入口为默认导出 React 组件的 TSX 或 JSX 文件。使用
  `@litevar/vitul-mp-wechat/react` 的 `View`、`Text`、`Input`、`Button`，
  `Input` 从 `event.detail.value` 读取输入。页面导入的 CSS 会编译到 `app.wxss`，
  请使用类选择器和微信支持的样式。当前支持单页和上述四种组件。
- [笔记业务](../examples/mp-agentos/src/notes.ts) 通过参数接收存储接口。
  [状态钩子](../examples/mp-agentos/src/useNotes.ts) 接收 `callOpenTool`。
  [微信页面](../examples/mp-agentos/src/wechat/index.tsx) 与
  [AgentOS 页面](../examples/mp-agentos/src/main.tsx) 共享这两份代码。
  微信构建会为所有 React 导入选用 SDK 内的 React 18，AgentOS 示例保留 React 19。
  共享代码应使用两端都有的 React API，避免依赖 DOM。
- `@litevar/vitul-mp-wechat` 导出 `callOpenTool` 和 `getLanguage`。
  `@litevar/vitul-mp-wechat/runtime` 导出 `defineTool` 和 `host`。
  工具和页面在微信逻辑层同一 JS 上下文中运行，调用按顺序执行，参数和结果通过 JSON 复制。
  代码随工程分发，不可放置密钥。AgentOS 的 QuickJS、胶囊和对话授权仍由 AgentOS 宿主提供。

```ts
import { defineTool, host } from '@litevar/vitul-mp-wechat/runtime'
import { Notes } from '../notes'

defineTool(({ method, params }) => new Notes(host.storage).call(method, params))
```

## 能力和验收边界

SDK 默认拒绝没有声明权限的调用。权限约束只覆盖 SDK 接口，应用直接调用微信 API 时由微信平台管理。

| 权限 | SDK 调用 | 微信适配 | 浏览器模拟 |
| --- | --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | `wx.getStorage` 等，键使用 `vitul:` 前缀 | 内存 |
| `fs.app` | `host.fs.readText/writeText/remove` | `wx.getFileSystemManager()`，仅限 `USER_DATA_PATH/vitul/` 下的相对路径 | 内存 |
| `file.user-selected` | `host.file.pick/readText` | `wx.chooseMessageFile`，只读临时句柄，限 512 KiB 以内的 txt、md、csv、json | 示例文本 |
| `network` | `host.http.request` | `wx.request` 的 HTTPS GET 或 POST | 仅返回模拟响应，无外部请求 |

选中文件无法原地覆盖，`host.file.writeText` 会返回 `selected_file_read_only` 错误。
联网时同时声明 `"permissions":["network"]` 和
`"network":{"allowedDomains":["api.example.org"]}`。SDK 检查初始请求的完整小写域名，
仅允许 HTTPS 443，子域名单独声明。仍需在微信侧配置合法域名并验证实际网络行为。

`dist-mp-wechat/project.config.json` 指向 `miniprogram/`。该目录包含 `app.json`、
`app.js`、`app.wxss`、`pages/index/`、Taro 运行时代码、WXML 模板和 WXS 辅助函数。
无账号时使用本地占位值 `touristappid`。它不授予微信权限。有权限后可在
`mpWechat.appId` 设置实际 AppID，重新构建，在微信开发者工具中导入整个
`dist-mp-wechat/`。构建会保留开发者工具写入的 `project.private.config.json`。

浏览器模拟用于验证页面状态和交互。微信原生样式、系统权限、真机预览、上传、审核和发布
需要另行在微信环境验收。此版本不会登录、上传、签名或发布。

## 自动化检查

在已构建 CLI 的仓库根目录运行。可用 Playwright Chromium，或像下面这样指定系统 Chrome。

```sh
cargo test -p vitul-cli
PW_CHANNEL=chrome pnpm --filter @litevar/vitul-mp-wechat test
PW_CHANNEL=chrome pnpm --filter @litevar/vitul-mp-agentos test
pnpm --filter @litevar/vitul-cli test
```

微信测试会运行实际工程中的 JS 入口并模拟微信页面生命周期、事件和存储，检查新增、
重新打开和删除。同时验证浏览器刷新、权限、失败时保留上次产物和两端输出隔离。
