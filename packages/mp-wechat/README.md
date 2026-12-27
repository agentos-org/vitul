# @litevar/vitul-mp-wechat

Build a WeChat mini program locally with Vitul and the Taro React renderer.
Tooling requires Node.js 22.12+ and the matching Vitul CLI.

| Import | Use |
| --- | --- |
| `@litevar/vitul-mp-wechat` | Call a tool with `callOpenTool` or read the language with `getLanguage` |
| `@litevar/vitul-mp-wechat/react` | Render a React page using `View`, `Text`, `Button` and `Input` |
| `@litevar/vitul-mp-wechat/runtime` | Register a TypeScript tool with `defineTool` and use the async `host` APIs |
| `@litevar/vitul-mp-wechat/tooling` | Node entry invoked by the CLI |

Use `vitul create notes --template mp-wechat`, or add `mpWechat` to a v2 app.
Run `pnpm vitul dev --target mp-wechat` for local browser simulation and
watch mode. Run `pnpm vitul build --target mp-wechat` to produce the
`dist-mp-wechat/` project. These commands work without a WeChat account.

See the [guide](https://github.com/agentos-org/vitul/blob/main/docs/mp-wechat.md)
or [中文指南](https://github.com/agentos-org/vitul/blob/main/docs/mp-wechat-zh_CN.md)
for source checkout setup, permission declarations and device testing limits.
