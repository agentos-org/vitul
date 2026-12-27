# Build a WeChat mini program with Vitul

[简体中文](mp-wechat-zh_CN.md) · [Vitul Notes](../examples/mp-agentos/README.md) · [SDK](../packages/mp/)

`mp-wechat` generates a local WeChat project from one React page and an
optional TypeScript OpenTool. Project creation, browser simulation, watching
source files and building work without WeChat DevTools, a login or an AppID.

## Try both platforms

Use Node.js 22.12+, pnpm and Rust to build the CLI from this checkout.
The AgentOS archive also uses tar. Run these commands at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @litevar/vitul-cli run build:debug
pnpm --filter vitul-notes check
pnpm --filter vitul-notes run dev:all
```

Open both URLs printed in the terminal. AgentOS starts at
`http://127.0.0.1:1522/` and WeChat at `http://127.0.0.1:1523/`. Each tries
the next free port when busy. Add a note to each, rotate, switch language
and remove a note. The previews use separate data. Editing WeChat source
or shared code regenerates the project and reloads the WeChat preview,
clearing its in-memory data. Restart after changing `vitul.conf.json`.

In another terminal, run `pnpm --filter vitul-notes run build:all`. Both
outputs live under `examples/mp-agentos/` alongside the single
[project configuration](../examples/mp-agentos/vitul.conf.json).

| Target | Browser preview | Build | Output |
| --- | --- | --- | --- |
| AgentOS | `pnpm dev:agentos` | `pnpm build:agentos` | `dist-mp-agentos/*.agt` |
| WeChat | `pnpm dev:wechat` | `pnpm build:wechat` | `dist-mp-wechat/` project folder |

Run individual commands in the example directory. Use `pnpm dev` for AgentOS
QR pairing. Both `dev:all` and `dev:agentos` use loopback only.

## Create a standalone WeChat app

```sh
vitul create field-notes --template mp-wechat --identifier org.example.fieldnotes
cd field-notes
pnpm install
pnpm vitul dev --target mp-wechat --port 1523
pnpm vitul build --target mp-wechat
```

An explicit port must be free. The template also supports `pnpm dev` and
`pnpm build`. The Rust, Cargo and npm entry points accept `-t mp-wechat`
and `--target=mp-wechat`. Both templates use the same SDK and include only the selected UI.
The default desktop template retains the Rust backend.

Before the corresponding npm release, set `VITUL_ROOT` to the absolute
path of the built checkout. Use `node "$VITUL_ROOT/packages/cli/vitul.js" create field-notes --template mp-wechat` for the first command. Inside the new folder,
run this step before installing dependencies.

```sh
npm pkg set "dependencies.@litevar/vitul-mp=link:$VITUL_ROOT/packages/mp" \
  "devDependencies.@litevar/vitul-cli=link:$VITUL_ROOT/packages/cli"
```

## Add WeChat to an existing app

Add the `@litevar/vitul-mp` package and the `mpWechat` block to your
v2 root configuration. Keep the other targets. For a UI-only page, omit
`opentool` and `permissions`.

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

- Default-export a React component in a TSX or JSX entry. Use `View`, `Text`,
  `Input` and `Button` from `@litevar/vitul-mp/wechat/react`. Read input using
  `event.detail.value`. Imported CSS becomes `app.wxss`. Use class selectors
  and WeChat-compatible styles. This release supports one page and these
  four components.
- The [Notes tool](../examples/mp-agentos/src/notes.ts) imports `storage` and
  the [hook](../examples/mp-agentos/src/useNotes.ts) imports `callOpenTool`
  from `@litevar/vitul-mp`. Both targets register the same
  [tool entry](../examples/mp-agentos/src/opentool.ts). WeChat uses the SDK's
  React 18 renderer. The AgentOS example uses the project's React 19.
  Keep shared code independent of the DOM.
- Import `getLanguage`, `defineTool` and `host` from the root. WeChat-only code
  can import `wx` from `@litevar/vitul-mp/wechat`.

  The tool and page run in the same WeChat logic context. Tool calls execute
  serially and use JSON copies of requests and results. Keep secrets out of
  distributed code. QuickJS and chat grants are specific to the AgentOS host.

```ts
import { defineTool } from '@litevar/vitul-mp'
import { Notes } from './notes'

const notes = new Notes()
defineTool(({ method, params }) => notes.call(method, params))
```

## APIs and verification limits

The SDK denies undeclared permissions by default. Its checks apply to SDK
calls. WeChat manages direct calls to platform APIs.

| Permission | API | WeChat adapter | Browser |
| --- | --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | WeChat storage with a `vitul:` key prefix | In memory |
| `fs.app` | `host.fs.readText/writeText/remove` | `wx.getFileSystemManager()` relative to `USER_DATA_PATH/vitul/` | In memory |
| `file.user-selected` | `host.file.pick/readText` | `wx.chooseMessageFile`, temporary read-only handles for txt, md, csv and json files up to 512 KiB | Sample text |
| `network` | `host.http.request` | HTTPS GET and POST via `wx.request` | Mock response without external requests |

On WeChat, `capabilities.fileWrite` and `capabilities.fileSave` are false.
Even with picker permission, `file.writeText` rejects with `selected_file_read_only`
and `file.save` rejects with `unsupported`. Use `fs.writeText` for private files.
For networking,
declare both `"permissions":["network"]` and
`"network":{"allowedDomains":["api.example.org"]}`. The SDK checks the
initial request against exact lowercase hosts on HTTPS port 443. List
subdomains individually. Configure legal domains on WeChat and verify
network behavior there.

`dist-mp-wechat/project.config.json` points to `miniprogram/`. The project
contains `app.json`, `app.js`, `app.wxss`, `pages/index/`, Taro runtime code,
WXML templates and WXS helpers. Local builds use the placeholder
`touristappid`, which grants no platform access. When available, set a real
`mpWechat.appId`, rebuild and import the entire `dist-mp-wechat/` directory
in WeChat DevTools. Builds preserve `project.private.config.json`.

Check platform rendering, device behavior and permissions in WeChat.
The CLI handles local development only. Login, QR preview through WeChat,
upload, review and release remain separate steps.

## Tests

After building the CLI, use Playwright Chromium or select system Chrome
as shown here.

```sh
cargo test -p vitul-cli
PW_CHANNEL=chrome pnpm --filter @litevar/vitul-mp test
pnpm --filter @litevar/vitul-cli test
```

The suite executes generated JS with simulated page lifecycle, events and
storage to add, reopen and delete notes. It also checks reloads, permissions,
last good builds and output isolation.
