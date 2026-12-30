# Build a WeChat mini program with Vitul (experimental)

[简体中文](mp-wechat-zh_CN.md) · [Vitul Notes](../examples/mp/README.md) · [SDK](../packages/mp/)

`mp-wechat` generates a local WeChat project from one or more React pages and an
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
outputs live under `examples/mp/` alongside the single
[project configuration](../examples/mp/vitul.conf.json).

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

To test a source checkout, set `VITUL_ROOT` to the absolute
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
  and WeChat-compatible styles. See the full list below.
- The [Notes tool](../examples/mp/src/notes.ts) imports `storage` and
  the [hook](../examples/mp/src/useNotes.ts) imports `callOpenTool`
  from `@litevar/vitul-mp`. Both targets register the same
  [tool entry](../examples/mp/src/opentool.ts). WeChat uses the SDK's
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

## Pages, tabs and subpackages

Existing `mpWechat.frontend.entry` builds still use `pages/index/index`.
For multiple pages use CLI 5.2.0 and SDK 0.3.0 or later. Replace the value of
`mpWechat.frontend` with the object below. Choose either `entry` or `pages`.
The first page is the launch page. See [Notes](../examples/mp/vitul.conf.json).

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

- Give each `path` a unique name without a leading slash or extension.
  Use letters, digits, underscores and hyphens in each segment. Keep runtime
  filenames reserved. Resolve `entry` from the project root. `title` is optional.
- An optional `tabBar` supports two to five distinct main pages, text labels
  and the three six-digit hex colors above. Use `switchTab` without query
  parameters. Switching tabs preserves their mounted state.
- Each regular subpackage lists pages relative to its `root`. Roots cannot
  overlap or contain main pages. Open the editor at `/editor/text/index`.
  Each subpackage gets its own JS and styles. React, the SDK and the tool
  live in the main package. Import private modules from subpackage pages.
  Independent subpackages are outside this release.
- Browser preview uses the same configuration, tabs and back button. It requests
  subpackage code and CSS on first use. Saving sources rebuilds and reloads.
  Restart after configuration changes. Rebuilding retires unchanged output
  files of removed pages and keeps private DevTools settings.

### Navigation and page lifecycle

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

Import `navigateTo(url)` to push a page, `redirectTo(url)` to replace one,
`navigateBack(delta)` to pop one or more, `reLaunch(url)` to reset the stack
and `switchTab(url)` to change tabs from `@litevar/vitul-mp/wechat`.
These return promises and reject on failure. Use encoded query parameters
on non-tab URLs. Preview supports ten levels. The `/wechat/react` export
`useRoute()` returns `{ path, params }`. The `usePageLoad`, `usePageShow`, `usePageReady`,
`usePageHide` and `usePageUnload` hooks receive that same route.
Refresh lists on return with `usePageShow`.

### Components

Import from `@litevar/vitul-mp/wechat/react`. Check [component types](../packages/mp/src/wechat/react.ts) for the supported props and events.

| Purpose | Components |
| --- | --- |
| Layout and content | `View`, `Text`, `Image`, `ScrollView`, `Swiper`, `SwiperItem`, `Progress` |
| Forms | `Input`, `Textarea`, `Switch`, `Checkbox`, `CheckboxGroup`, `Radio`, `RadioGroup`, `Picker` (single selector), `Slider` |
| Actions | `Button`, `Navigator` |

Import local PNG, JPEG, GIF or WebP images to inline them in the bundle.
Preview uses browser controls and local images. Check gestures, keyboard,
scroll behavior and rendering in WeChat.

## APIs and verification limits

The SDK denies undeclared permissions by default. Its checks apply to SDK
calls. WeChat manages direct calls to platform APIs.

| Permission | API | WeChat adapter | Browser |
| --- | --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | WeChat storage with a `vitul:` key prefix | In memory |
| `fs.app` | `host.fs.readText/writeText/remove` | `wx.getFileSystemManager()` relative to `USER_DATA_PATH/vitul/` | In memory |
| `file.user-selected` | `host.file.pick/readText` | `wx.chooseMessageFile`, temporary read-only handles for txt, md, csv and json files up to 512 KiB | Browser file picker |
| `network` | `host.http.request` | HTTPS GET and POST via `wx.request` | Mock response without external requests |

With `file.user-selected`, `file.pick()` still returns one read-only handle or
`null`. `pickFiles(count)` accepts 1–100 files, defaults to 9 and returns an
empty array on cancellation. `capabilities.fileWrite` remains false.
`file.writeText` rejects with `selected_file_read_only`. Declare `fs.app` to
save an edited private copy. Bind download and sharing to separate buttons.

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

- `file.save` uses `wx.saveFileToDisk` on supported desktop clients and a
  download in preview. Check `capabilities.fileSave` first. Unsupported clients
  reject with `unsupported`.
- `shareFile` opens the WeChat chat chooser via `wx.shareFileMessage`.
  In preview it prompts before downloading a local copy. Both exports accept
  the same extensions and up to 512 KiB of UTF-8 text, return `null` on
  cancellation and clean up temporary files. See [Files](../examples/mp/src/wechat/files.tsx)
  and the [editor](../examples/mp/src/wechat/editor.tsx).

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

## WeChat acceptance checks

1. Import a build with an authorized AppID. Check tabs, titles, input, scrolling and back gestures.
2. Add a note and tap it to load the editor subpackage. Return and check the draft.
3. Select several text files, edit one, save a copy, restart and check that the copy survived and the original stayed intact.
4. On mobile check chat sharing, cancellation and denied permissions. Verify disk export on a supported desktop client.
