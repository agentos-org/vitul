# @litevar/vitul

The `vitul` command delegates to [`@litevar/vitul-cli`](https://www.npmjs.com/package/@litevar/vitul-cli).
Install it globally with `npm install --global @litevar/vitul`, or run commands
from a project that has `@litevar/vitul-cli` installed.

Wrapper `0.8.0` requires CLI `^5.1.0`. Run `vitul --version` to check the CLI version.
See the [upgrade guide](../../docs/releases/v5.0.0.md) for the new development
ports and instructions for building from source.

Create an application with `vitul create my-app`, then use `vitul dev` and
`vitul build --target agentos` from the project directory. New apps keep their
desktop, mobile, and AgentOS settings in the root `vitul.conf.json`.

For experimental [HarmonyOS mobile support](https://github.com/agentos-org/vitul/blob/main/docs/harmonyos.md),
use CLI 5.3.0 or later. Run `vitul harmonyos init`, configure signing, then run `vitul harmonyos dev`
or `vitul harmonyos build`.

For experimental WeChat support, use `vitul create notes --template mp-wechat`. Select
`--target mp-wechat` with `dev` and `build` for offline browser simulation and
local project generation. See the [WeChat guide](https://github.com/agentos-org/vitul/blob/main/docs/mp-wechat.md).

To create an AgentOS mini program, use `vitul create notes --template mp-agentos`.
Run `vitul dev --target mp-agentos` for preview and
`vitul build --target mp-agentos` for a shared Android/iOS archive.
This target requires Node.js 22.12+ and `@litevar/vitul-mp`. See the
[development guide](https://github.com/agentos-org/vitul/blob/main/docs/mp-agentos.md)
for checkout setup before the matching npm release.
