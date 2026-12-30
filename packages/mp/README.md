# @litevar/vitul-mp

> **Experimental.** This SDK and its AgentOS and WeChat targets are intended
> for prototypes and evaluation. APIs, configuration and package formats may
> change between releases.

[中文](#中文) · [AgentOS guide](../../docs/mp-agentos.md) · [WeChat guide](../../docs/mp-wechat.md) · [Vitul Notes](../../examples/mp/README.md)

Install one TypeScript SDK for `mp-agentos` and `mp-wechat`. The CLI selects the
adapter during preview and build. Each target has a separate UI, permission
list, domain allowlist and storage. Both can use the same OpenTool entry.

The AgentOS adapter depends on `agentos-mobile-sdk-ts@^0.2.0` from npm.
Its page client manages app models. Its QuickJS client handles chat callbacks,
HTTP streams and tool calls. The WeChat adapter uses `wx`.
Keep importing shared APIs from `@litevar/vitul-mp` on both targets.

## Shared code

Use Vitul CLI 5.2.0 or later for AgentOS app models and multi-page WeChat
projects. Upgrade both dependencies in an existing project.

```sh
pnpm add -D @litevar/vitul-cli@^5.2.0
pnpm add @litevar/vitul-mp@^0.3.0
```

In `src/opentool.ts`, register one asynchronous handler. Declare `storage` in
each target's `permissions` in `vitul.conf.json`.

```ts
import { defineTool, storage } from '@litevar/vitul-mp'

defineTool(async ({ method, params }) => {
  if (method === 'save' && typeof params.text === 'string') {
    await storage.set('draft', params.text)
    return { saved: true }
  }
  if (method === 'read') return { text: await storage.get<string>('draft') }
  return { error: 'invalid_request' }
})
```

Use the same call from either page.

```ts
import { callOpenTool } from '@litevar/vitul-mp'

const draft = await callOpenTool<{ text: string | null }>('read')
```

Keep storage, files and network access inside the tool. AgentOS runs it in
QuickJS, separate from the WebView. WeChat runs it in the page's JS context.
Pass JSON values and return an object. Tool errors reject the page call.

| Root export | Permission | Behavior |
| --- | --- | --- |
| `storage.get/set/remove` | `storage` | A missing key returns `null`. |
| `fs.readText/writeText/remove` | `fs.app` | App-private, relative paths. |
| `file.pick/readText` | `file.user-selected` | Pick returns `{ handle, name }` or `null` on cancellation. Treat the handle as opaque. |
| `file.writeText` | `file.user-selected` | AgentOS confirms changes. WeChat rejects with `selected_file_read_only`. |
| `file.save(name, text)` | `file.user-selected` | AgentOS returns `{ name }` or `null`. WeChat saves on supported desktop clients and downloads in preview. Check `capabilities.fileSave` first. |
| `http.request(url, options)` | `network` | Declare `network.allowedDomains`. HTTPS GET and POST return `{ status, body }`. |
| [`modelkit.registerAppModel({ request })`](../../docs/mp-agentos.md#register-a-chat-model) | `modelkit` | Register chat metadata including `modelEndpoints` on the page. Define `modelkit.onChatCompletion` in the QuickJS entry. Calling a backend also requires `network`. |

On AgentOS, import [`setRecentStatus`](../../docs/mp-agentos.md#recently-opened-card-status)
from the package root to label the app's **Recently opened** card. Call
`setRecentStatus('Saved')` in the page or `await host.setRecentStatus('Saved')`
in a tool. Pass `null` to clear the label. WeChat returns `false`.

`host` groups the tool APIs. `platform` is the current CLI target.
`capabilities.fileSave` and `capabilities.fileWrite` report platform support.
Access still depends on permission and foreground state. Use `getLanguage()`
in the page. Import platform-specific APIs only in that target's files.

| Import under `@litevar/vitul-mp` | Purpose |
| --- | --- |
| `/agentos` | AgentOS bridge and QuickJS host |
| `/agentos/react`, `/agentos/style.css` | WebView layout, safe area, capsule and styles |
| `/wechat` | WeChat adapter and the typed `wx` subset. Native calls follow WeChat's own permission model. |
| `/wechat/react` | 18 components plus page lifecycle and route hooks for Taro and the browser simulator |
| `/agentos/tooling`, `/wechat/tooling` | Node.js 22.12+ build entry points used by the CLI |

## WeChat pages and files

Existing `mpWechat.frontend.entry` projects keep their single page. See the
[WeChat guide](../../docs/mp-wechat.md) for `pages`, `tabBar`, `subPackages`,
`useRoute`, lifecycle hooks and navigation. Import `pickFiles(count)` and
`shareFile(name, text)` from `@litevar/vitul-mp/wechat` with `file.user-selected`.
Use `fs.writeText` with `fs.app` to keep edits in a separate private file.
Simulated chat sharing prompts before downloading a copy.

## Migration and testing

Replace the separate preview SDK dependencies with `@litevar/vitul-mp`.
Move runtime and page API imports to the package root. Update component and
CSS imports using the table. There are no compatibility aliases. Keep
`mpAgentos` and `mpWechat` and the existing `--target` names.

Build the CLI first. Run `PW_CHANNEL=chrome pnpm --filter @litevar/vitul-mp test`
with system Chrome, or omit `PW_CHANNEL` for Playwright Chromium. Use `pnpm pack`
from this folder to test distribution. The prepack script generates the fixed
WeChat templates and includes the two licensed Taro runtime modules. The
Taro build service is only needed in this repository.
The [release workflow](../../.github/workflows/publish-vitul-mp.yml) builds both
templates from the packed SDK and publishes that same tarball.
New templates include a `pnpm-workspace.yaml` that disables the esbuild
install script. Keep optional dependencies enabled for its platform binary.

## Open work

- Verify pairing, local package installation and permissions on Android and iOS with AgentOS Mobile.
- Verify the generated WeChat project in WeChat DevTools and on devices with an authorized AppID, including permissions and the submission flow.

## 中文

> **实验性。** 此 SDK 及 AgentOS、微信小程序目标适用于原型开发和试用。
> API、配置和产物格式可能随版本调整。

AgentOS 应用模型和微信多页工程需要 Vitul CLI 5.2.0 或更高版本。已有项目请运行
`pnpm add -D @litevar/vitul-cli@^5.2.0` 和 `pnpm add @litevar/vitul-mp@^0.3.0`。

AgentOS 和微信小程序共用 `@litevar/vitul-mp`。将旧的分平台依赖合并为这一个包，
从包根导入 `defineTool`、`callOpenTool`、`storage`、`fs`、`file`、`http`。
AgentOS 适配器通过 npm 依赖 `agentos-mobile-sdk-ts@^0.2.0`。页面客户端管理应用模型，
QuickJS 客户端处理对话回调、HTTP 流和工具调用。微信适配器使用 `wx`。
跨端项目只需安装 `@litevar/vitul-mp`。
原有 `host.storage` 等写法可从包根导入 `host` 后继续使用。旧包名没有兼容别名。
`mpAgentos`、`mpWechat` 和两个 CLI 目标保持不变。

[随手记](../../examples/mp/README.md) 两端共用 `src/opentool.ts`。
AgentOS 页面可从包根导入 `setRecentStatus`，调用 `setRecentStatus('已保存')`
更新自己的[「最近打开」卡片](../../docs/mp-agentos-zh_CN.md#最近打开卡片状态)。
工具中使用 `await host.setRecentStatus('已保存')`。传入 `null` 清除状态，微信端返回 `false`。

AgentOS 页面使用 [`modelkit.registerAppModel({ request })`](../../docs/mp-agentos-zh_CN.md#注册对话模型)
注册对话模型，`modelEndpoints` 为必填的端点路径数组。声明 `modelkit` 权限，在 QuickJS 入口实现 `modelkit.onChatCompletion`。访问自己的后端时再声明 `network` 和域名。模型 API Key 由应用后端保管。

在工具里访问宿主能力，在页面里使用 `callOpenTool`。分别声明权限和网络域名。
`platform` 表示当前目标。`capabilities.fileSave` 和 `capabilities.fileWrite`
表示平台是否支持新建和回写用户文件，实际调用仍需授权。微信选择的文件只读，
两端都可通过 `fs` 读写应用私有文件。新模板的 `pnpm-workspace.yaml` 禁用了
esbuild 的安装脚本，请保留可选依赖以安装对应平台的二进制文件。
[发布工作流](../../.github/workflows/publish-vitul-mp.yml)用打好的 SDK 压缩包构建两个模板，然后将同一份压缩包发布到 npm。

- [AgentOS](../../docs/mp-agentos-zh_CN.md) 从 `@litevar/vitul-mp/agentos/react`
  导入布局组件，从 `@litevar/vitul-mp/agentos/style.css` 导入样式。
- [微信](../../docs/mp-wechat-zh_CN.md) 从 `@litevar/vitul-mp/wechat/react`
  导入 18 个页面组件和路由、生命周期钩子。使用 CLI 5.2 配置多页、标签栏和分包，
  原有 `mpWechat.frontend.entry` 单页配置仍然有效。微信端可从
  `@litevar/vitul-mp/wechat` 导入 `wx`、路由函数、`pickFiles` 和 `shareFile`。
  文件选择和转发需要 `file.user-selected`。支持磁盘保存的电脑端和浏览器支持 `file.save`。
  手机端可由用户主动转发副本，浏览器仅模拟确认和下载。

### 待完成

- 在 Android 和 iOS 的 AgentOS Mobile 上验证扫码配对、本地安装和权限行为。
- 使用授权的 AppID，在微信开发者工具和真机上验证生成的工程、权限和提审流程。
