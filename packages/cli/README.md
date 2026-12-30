# Vitul CLI

[简体中文](README-zh_CN.md) · [Migrating to CLI 5](../../docs/releases/v5.0.0.md)

The Vitul CLI exposes `vitul` as its user-facing command. It runs Vitul app
lifecycle commands and uses desktop tools derived from Tauri where needed.

[CLI 5.2](../../docs/releases/v5.2.0.md) pairs with `@litevar/vitul-mp@^0.3.0` for AgentOS app models and multi-page WeChat projects.

## Development ports

New projects use `1520` for the frontend and `1521` for device hot reload
when `VITUL_DEV_HOST` is set. AgentOS preview starts at `1522` and WeChat
preview at `1523`. Both try the next free port. Use `vitul dev --target mp-agentos --port 1522`
to require that exact preview port.

## HarmonyOS mobile apps (experimental)

[CLI 5.3](../../docs/releases/v5.3.0.md) introduces the HarmonyOS commands.
In a regular project, use `vitul harmonyos init` to generate a DevEco project,
`vitul harmonyos dev` to deploy to an authorized device and `vitul harmonyos build`
to build a HAP. See [source setup and verification scope](../../docs/harmonyos.md).

## WeChat mini programs (experimental)

Use `vitul create notes --template mp-wechat` and `--target mp-wechat`
with `dev` or `build`. The `@litevar/vitul-mp` SDK supports local
preview and WeChat project generation without an account. See the
[WeChat guide](../../docs/mp-wechat.md).

## AgentOS mini programs (experimental)

Use `vitul create notes --template mp-agentos`, then select the explicit
`mp-agentos` target with `dev` or `build`. This requires Node.js 22.12+
and `@litevar/vitul-mp`. See the [guide](../../docs/mp-agentos.md)
for local source setup and QR pairing. Standalone Android and iOS commands
retain their existing behavior.

## npm packages

This package supplies the native JavaScript binding used by the public `vitul`
and `create-vitul-app` command packages. New projects also install `@litevar/vitul-cli`
as a development dependency, which provides the `vitul` script command.

The native binding and its target-specific `@litevar/vitul-cli-*` packages are
published through the GitHub Actions release workflow. The `vitul` and
`create-vitul-app` command wrappers use a separate manual workflow and may be
published independently. For local development, install the Rust CLI from a
source checkout with `cargo install --path crates/vitul-cli --locked`.

Use `vitul` for project commands, for example `pnpm vitul dev` and
`pnpm vitul build`. New Vitul projects expose no `tauri` command alias.

This JavaScript package wraps the Vitul CLI for npm distribution.
See the [Vitul architecture](../../ARCHITECTURE.md) for the runtime boundaries.

## Licenses

Inherited code retains its original copyright and license notices.
