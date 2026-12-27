# @litevar/vitul-mp-agentos

SDK and build tools for AgentOS mini programs. Use `--template mp-agentos`
to create a project, or add `mpAgentos` to an existing `vitul.conf.json`.
The CLI sets the manifest platform to `mp-agentos` for AgentOS Mobile.
Tooling requires Node.js 22.12+. React is optional for Web-only projects.

| Import | Environment |
| --- | --- |
| `@litevar/vitul-mp-agentos` | Use `callOpenTool(method, params)` in the WebView |
| `@litevar/vitul-mp-agentos/react` | Layout, header, content, bottom bar, safe area and layout hook |
| `@litevar/vitul-mp-agentos/style.css` | Scoped mini app styles, imported by the mini app UI only |
| `@litevar/vitul-mp-agentos/runtime` | Use `defineTool` and async `host` APIs in QuickJS |
| `@litevar/vitul-mp-agentos/tooling` | Node entry used by the Vitul CLI |

In a foreground QuickJS tool with `file.user-selected`, use
`await host.file.save('Note.md', text)` to export a new file. The result is
`{ name }` or `null` on cancellation. Use `host.file.pick()` to request a read handle.

Use `pnpm vitul dev --target mp-agentos` for browser and QR preview.
The browser preview starts at `http://127.0.0.1:1522/` and tries the next
available port. Pass `--port 1522` to pin it. Pairing uses a separate temporary port.

Use `pnpm vitul build --target mp-agentos` for a shared Android/iOS package.
The browser mock and device pairing endpoint run only during development.

See the [guide](https://github.com/agentos-org/vitul/blob/main/docs/mp-agentos.md)
and [中文文档](https://github.com/agentos-org/vitul/blob/main/docs/mp-agentos-zh_CN.md).
In the source tree, build the CLI and run `pnpm --filter @litevar/vitul-mp-agentos test`
with Playwright Chromium installed, or set `PW_CHANNEL=chrome` for system Chrome.
