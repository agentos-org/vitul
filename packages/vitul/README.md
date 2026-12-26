# @litevar/vitul

The `vitul` command delegates to [`@litevar/vitul-cli`](https://www.npmjs.com/package/@litevar/vitul-cli).
Install it globally with `npm install --global @litevar/vitul`, or run commands
from a project that has `@litevar/vitul-cli` installed.

Create an application with `vitul create my-app`, then use `vitul dev` and
`vitul build --target agentos` from the project directory. New apps keep their
desktop, mobile, and AgentOS settings in the root `vitul.conf.json`.

To create an AgentOS mini program, use `vitul create notes --template mp-agentos`.
Run `vitul dev --target mp-agentos` for preview and
`vitul build --target mp-agentos` for a shared Android/iOS archive.
This target requires Node.js 22.12+ and `@litevar/vitul-mp-agentos`. See the
[development guide](https://github.com/agentos-org/vitul/blob/main/docs/mp-agentos.md)
for checkout setup before the matching npm release.
