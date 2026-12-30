# 用 `mp-agentos` 开发 AgentOS 小程序

[English](mp-agentos.md) · [随手记示例](../examples/mp/) · [`@litevar/vitul-mp`](../packages/mp/)

CLI 目标、模板和 `app.json` 的 `platform` 均使用 `mp-agentos`。
项目配置写入 `vitul.conf.json` 的 `mpAgentos` 字段。Android 和 iOS 上的
AgentOS Mobile 共用同一个 `.agt` 包。宿主对本地包和扫码会话都严格校验平台名，
已有开发环境需要同步更新宿主、重新打包并重新配对。

页面在系统 WebView 中运行。可选的 TypeScript OpenTool 在 Flutter 进程的独立 QuickJS 实例中运行。
这条构建路径只需要可用的 Vitul CLI、Node.js 22.12+、pnpm 和 tar，无需配置
Rust 业务后端、Docker、Android SDK 或 Xcode。

[随手记](../examples/mp/README.md) 同时支持[微信小程序](mp-wechat-zh_CN.md)。
用 `pnpm --filter vitul-notes run dev:all` 预览两端，
`pnpm --filter vitul-notes run build:all` 同时构建两份产物。

两个目标从 `@litevar/vitul-mp` 导入 `defineTool`、`callOpenTool`、`storage`、`fs`、
`file` 和 `http`，可共用 [`src/opentool.ts`](../examples/mp/src/opentool.ts)。
`host` 也提供相同的四组接口。AgentOS 页面通过 `callOpenTool` 调用工具，
仅在工具内部访问宿主能力。平台专用接口可从 `@litevar/vitul-mp/agentos` 导入。

## 从源码试用

在 Vitul 根目录执行下面的命令。编译仓库里的 CLI 本身需要 Rust 工具链。

```sh
pnpm install --frozen-lockfile
pnpm --filter @litevar/vitul-cli run build:debug
pnpm --filter vitul-notes check
pnpm --filter vitul-notes dev
```

在另一个终端执行 `pnpm --filter vitul-notes build`。检查
`examples/mp/dist-mp-agentos/` 下的包，可用 `tar -tzf <包路径>` 查看内容。
示例只请求 `storage`。添加一条笔记、旋转屏幕、切到英文和深色，然后删除笔记。

## 新建项目或复用桌面项目

在项目目录内，`pnpm dev`、`pnpm build` 是模板配置的快捷方式。
Rust 二进制 `vitul`、`cargo vitul` 和 npm CLI 接受相同的 `--target mp-agentos`、
`--target=mp-agentos` 或 `-t mp-agentos`。

```sh
vitul create field-notes --template mp-agentos --identifier org.example.fieldnotes
cd field-notes
pnpm install
pnpm vitul dev --target mp-agentos
pnpm vitul build --target mp-agentos
```

如需测试源码版本，把 `VITUL_ROOT` 设为以上已构建的 Vitul 仓库绝对路径，
可用 `node "$VITUL_ROOT/packages/cli/vitul.js" create ...` 替代全局命令。
在新项目的 `pnpm install` 之前执行下面这一步。本机链接只用于开发。

```sh
npm pkg set "dependencies.@litevar/vitul-mp=link:$VITUL_ROOT/packages/mp" \
  "devDependencies.@litevar/vitul-cli=link:$VITUL_ROOT/packages/cli"
```

```text
vitul.conf.json
icon.png
package.json
pnpm-workspace.yaml
tsconfig.json
src/
  main.tsx
  style.css
  opentool.ts
  opentool.json
```

已有项目可按需添加 `@litevar/vitul-mp`、入口和根配置的 `mpAgentos` 段。
保留 `backend/` 中的 Rust OpenTool 以及原有的桌面和 AgentOS 进程应用构建命令。
可复用 `src/main.tsx` 或 `index.html`，也可以在 `src/mp-agentos/` 新建入口，
共享组件、参数类型和方法名。仅 `mp-agentos` 构建会将解析到 `src/opentool.ts` 的相对导入
替换为小程序 Bridge。将调用窗口、Tauri IPC 或流式接口的逻辑留在其他平台入口。
该目标使用独立 Vite 配置，不读取项目 Vite 配置、环境文件或复制 `public/`，
资源通过相对路径导入。按需移植插件、别名与样式。
`agentos.targets` 用于选择 AgentOS 进程应用的架构（ARM64/x64）。`vitul android`、`vitul ios` 仍构建独立应用。

## 根配置

以下配置展示了全部权限，使用时只保留需要的权限。路径从项目根目录开始。
`frontend.entry` 接受 HTML、JS、MJS、JSX、TS 或 TSX。脚本入口自动生成含
`#root` 的页面。纯 Web 最小配置为
`"mpAgentos":{"frontend":{"entry":"index.html"},"icon":"icon.png"}`。
脚本入口与工具入口必须分开。不提供工具就省略整个 `opentool`。
不提供 `schema` 时所有工具只供页面使用。

```json
{
  "schemaVersion": 2,
  "identifier": "org.example.notes",
  "productName": "Notes",
  "version": "1.0.0",
  "mpAgentos": {
    "nameZh": "笔记",
    "minHostVersion": "1.0.0",
    "icon": "icon.png",
    "frontend": { "entry": "src/main.tsx" },
    "opentool": { "entry": "src/opentool.ts", "schema": "src/opentool.json" },
    "permissions": ["storage", "fs.app", "file.user-selected", "network"],
    "network": { "allowedDomains": ["api.example.org"] }
  }
}
```

`identifier` 转为小写反向域名 `bundleId`，发布后应保持稳定。版本与可选
`minHostVersion` 使用规范 SemVer，当前宿主实现的协议兼容版本为 `1.0.0`。
`nameZh`、`icon` 可分别回退到根 `nameZh`、`bundle.icon` 中的 PNG。
图标最大 4096 × 4096 和 1 MiB。禁止绝对路径、路径穿越、符号链接和包外资源。

## 开发与扫码

- 浏览器预览默认地址是 `http://127.0.0.1:1522/`。端口被占用时会自动尝试下一个端口，
  实际地址以终端输出为准。显式指定 `--port 1522` 时，端口被占用会报错。
  用 `--no-qr` 关闭局域网入口。预览器提供 320、390、412 像素，横竖屏、明暗、语言、
  安全区和胶囊模拟。Mock Bridge 调用 QuickJS，存储和文件为内存模拟，网络返回示例响应。
- 真机和开发机连接同一私有 IPv4 局域网。在已登录的 AgentOS Mobile 开发版「扫一扫」
  中扫描终端二维码，核对地址、权限和域名后确认。多网卡时指定 `--host 192.168.1.20`
  等本机地址。二维码使用独立的局域网临时端口，请允许防火墙放行该端口。不要公开二维码或终端日志。
- 二维码内容为 `vitul://dev/<IPv4>/<port>/<证书 SHA-256>/<一次性票据>`。
  票据有效 5 分钟，用一次即失效。交互终端输入 `q` 再回车刷新，或重启命令。
  Flutter 校验证书指纹后通过 HTTPS 配对，凭据由原生端持有。会话最长两小时。
  可查看页面控制台消息，避免输出敏感内容。页面使用 Vite HMR，工具变更在下次调用时生效。
  配置、权限变化需要重新启动并配对。关闭调试页面会清理会话数据。
- 本地联调可将包导入「我的文件」并点开，核对摘要和权限后运行。扫码和本地未签名包
  仅在 Debug 或显式 `--dart-define=VITUL_DEVELOPMENT=true` 的测试宿主启用。
  只运行可信开发代码。未签名包按账号、应用 ID 和包摘要隔离数据，重新打包可能得到新目录。

## Manifest v1 与归档

包名为 `dist-mp-agentos/<规范化应用名>-<version>-mp-agentos.agt`。归档采用 tar.gz。
首个文件是根目录的 `app.json`。其他文件为 `icon.png`、`web/index.html`、
`web/assets/` 中的本地资源和下面实际声明的可选工具文件。
沿用 AgentOS 的 `name_zh`。上面的配置生成以下字段。

```json
{
  "manifestVersion": 1,
  "platform": "mp-agentos",
  "appType": "miniapp",
  "architecture": "any",
  "bundleId": "org.example.notes",
  "name": "Notes",
  "name_zh": "笔记",
  "version": "1.0.0",
  "minHostVersion": "1.0.0",
  "icon": "icon.png",
  "frontend": { "entry": "web/index.html" },
  "opentool": {
    "runtime": "quickjs",
    "entry": "opentool/opentool.js",
    "schema": "opentool/opentool.json"
  },
  "permissions": ["storage", "fs.app", "file.user-selected", "network"],
  "network": { "allowedDomains": ["api.example.org"] }
}
```

`permissions` 始终存在，默认空数组。中文名、最低版本、网络、工具和描述文件均按需省略。
包内无商店编号、下载地址和安装路径。独立临时目录只收集允许的运行文件，
不携带原生二进制、sidecar、源码映射、模拟外框、Mock 或调试入口。
构建限制为 1000 个前端与脚本文件、总计 56 MiB，压缩包最多 32 MiB。
宿主还限制解压后的 tar 为 64 MiB，工具脚本为 4 MiB，描述文件为 1 MiB。
归档完成后原子替换同名包并打印路径、字节数和 SHA-256。失败会保留上次的包。

## WebView 和布局

只在 `mp-agentos` 入口导入 `@litevar/vitul-mp/agentos/style.css`。
从 `@litevar/vitul-mp/agentos/react` 导入 `MiniAppLayout`，按顺序放入
`MiniAppHeader`、`MiniAppContent`、`MiniAppBottomBar`。
`SafeArea` 可用于独立内容，避免与已有安全区内边距叠加。
`useMiniAppLayout()` 读取尺寸、语言、主题和胶囊矩形。

- 入口设置 `width=device-width,initial-scale=1,viewport-fit=cover`，背景铺满动态视口。
  交互区读取 `--agentos-safe-top/right/bottom/left` 四个变量，缺失时回退
  `env(safe-area-inset-*)`。Flutter 已处理软键盘高度。不要再次扣除。
- 正式胶囊由 Flutter 绘制。默认在顶部安全区下方右侧预留 112 × 56 CSS px。
  新宿主用 `--agentos-capsule-x/y/width/height` 报告屏幕内的实际矩形，
  并在拖动和旋转时更新 `--agentos-header-left/right` 和 `--agentos-footer-left/right`。
- WebView 只加载临时回环地址下的页面资源。CSP 限制页面直连、外部脚本、表单与嵌套页面。
  业务网络使用工具中的 `host.http.request`。没有本地 HTTP OpenTool 服务。

## 「最近打开」卡片状态

此功能需要 `@litevar/vitul-mp` 0.2.0 或更高版本，以及支持更新卡片状态的 Mobile 宿主。

在页面中调用 `setRecentStatus`，可以在自己的快照下方显示一行纯文本。
预装、已安装和本地 `.agt` 都可使用。纯网页无需 OpenTool 或额外权限。

```ts
import { setRecentStatus } from '@litevar/vitul-mp'

setRecentStatus('正在导出 · 3/8')
setRecentStatus('导出完成')
setRecentStatus(null)
```

纯 HTML 可调用 `window.agentos.setRecentStatus(text)`，也兼容
`window.agentosMobile.setRecentStatus(text)`。页面函数返回布尔值，表示是否提交了更新。
传入 `null` 或空白文本清除状态。超过 128 个 UTF-16 代码单元或类型无效时返回 `false`，保留原状态。
宿主合并连续空白，在卡片上以省略号截断过长的文字。请避免写入敏感内容。

收起后保留状态。已获授权的 QuickJS 工具可以在执行期间调用
`await host.setRecentStatus('导出完成')` 更新同一张卡片。更新不会改变顺序或启动后台任务。
重新加载、重新打开、明确关闭、移除卡片和退出账号都会清除自定义状态。
浏览器预览在模拟手机下方显示状态。扫码实时调试没有最近卡片，和微信目标一样返回 `false`。

## QuickJS 与异步宿主 API

工具编译为单一 ES2020 neutral IIFE。可以使用 `opentool-ts/opentool-tool`。
`defineTool` 安装 `globalThis.callTool = async ({method, params, snapshot}) => ...`。
输入和结果须能 JSON 序列化，返回 Promise，解析值须为对象。宿主提供快照，
通用小程序默认 `{}`。每次新建实例，内存 48 MiB，脚本累计执行 2 秒，
含原生等待总计 30 秒，最多 64 次宿主请求。没有 Node、DOM、模块加载器或定时器。
同一数据目录的调用串行执行。下例仅需要 `storage`。

```ts
import { defineTool, storage } from '@litevar/vitul-mp'

defineTool(async ({ method, params, snapshot }) => {
  if (method === 'read_note') {
    return { text: await storage.get<string>('note') }
  }
  if (method === 'save_note' && typeof params.text === 'string') {
    await storage.set('note', params.text)
    return { saved: true }
  }
  return { error: 'invalid_request' }
})
```

| 权限 | 通过 `@litevar/vitul-mp` 调用 | 宿主约束 |
| --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | JSON 键值，缺失返回 null |
| `fs.app` | `host.fs.readText/writeText/remove` | 应用私有相对路径，禁止父目录与绝对路径 |
| `file.user-selected` | `host.file.pick/readText/writeText` | 前台选择 txt、md、csv、json，使用临时句柄，写入前再次确认并校验版本，最多 512 KiB |
| `file.user-selected` | `host.file.save(name, text)` | 新建 UTF-8 文本文件，支持 txt、md、csv、json，最多 512 KiB。成功返回 `{ name }`，取消返回 `null`。 |
| `network` | `host.http.request(url, {method, body})` | 同时声明非空 `network.allowedDomains`，返回 `{status, body}` |
| `modelkit` | `host.modelkit.registerAppModel({ request })` | 在前台注册模型元数据，在 QuickJS 入口通过 `modelkit.onChatCompletion` 处理请求 |

在前台工具中调用 `const saved = await host.file.save('笔记.md', text)`。
用户在「我的文件」选择目录，可修改建议文件名。成功后只返回最终文件名，不授予路径或读取句柄。
保存时不能覆盖已有文件。修改已有文件请先用 `pick()` 获取句柄，再调用 `writeText()`。
浏览器预览会模拟接受建议文件名，文件不会写入磁盘。

私有存储和文件共享 16 MiB、1024 项配额，单项最多 1 MiB。
白名单只接受完整小写域名，无通配符、IP、协议或路径，不隐含子域名。
仅支持 HTTPS 443 的 GET 和 POST，POST 的 `body` 传 JSON 字符串。
宿主检查解析地址，连接已校验的公网 IP 并以原域名校验 TLS。
不接受重定向与系统代理，收发各限 1 MiB，超时 12 秒。

## 注册对话模型

请使用 `@litevar/vitul-cli` 5.2.0、`@litevar/vitul-mp` 0.3.0 或更高版本，以及支持应用模型的 Mobile 宿主。CLI 5.1 会拒绝 `modelkit` 权限。

在 `mpAgentos` 声明 `modelkit`，用 `opentool.entry` 指定 QuickJS 入口。无需工具清单或「开放工具」授权。
下例的小程序后端返回纯文本流。将域名替换为自己的后端域名。本地处理可省略 `network` 权限及配置。

```json
{
  "permissions": ["modelkit", "network"],
  "opentool": { "entry": "src/chat.ts" },
  "network": { "allowedDomains": ["chat.example.org"] }
}
```

在页面加载后调用 `registerChat()`，每次打开应用都重新注册。前台工具也能通过 `host.modelkit` 注册。
仅提交对话模型元数据。将模型 API Key 留在自己的后端，切勿打包进小程序、写入日志或通过桥接发送。
注册和更新接口会拒绝 `apiKey`、`baseUrl`、`headers` 等连接参数。

`task` 为 `chat`。注册时必须传入非空的 `modelEndpoints` 路径数组，局部更新时省略此字段会保留原值。
支持以下三种路径。多个路径会按声明顺序去重，优先使用 `/v1/chat/completions`，其余情况使用第一项。

| `modelEndpoints` 中的路径 | 请求体主要字段 | 流式文本 |
| --- | --- | --- |
| `/v1/chat/completions` | `messages`、`max_tokens` | `choices[0].delta.content` |
| `/v1/responses` | `input`、`instructions`、`max_output_tokens` | `response.output_text.delta` |
| `/v1/messages` | `messages`、`system`、`max_tokens` | `content_block_delta` |

```ts
import { modelkit, ModelTask } from '@litevar/vitul-mp'

export async function registerChat() {
  return modelkit.registerAppModel({
    request: {
      name: 'demo-chat',
      alias: 'Demo Chat',
      task: ModelTask.chat,
      modelEndpoints: ['/v1/responses'],
      capabilities: { stream: true },
      contextWindowSize: 32768,
      maxOutputTokens: 4096
    }
  })
}
```

在 `src/chat.ts` 顶层定义回调。每次推理使用新的 QuickJS 实例。根据 `request.model` 区分模型，
第三个参数 `endpoint` 是实际采用的路径。Mobile 按该协议生成请求体，应用可直接转发给自己的后端。

```ts
import { host, modelkit } from '@litevar/vitul-mp'

modelkit.onChatCompletion(async (request, stream, endpoint) => {
  const response = await host.http.stream('https://chat.example.org' + endpoint, {
    method: 'POST',
    body: JSON.stringify(request)
  })
  if (response.status !== 200) throw Error('chat_failed')
  for await (const text of response.body) await stream.write(text)
  await stream.end()
})
```

- `stream.write` 接收增量文本或所选协议的 JSON 事件。示例后端返回纯文本。使用 SSE 时，请在应用中拼接分块、解析事件并传入对应 JSON 对象。非流式回调可返回文本或该协议的完整响应对象。
- 模型只支持文本对话、可选的图片输入和思考，不支持工具调用。请求 JSON 上限为 1 MiB。对话回调总时限为 180 秒，`host.http.stream` 的响应上限为 8 MiB，两次读取间的等待上限为 60 秒。联网仍须遵守 HTTPS 域名白名单。
- 首次注册时，Mobile 弹窗说明聊天上下文将交由该应用处理。选择「始终允许」后，同一账号、签名方和已安装应用共用一次授权。域名列表变化时需重新确认。选择「仅本次允许」或使用未签名预览时，授权随应用关闭失效。扫码预览仅在页面打开期间有效。
- 注册返回 `{ success, id, updated }`，同一会话内重注册同名模型保留 ID。每个应用最多注册 32 个模型。使用 `listAppModels()`、`updateAppModel({ modelId: id, request: { alias: '新名称' } })`、`toggleAppModel({ modelId: id })` 和 `unregisterAppModel({ modelId: id })` 管理自身模型。
- 收起应用后，在 Harness 的「应用模型」中手动选择。关闭应用会停止请求并移除模型，卸载会清除授权。「设置 → 第三方模型 → 应用模型」和小程序菜单均可撤销。拒绝或撤销后，再次注册返回 `permission_denied`，用户可手动重新开启。浏览器预览模拟注册，微信端不支持此功能。

## Bridge 1.0 与对话授权

`@litevar/vitul-mp` 的[页面适配器](../packages/mp/src/agentos/index.ts)通过
npm 依赖 `agentos-mobile-sdk-ts@^0.2.0` 的 `sdk.opentool.call()` 和 `sdk.modelkit` 调用 WebView 桥接接口。
OpenTool 使用非流式 `POST /opentool/call`。ModelKit 使用 `/modelkit/app-models` 及其单模型管理路由。
[QuickJS 适配器](../packages/mp/src/agentos/runtime.ts)通过独立入口
`agentos-mobile-sdk-ts/quickjs` 处理对话回调、流式 HTTP 请求、存储和文件操作。Mobile 在每次调用时检查小程序的权限。

页面使用 `import { callOpenTool } from '@litevar/vitul-mp'`，例如
`await callOpenTool('save_note', { text: 'hello' })`。
首选 `window.agentos.bridge.request`，兼容 `window.agentosMobile.bridge.request`。
这两个名称属于宿主 WebView 接口。项目配置字段使用 `mpAgentos`。
下面是请求及成功响应。内外层 ID 必须匹配。

```json
{
  "id": "1",
  "protocol": "agentos.web.bridge",
  "protocolVersion": "1.0",
  "method": "POST",
  "path": "/opentool/call",
  "body": {
    "jsonrpc": "2.0", "id": "1",
    "method": "save_note", "params": { "text": "hello" }
  }
}
```

```json
{
  "id": "1", "ok": true, "status": 200,
  "body": { "jsonrpc": "2.0", "id": "1", "result": { "saved": true } }
}
```

传输失败、JSON-RPC 错误、`result.error` 或响应结构错误都会使调用失败。
缺少 Bridge 时返回 `bridge_unavailable`。无流式或 HTTP 回退。
`opentool.json` 使用 OpenTool 2.0.0，`functions` 只列出可授权方法，
最多 32 个，名称由 1 至 48 个英文字母、数字、下划线组成。示例只声明新增和列出笔记。
本地包可通过原生胶囊授权当前对话，需模型支持工具调用。授权后关闭页面仍可执行，
结果会发送给该对话的模型。可通过对话中的应用标签撤销。更换账号或进程退出后需重新授权。
调试会话不能向 Harness 注册工具，后台调用无法选择用户文件。

## 宿主配合与边界

原有 Flutter 已提供全屏 WebView、安全区、胶囊、应用切换、内置应用 QuickJS 和
`agentos.web.bridge` 请求信封。本次在两仓同步实现了提议的 Manifest v1、通用通道、
动态胶囊、异步宿主 API、权限检查、对话授权和扫码调试。旧宿主需要同步升级。
现有 Cory 和 Toney 继续使用各自的内置实现。公开分发前仍需确定签名和开发者身份、安装与升级策略、数据迁移和生产隔离。Agent Store、正式安装器
和预装应用迁移不在本次范围内。
