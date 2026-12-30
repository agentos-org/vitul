# Build an AgentOS mini program with `mp-agentos`

[简体中文](mp-agentos-zh_CN.md) · [Notes example](../examples/mp/) · [`@litevar/vitul-mp`](../packages/mp/)

Use `mp-agentos` for the CLI target, template and `app.json` platform.
Configure the project under `mpAgentos` in `vitul.conf.json`. Both Android and
iOS run the same `.agt` in AgentOS Mobile. Update the development host and
rebuild any older packages together. The host checks the exact platform
for local packages and QR sessions.

The system WebView renders the UI. Each optional TypeScript OpenTool call
gets its own QuickJS instance outside the WebView. Packaging requires the
Vitul CLI, Node.js 22.12+, pnpm and tar. It runs independently of Docker,
Tauri, the Rust app backend, Android SDK and Xcode.

The [Notes example](../examples/mp/README.md) also supports [WeChat](mp-wechat.md).
Use `pnpm --filter vitul-notes run dev:all` for two local previews and
`pnpm --filter vitul-notes run build:all` to build both outputs.

Both targets can use [one tool entry](../examples/mp/src/opentool.ts).
Import `defineTool`, `callOpenTool`, `storage`, `fs`, `file` and `http` from
`@litevar/vitul-mp`. The `host` object also groups these four APIs.
On AgentOS, use `callOpenTool` from the page and access host APIs inside
the tool. AgentOS-specific exports live under `@litevar/vitul-mp/agentos`.

## Try this checkout

Run these commands at the Vitul repository root. Compiling the CLI itself
from source requires the Rust toolchain.

```sh
pnpm install --frozen-lockfile
pnpm --filter @litevar/vitul-cli run build:debug
pnpm --filter vitul-notes check
pnpm --filter vitul-notes dev
```

Open the browser URL. Add a note, rotate the screen, change language and
theme, then delete the note. Run `pnpm --filter vitul-notes build` in a
second terminal. Inspect the archive in `examples/mp/dist-mp-agentos/`
with `tar -tzf <path>`. This example needs only the storage permission.

## Start a project

The Rust CLI, `cargo vitul` and the npm CLI all accept
`--target mp-agentos`, `--target=mp-agentos` and `-t mp-agentos`.
The template provides `pnpm dev` and `pnpm build` as shortcuts.

```sh
vitul create field-notes --template mp-agentos --identifier org.example.fieldnotes
cd field-notes
pnpm install
pnpm vitul dev --target mp-agentos
pnpm vitul build --target mp-agentos
```

To test a source checkout, set `VITUL_ROOT` to the absolute path of the
built checkout. Use `node "$VITUL_ROOT/packages/cli/vitul.js" create ...`
for the first command. Inside the new directory run this extra step before
`pnpm install`. Keep the local links out of published projects.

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

### Add `mp-agentos` to a desktop app

Add `@litevar/vitul-mp` and the `mpAgentos` block below to the
existing project. Keep the Rust OpenTool implementation in `backend/` and
the existing desktop and AgentOS process app targets. Reuse `index.html` or `src/main.tsx`
if portable. Otherwise add `src/mp-agentos/` and share components, parameter
types and method names. Only `mp-agentos` substitutes its bridge for relative
imports resolving to the conventional `src/opentool.ts`. Keep window APIs,
Tauri IPC and streaming operations in the other entry points. This target
uses an isolated Vite setup. Import assets explicitly. Project Vite plugins,
aliases, environment files and public directory copying are disabled.
`agentos.targets` selects the architecture for AgentOS process apps (ARM64/x64). `vitul android`
and `vitul ios` still build standalone apps.

## Root configuration

This sample shows all permissions. Request only those the app uses.
Use project-relative paths. `frontend.entry` accepts HTML, JS, JSX, MJS, TS
or TSX. Script entries get generated HTML with a `#root` mount point.
For a Web-only app use `"mpAgentos":{"frontend":{"entry":"index.html"},"icon":"icon.png"}`.
Omit the entire `opentool` block in that case. With a tool, use a separate
entry. Omitting `schema` keeps all methods private to the UI.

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

The lowercased reverse-DNS `identifier` becomes the stable `bundleId`.
Use canonical SemVer for `version` and optional `minHostVersion`.
The host currently implements compatibility level `1.0.0`. Optional
`nameZh` and `icon` default to root `nameZh` and a PNG in `bundle.icon`.
Use a PNG up to 4096 × 4096 and 1 MiB. Absolute file paths, symlinks,
traversal and external resources are forbidden.

## Browser and device preview

- The browser preview starts at `http://127.0.0.1:1522/`. Vite tries the next
  free port if needed. Open the URL printed in the terminal. With `--port 1522`,
  startup fails if that port is busy. Use `--no-qr` for browser only.
  The preview offers
  320, 390 and 412 px layouts, rotation, light and dark modes, Chinese
  and English, insets and a capsule overlay. The mock bridge runs QuickJS
  with in-memory data, sample file operations and simulated HTTP replies.
- Put a signed-in AgentOS Mobile development build on the same private
  IPv4 network. Open Scan, scan the terminal QR, verify the address and
  approve the listed permissions and domains. Select a local interface with
  `--host 192.168.1.20` if needed. The QR code carries a separate temporary LAN port.
  Allow that port through the development machine's firewall. Keep QR codes and logs private.
- The QR carries `vitul://dev/<IPv4>/<port>/<certificate SHA-256>/<one-time ticket>`.
  Tickets expire after five minutes. Type `q` then Enter in an interactive
  terminal to refresh, or restart the command. Flutter pins the ephemeral
  certificate before HTTPS pairing and keeps the credential outside JS.
  The two-hour session supports Vite HMR and forwards page console messages.
  Avoid logging secrets. Tool edits apply on the next call. Restart and
  pair again for manifest changes. Closing the preview clears session data.
- For a local test, import the archive into My Files, tap it and verify
  the SHA-256 and permissions. Use trusted test code only. Both development
  paths require a debug host or explicit `--dart-define=VITUL_DEVELOPMENT=true`.
  Unsigned packages use account, app ID and archive digest to scope stored
  data. Rebuilding can create a separate data directory.

## Archive and Manifest v1

The filename is `dist-mp-agentos/<normalized-name>-<version>-mp-agentos.agt`.
The first file in this tar.gz is `app.json` at the archive root. It is
accompanied by `icon.png`, `web/index.html`, local resources in `web/assets/`
and the optional tool files named below. The localized name uses AgentOS's
`name_zh` field.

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

`permissions` defaults to an empty array. Omit absent localized names,
minimum versions, network policy, tools and schemas. Distribution IDs,
download URLs and installation paths stay outside the package. A temporary
build tree and a file allowlist exclude native code, sidecars, source maps,
preview frames, mock data and debug endpoints. The build caps staged Web
and script files at 1000 and 56 MiB total, and the compressed archive at
32 MiB. The host limits decompressed tar to 64 MiB, the tool script to
4 MiB and its description to 1 MiB. The CLI atomically replaces the previous
package after success and prints the path, byte length and SHA-256.

## WebView and layout

Import `@litevar/vitul-mp/agentos/style.css` only from the `mp-agentos` entry. From
`@litevar/vitul-mp/agentos/react`, use `MiniAppLayout` around `MiniAppHeader`,
`MiniAppContent` and `MiniAppBottomBar`, in order. Use `SafeArea` separately
for standalone content to avoid double padding. `useMiniAppLayout()` reports
viewport size, language, theme and the capsule rectangle.

- The viewport uses `width=device-width,initial-scale=1,viewport-fit=cover`.
  Backgrounds cover the dynamic viewport. Controls observe the four
  `--agentos-safe-top/right/bottom/left` variables with
  `env(safe-area-inset-*)` fallbacks. Flutter already adjusts WebView height
  for the keyboard.
- Flutter draws the capsule. Reserve 112 × 56 CSS px in the upper right
  below the top inset by default. The new host sends its actual rectangle
  via `--agentos-capsule-x/y/width/height` and adjusts
  `--agentos-header-left/right` and `--agentos-footer-left/right` on rotation
  and drag.
- A temporary loopback origin serves Web resources. CSP restricts page
  connections, external scripts, frames and forms. Route application
  requests through `host.http.request` in a tool. OpenTool uses the bridge.

## Recently opened card status

This feature requires `@litevar/vitul-mp` 0.2.0 or later and a Mobile host
that supports card updates.

Call `setRecentStatus` in a page to display one line of plain text below
its snapshot. Preinstalled, installed and local `.agt` apps can use it.
Web-only pages need no OpenTool entry or additional permissions.

```ts
import { setRecentStatus } from '@litevar/vitul-mp'

setRecentStatus('Exporting 3 of 8')
setRecentStatus('Export complete')
setRecentStatus(null)
```

Plain HTML can use `window.agentos.setRecentStatus(text)` or its alias
`window.agentosMobile.setRecentStatus(text)`. The page function returns
whether it submitted the update. Blank text and `null` clear the custom
label. Invalid types and strings longer than 128 UTF-16 code units return
`false` and leave the previous label intact. Mobile collapses whitespace
and shows an ellipsis when the line doesn't fit. Avoid sensitive content.

Minimizing keeps the status. An authorized QuickJS tool can call
`await host.setRecentStatus('Export complete')` during execution to update
the same card. Updates keep the card in place and don't start a background
task. Reloading, relaunching, explicitly closing, removing the card or
signing out clears the custom label. Browser preview shows it below the
simulated phone. Paired live previews have no card and return `false`, as
does the WeChat target.

## Async QuickJS runtime

Tools compile to a single neutral ES2020 IIFE. The example uses
`opentool-ts/opentool-tool`. `defineTool` installs the global
`callTool({method, params, snapshot})` function. Return a Promise resolving
to a JSON object. All input is JSON. Flutter supplies the snapshot, currently
`{}` for generic apps. Each call starts fresh, with 48 MiB of memory, two
seconds of script execution, 30 seconds including host waits, and up to 64
host requests. Calls sharing a data directory run serially. Node APIs, DOM,
timers and runtime module loading are unavailable. This example uses storage.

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

| Permission | API from `@litevar/vitul-mp` | Host behavior |
| --- | --- | --- |
| `storage` | `host.storage.get/set/remove` | JSON values, missing keys return null |
| `fs.app` | `host.fs.readText/writeText/remove` | App-private relative paths, no parent traversal |
| `file.user-selected` | `host.file.pick/readText/writeText` | Foreground picker for txt, md, csv and json up to 512 KiB. Opaque handle, confirmation and revision check on write |
| `file.user-selected` | `host.file.save(name, text)` | Save a new UTF-8 txt, md, csv or json file up to 512 KiB. Returns `{ name }` or `null` on cancellation. |
| `network` | `host.http.request(url, {method, body})` | Requires nonempty `network.allowedDomains`. Returns `{status, body}` |
| `modelkit` | `host.modelkit.registerAppModel({ request })` | Register metadata in the foreground. Handle chat requests with `modelkit.onChatCompletion` in QuickJS. |

Call `const saved = await host.file.save('Note.md', text)` in a foreground tool.
The user chooses the folder and can change the suggested filename in My Files.
The host returns the final name without a path or handle. Existing files cannot
be overwritten. Use `pick()` and `writeText()` to edit a selected file.
The browser preview accepts the suggested name without writing to disk.

Private files and storage share 16 MiB and 1024 items, up to 1 MiB each.
Allow exact lowercase DNS names without wildcards, IPs, schemes or paths.
List subdomains separately. Use GET or POST over HTTPS on port 443. Supply
POST bodies as JSON strings. The host checks DNS answers, connects directly
to a checked public address and verifies TLS with the original hostname.
Redirects and proxies are disabled. Request and response bodies are each
limited to 1 MiB and the request times out after 12 seconds.

## Register a chat model

Use `@litevar/vitul-cli` 5.2.0 and `@litevar/vitul-mp` 0.3.0 or later with a Mobile host that supports app models. CLI 5.1 rejects the `modelkit` permission.

Declare `modelkit` and set `opentool.entry` to a QuickJS module in `mpAgentos`.
No tool schema or Open tools grant is required. This example expects your own backend
to return a plain text stream. Replace the example domain. Omit the network permission
and domain configuration for local processing.

```json
{
  "permissions": ["modelkit", "network"],
  "opentool": { "entry": "src/chat.ts" },
  "network": { "allowedDomains": ["chat.example.org"] }
}
```

Call `registerChat()` on page load each time the app opens. Foreground tools can
also use `host.modelkit`. Send only model metadata. Keep provider API keys on your
backend and out of packages, logs and bridge requests. Registration and update
reject `apiKey`, `baseUrl` and `headers`.

Register a `chat` model with a non-empty `modelEndpoints` array. A partial update
that omits it keeps the existing paths. Mobile removes duplicates in declaration
order and uses `/v1/chat/completions` if present, otherwise the first path.

| Path in `modelEndpoints` | Request fields | Text delta |
| --- | --- | --- |
| `/v1/chat/completions` | `messages`, `max_tokens` | `choices[0].delta.content` |
| `/v1/responses` | `input`, `instructions`, `max_output_tokens` | `response.output_text.delta` |
| `/v1/messages` | `messages`, `system`, `max_tokens` | `content_block_delta` |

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

Install a handler at module scope in `src/chat.ts`. Each request runs in a fresh
QuickJS instance. Route by `request.model` and use your own backend protocol.
The third argument is the selected path. Mobile encodes the request in the
corresponding format, so your app can forward the body unchanged.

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

- Write plain text deltas or JSON events for the selected endpoint. The example assumes a plain text backend. For SSE, parse events across network chunk boundaries and pass their JSON objects to `stream.write`. A handler can also return a string or a complete response object in the selected format.
- Models support text chat, optional image input and reasoning. Tool calling is disabled. Chat requests are limited to 1 MiB and 180 seconds. The HTTPS allowlist applies. In a handler, `host.http.stream` allows up to 8 MiB per response and a 60-second read timeout.
- On first registration Mobile explains that the app receives conversation history. **Always allow** applies to that account, publisher and installed app. Changing the domain list requires fresh approval. **Allow once** and unsigned previews last until the app closes. Live QR previews end with their page.
- Registration returns `{ success, id, updated }`. The same name keeps its ID within a session. Each app may register up to 32 chat models. Manage them with `listAppModels()`, `updateAppModel({ modelId: id, request: { alias: 'New name' } })`, `toggleAppModel({ modelId: id })` and `unregisterAppModel({ modelId: id })`.
- Minimize the app and select its model in **App models** in Harness. Closing stops requests and removes the models. Uninstalling clears the grant. Manage access from **Settings → Third-party models → App models** or the app menu. After denial or revocation, registration returns `permission_denied` until the user re-enables access. Browser preview simulates registration. WeChat has no ModelKit.

## Bridge 1.0 and Harness

The [page adapter](../packages/mp/src/agentos/index.ts) in `@litevar/vitul-mp`
uses `sdk.opentool.call()` and `sdk.modelkit` from the npm dependency
`agentos-mobile-sdk-ts@^0.2.0`. The WebView bridge
uses non-streaming `POST /opentool/call` for tools and `/modelkit/app-models`
and its per-model routes for ModelKit.
The [QuickJS adapter](../packages/mp/src/agentos/runtime.ts) uses the separate
`agentos-mobile-sdk-ts/quickjs` entry for chat callbacks, streaming HTTP,
storage and file access.
Mobile checks the app's permissions on each call.

Import `callOpenTool` from `@litevar/vitul-mp` and call
`await callOpenTool('save_note', {text:'hello'})` in the page.
The SDK prefers `window.agentos.bridge.request` and supports
`window.agentosMobile.bridge.request`. These names belong to the host WebView API.
Use `mpAgentos` only for project configuration. Both IDs must match in the
request and reply.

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

Transport and JSON-RPC errors, `result.error` and malformed replies reject
the call. An absent bridge produces `bridge_unavailable`. Streaming and HTTP
fallback are disabled. List only grantable methods in the OpenTool 2.0.0
`functions` array of `opentool.json`. Use up to 32 unique names, each 1–48
ASCII letters, digits or underscores. Notes exports list and add only.

For a local package, grant the current chat access from the native capsule
menu. Use a model that supports tools. Calls can continue after the page
closes and results go to that chat's model. Revoke via the app chip. Grants
end on logout or process exit. Live previews cannot export to Harness.
Background calls cannot use selected-file handles.

## Host support and rollout

The existing Flutter host provided a full-screen WebView, safe insets,
capsule, app switching, bundled QuickJS and the original
`agentos.web.bridge` envelope. The two repositories now implement the
proposed v1 manifest, generic channel, capsule geometry, async APIs, permission
checks, chat grants and QR preview together. Older hosts need the update.
Cory and Toney keep their bundled implementations. Public distribution still
needs publisher verification, signed packages,
a production isolation model, installation, updates and data migration.
Agent Store and bundled app migration are separate work.
