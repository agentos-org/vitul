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
and rotate the phone. WeChat preview keeps app data in memory.
Saving source changes regenerates the project and reloads the page.
Import `dist-mp-wechat/` in WeChat DevTools for platform verification.

### Try the WeChat editor

1. Add a note, start another draft, then tap the first note. The [editor](src/wechat/editor.tsx)
   loads from a subpackage and reads the note through the shared tool. Go back and check the draft.
2. On the **文件** tab, choose up to eight text files (TXT, MD, CSV or JSON, up to 512 KiB each).
   Open one, edit it and save a private copy. Reopen the original to confirm it stayed unchanged.
3. Download on a supported desktop client, or choose **Share to chat**. Browser simulation prompts
   before downloading a copy and never sends a message. Reloading clears preview data.
   Verify persistence, permissions and actual sharing in WeChat.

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


### 试用微信编辑器

1. 添加笔记，再输入一段草稿。点击已添加的笔记，按需加载[编辑器分包](src/wechat/editor.tsx)，返回后确认草稿保留。
2. 在[文件页](src/wechat/files.tsx)选择最多八个 TXT、MD、CSV 或 JSON 文本文件，每个最多 512 KiB。
   编辑并保存副本，分别打开副本和原件，确认原件没有变化。
3. 浏览器可下载副本，模拟转发时确认后只下载，刷新后清空应用内数据。
   在微信端验证重启后的副本、系统权限和实际转发，在支持的电脑上验证磁盘保存。
