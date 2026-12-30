# 用 Vitul 开发微信小程序（实验性支持）

[English](mp-wechat.md) · [双端随手记](../examples/mp/README.md) · [小程序 SDK](../packages/mp/)

`mp-wechat` 使用 Taro 的 React 渲染器和微信模板生成器，把一个或多个 React 页面和可选的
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
[项目配置](../examples/mp/vitul.conf.json) 会在 `examples/mp/` 下产生两份输出。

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
单端模板共用一个 SDK，只生成所选平台的页面和配置。默认桌面模板继续使用 Rust。

如需测试源码版本，将 `VITUL_ROOT` 设为已构建的 Vitul 源码绝对路径。
第一步用 `node "$VITUL_ROOT/packages/cli/vitul.js" create field-notes --template mp-wechat`。
进入新项目后，在 `pnpm install` 前设置本机依赖。

```sh
npm pkg set "dependencies.@litevar/vitul-mp=link:$VITUL_ROOT/packages/mp" \
  "devDependencies.@litevar/vitul-cli=link:$VITUL_ROOT/packages/cli"
```

## 给现有项目添加微信目标

添加 `@litevar/vitul-mp`，保留现有配置，在 v2 根配置里添加 `mpWechat`。
下面的示例仅授权存储。无 OpenTool 的页面可省略 `opentool` 和 `permissions`。

```json
{
  "schemaVersion": 2,
  "identifier": "org.example.notes",
  "productName": "Notes",
  "version": "1.0.0",
  "mpWechat": {
    "frontend": { "entry": "src/wechat/index.tsx" },
    "opentool": { "entry": "src/opentool.ts" },
    "permissions": ["storage"]
  }
}
```

- 页面入口为默认导出 React 组件的 TSX 或 JSX 文件。使用
  `@litevar/vitul-mp/wechat/react` 的 `View`、`Text`、`Input`、`Button`，
  `Input` 从 `event.detail.value` 读取输入。页面导入的 CSS 会编译到 `app.wxss`，
  请使用类选择器和微信支持的样式。完整组件清单见下文。
- [笔记业务](../examples/mp/src/notes.ts) 从 `@litevar/vitul-mp` 直接导入 `storage`，
  [状态钩子](../examples/mp/src/useNotes.ts) 从同一包导入 `callOpenTool`。
  通过 [`src/opentool.ts`](../examples/mp/src/opentool.ts) 为两端注册同一份工具。
  微信使用 SDK 的 React 18，AgentOS 示例使用项目的 React 19。共享代码应避免依赖 DOM。
- 从包根导入 `getLanguage`、`defineTool` 和 `host`。微信专用代码可从
  `@litevar/vitul-mp/wechat` 导入 `wx`。

  工具和页面在微信逻辑层同一 JS 上下文中运行，调用按顺序执行，参数和结果通过 JSON 复制。
  代码随工程分发，不可放置密钥。AgentOS 的 QuickJS、胶囊和对话授权仍由 AgentOS 宿主提供。

```ts
import { defineTool } from '@litevar/vitul-mp'
import { Notes } from './notes'

const notes = new Notes()
defineTool(({ method, params }) => notes.call(method, params))
```

## 页面、标签栏和分包

原有 `mpWechat.frontend.entry` 仍生成 `pages/index/index`。多页项目使用 CLI 5.2.0
和 `@litevar/vitul-mp` 0.3.0 或更高版本。将 `mpWechat.frontend` 替换为下方对象。
`entry` 与 `pages` 二选一。第一项是启动页。参见[随手记配置](../examples/mp/vitul.conf.json)。

```json
{
  "pages": [
    { "path": "pages/index/index", "entry": "src/wechat/index.tsx" },
    { "path": "pages/files/index", "entry": "src/wechat/files.tsx" }
  ],
  "tabBar": {
    "color": "#52655e",
    "selectedColor": "#146452",
    "backgroundColor": "#fffef9",
    "list": [
      { "pagePath": "pages/index/index", "text": "笔记" },
      { "pagePath": "pages/files/index", "text": "文件" }
    ]
  },
  "subPackages": [
    {
      "root": "editor",
      "pages": [
        { "path": "text/index", "entry": "src/wechat/editor.tsx", "title": "Vitul Editor" }
      ]
    }
  ]
}
```

- `path` 不带开头的斜杠和扩展名。每段可用英文字母、数字、下划线和连字符。
  `entry` 相对项目根目录，`title` 可选。路径不能重复，也不能占用运行时文件名。
- `tabBar` 可选，支持 2 到 5 个不同的主包页面、文字标签以及上面三个六位十六进制颜色字段。
  用 `switchTab` 切换标签，路径不带查询参数。已打开的标签保留状态。
- `subPackages` 是普通分包，`pages[].path` 相对各自的 `root`。
  各根目录不能嵌套或包含主包页面。示例中编辑器的完整路径是 `/editor/text/index`。
  每个分包单独编译 JS 和样式。主包提供 React、SDK 和 OpenTool，分包入口按需加载。
  只在分包里使用的模块请从分包页面导入。暂不支持独立分包。
- 浏览器使用相同的页面配置、标签和返回键，首次进入分包时请求对应的 JS 和 CSS。
  改动页面或分包源码后会重新构建并刷新。修改配置后重启预览。
  重新构建会清理已移除页面中未经手动修改的生成文件，保留开发者工具私有配置。

### 路由和生命周期

```tsx
import { navigateTo, switchTab } from '@litevar/vitul-mp/wechat'
import { Button, useRoute } from '@litevar/vitul-mp/wechat/react'

export function OpenNote({ index }: { index: number }) {
  return <Button onClick={() => navigateTo('/editor/text/index?note=' + index)}>Edit</Button>
}

export function BackToFiles() {
  const { params } = useRoute()
  return <Button onClick={() => switchTab('/pages/files/index')}>{params.note ?? 'Files'}</Button>
}
```

从 `@litevar/vitul-mp/wechat` 调用 `navigateTo(url)` 保留当前页、`redirectTo(url)`
替换当前页、`navigateBack(delta)` 回退（默认一级）、`reLaunch(url)` 重置页面栈或
`switchTab(url)` 切换标签。返回 Promise，失败时拒绝。跳转普通页面可在 URL 中传入编码后的参数。
浏览器最多保留 10 层页面。`/wechat/react` 的 `useRoute()` 返回 `{ path, params }`。
`usePageLoad`、`usePageShow`、`usePageReady`、`usePageHide` 和 `usePageUnload` 的回调接收同一份路由信息。
需要从其他页面返回后刷新列表时使用 `usePageShow`。

### 组件

从 `@litevar/vitul-mp/wechat/react` 导入以下组件。支持的属性和事件见[类型声明](../packages/mp/src/wechat/react.ts)。

| 用途 | 组件 |
| --- | --- |
| 布局与内容 | `View`、`Text`、`Image`、`ScrollView`、`Swiper`、`SwiperItem`、`Progress` |
| 输入与选择 | `Input`、`Textarea`、`Switch`、`Checkbox`、`CheckboxGroup`、`Radio`、`RadioGroup`、`Picker`（单列）、`Slider` |
| 操作与导航 | `Button`、`Navigator` |

可导入本地 PNG、JPEG、GIF、WebP 作为图片地址，构建器内联这些资源。
模拟器使用浏览器控件，图片仅允许本地资源。原生手势、键盘、滚动和图片呈现需在微信复测。

## 能力和验收边界

SDK 默认拒绝没有声明权限的调用。权限约束只覆盖 SDK 接口，应用直接调用微信 API 时由微信平台管理。

| 权限 | SDK 调用 | 微信适配 | 浏览器模拟 |
| --- | --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | `wx.getStorage` 等，键使用 `vitul:` 前缀 | 内存 |
| `fs.app` | `host.fs.readText/writeText/remove` | `wx.getFileSystemManager()`，仅限 `USER_DATA_PATH/vitul/` 下的相对路径 | 内存 |
| `file.user-selected` | `host.file.pick/readText` | `wx.chooseMessageFile`，只读临时句柄，限 512 KiB 以内的 txt、md、csv、json | 浏览器本地选取 |
| `network` | `host.http.request` | `wx.request` 的 HTTPS GET 或 POST | 仅返回模拟响应，无外部请求 |

使用 `file.user-selected` 时，`file.pick()` 仍返回单个只读句柄或 `null`。
`pickFiles(count)` 支持 1 至 100 个文件，默认 9，取消时返回空数组。
`capabilities.fileWrite` 为 `false`，对聊天原件调用 `file.writeText` 会返回
`selected_file_read_only`。将编辑内容写入应用私有副本需另行声明 `fs.app`。
下方的下载和分享应分别绑定到用户主动点击的按钮。

```ts
import { file, fs, capabilities } from '@litevar/vitul-mp'
import { pickFiles, shareFile } from '@litevar/vitul-mp/wechat'

async function importCopy() {
  const files = await pickFiles(8)
  if (files.length) {
    const text = await file.readText(files[0].handle)
    await fs.writeText('drafts/first.txt', text)
  }
}

async function download(text: string) {
  if (capabilities.fileSave) return file.save('notes.txt', text)
}
const share = (text: string) => shareFile('notes.txt', text)
```

- `file.save` 在支持 `wx.saveFileToDisk` 的桌面微信上打开保存界面，在浏览器下载副本。
  先检查 `capabilities.fileSave`，不可用时返回 `unsupported`。
- `shareFile` 显式调用 `wx.shareFileMessage` 让用户选择聊天。浏览器确认后只下载副本。
  导出和转发使用同样的文本扩展名及 512 KiB UTF-8 上限，取消返回 `null`，结束后清理临时副本。
  [文件页](../examples/mp/src/wechat/files.tsx)和[编辑器](../examples/mp/src/wechat/editor.tsx)演示了整个流程。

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
PW_CHANNEL=chrome pnpm --filter @litevar/vitul-mp test
pnpm --filter @litevar/vitul-cli test
```

微信测试会运行实际工程中的 JS 入口并模拟微信页面生命周期、事件和存储，检查新增、
重新打开和删除。同时验证浏览器刷新、权限、失败时保留上次产物和两端输出隔离。

## 微信环境验收

1. 用授权 AppID 构建后导入工程，检查两个标签、标题、输入、滚动和返回手势。
2. 添加笔记后点击笔记进入编辑器，确认分包加载，返回后草稿保留。
3. 选择多个文本文件，编辑并保存副本，关闭小程序再打开，从「文件」确认副本仍在、原件未变。
4. 在手机上检查转发面板、取消和权限拒绝。在支持保存到磁盘的桌面微信上检查下载。
