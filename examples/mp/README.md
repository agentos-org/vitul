# Vitul Notes · AgentOS + WeChat

Both targets use [`@litevar/vitul-mp`](../../packages/mp/README.md) and
register [one tool](src/opentool.ts). The [Notes class](src/notes.ts) imports
`storage` and the [React hook](src/useNotes.ts) imports `callOpenTool`.
Only the [AgentOS UI](src/main.tsx) and [WeChat UI](src/wechat/index.tsx)
choose platform components.
The two targets use separate storage, transports and output directories.

From the Vitul root, use Node.js 22.12+, pnpm and the Rust toolchain.

```sh
pnpm install --frozen-lockfile
pnpm --filter @litevar/vitul-cli run build:debug
pnpm --filter vitul-notes check
pnpm --filter vitul-notes run dev:all
# In a second terminal
pnpm --filter vitul-notes run build:all
```

| From this directory | Browser | Build | Output |
| --- | --- | --- | --- |
| [AgentOS](../../docs/mp-agentos.md) | `pnpm dev:agentos` on 1522 | `pnpm build:agentos` | `dist-mp-agentos/*.agt` |
| [WeChat](../../docs/mp-wechat.md) | `pnpm dev:wechat` on 1523 | `pnpm build:wechat` | `dist-mp-wechat/project.config.json` and `miniprogram/` |

Use the URLs printed by each CLI. Add and remove notes, change languages
and rotate the phone. WeChat browser simulation uses in-memory APIs.
Saving source changes regenerates the project and reloads the page.
Import `dist-mp-wechat/` in WeChat DevTools for platform verification.

`pnpm dev` and `pnpm build` retain their AgentOS behavior. Use Scan in a
signed-in AgentOS Mobile development build on the same private network.
Check the address and permissions before approving the one-time QR.
Keep the QR private. Import an archive via My Files and check its SHA-256.
Grant the current chat access via the capsule to list and add notes.
Only the UI can remove notes. Minimize the app and check the note count
in **Recently opened**. Adding a note from chat updates the count while
the page is closed. The status never includes the note text.

## 中文

同一项目的 [vitul.conf.json](vitul.conf.json) 包含 `mpAgentos` 和 `mpWechat`。
两端只依赖一个小程序 SDK [`@litevar/vitul-mp`](../../packages/mp/README.md#中文)，
共用 [`src/opentool.ts`](src/opentool.ts) 和笔记状态逻辑。各端的页面入口、权限和数据独立。
执行上方仓库根目录命令，或在本目录执行 `pnpm dev:all` 同时启动两个本机预览，
`pnpm build:all` 同时构建两个目标。实际端口以终端为准。

- [AgentOS 指南](../../docs/mp-agentos-zh_CN.md) 介绍扫码配对和本地包。
  `pnpm dev` 保留扫码模式。用同一局域网内已登录的 AgentOS Mobile 开发版扫码，
  核对地址和权限。请勿分享二维码。把 `dist-mp-agentos/` 的包导入「我的文件」，
  核对摘要后运行。胶囊可授权当前对话列出和新增笔记，删除仅供页面调用。
  收起后在「最近打开」查看笔记数量。让对话新增一条笔记，卡片上的数量也会更新。
  状态栏只显示数量，不显示笔记内容。
- [微信指南](../../docs/mp-wechat-zh_CN.md) 介绍无账号开发。浏览器使用内存模拟，
  源码更新后会重新生成工程并刷新页面。微信开发者工具可导入整个 `dist-mp-wechat/`。
