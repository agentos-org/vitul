# create-vitul-app

Create a Vitul application with the same CLI used by the installed project:

```sh
pnpm create vitul-app@latest my-app
cd my-app
pnpm install
pnpm vitul dev
```

This package delegates to [`@litevar/vitul-cli`](https://www.npmjs.com/package/@litevar/vitul-cli).

Version `0.8.0` requires Vitul CLI `^5.1.0`. The default template uses a Rust OpenTool
backend. Use `pnpm create vitul-app@0.8.0 notes --template mp-agentos` or
`--template mp-wechat` to create a mini program with the shared `@litevar/vitul-mp` SDK.
See the [CLI 5 upgrade guide](../../docs/releases/v5.0.0.md) for local builds
before the npm release.
