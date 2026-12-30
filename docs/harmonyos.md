# HarmonyOS mobile apps (experimental)

[简体中文](harmonyos-zh_CN.md)

This target uses the regular Vitul application template on ARM64 phones and tablets running
HarmonyOS 5.0.0 (API 12) or later. It embeds the Web frontend and Rust OpenTool backend
in one entry module. Signing, device behavior and distribution still need verification
with the HarmonyOS toolchain and a target device.

## Use the npm CLI

`@litevar/vitul-cli` first includes the HarmonyOS commands in 5.3.0. To create a new app, run

```sh
npx --yes @litevar/vitul-cli@5.3.0 create field-notes --yes
cd field-notes
pnpm install
pnpm vitul harmonyos init
```

In existing projects, run `pnpm add -D @litevar/vitul-cli@^5.3.0` and check the
local CLI with `pnpm exec vitul harmonyos --help`. For templates from 5.2.0 or
earlier, [merge the frontend adapter](#configuration-and-migration) as well.

## Try the source CLI

Run these commands from the repository root.
The example creates a temporary project and points its script at the locally built CLI.

```sh
cargo build --locked -p vitul-cli --bin vitul
cli="$PWD/target/debug/vitul"
cd "$(mktemp -d)"
"$cli" create field-notes --yes
cd field-notes
pnpm pkg delete 'devDependencies["@litevar/vitul-cli"]'
pnpm pkg set "scripts.vitul=$cli"
pnpm install
pnpm vitul harmonyos init
```

You can also use [Vitul Demo](../examples/starter/vitul-demo/README.md). Prepare its frontend
dependencies as documented and run `../../../target/debug/vitul harmonyos init` in that directory.

## Build and deploy

1. Run `pnpm vitul harmonyos init` to generate `src-vitul/gen/harmonyos/`. This step runs
   without the HarmonyOS SDK. Open that directory in DevEco Studio and configure signing
   under Project Structure. Vitul creates the root `build-profile.json5` only if missing.
   Keep signing material local. The CLI refreshes the other host files.
2. Install the [Rust OHOS target](https://doc.rust-lang.org/rustc/platform-support/openharmony.html)
   in the toolchain used by both Cargo and rustc. Follow the [HarmonyOS command line tools guide](https://developer.huawei.com/consumer/en/doc/HarmonyOS-Guides/ide-commandline-get/)
   to configure the SDK and put `ohpm`, `hvigorw` and `hdc` on PATH.
3. Choose a command below. Builds and deployments refresh the project, run
   `build.beforeBuildCommand` and bundle local resources from `build.frontendDist`.
   Run the command again after editing code.

```sh
rustup target add aarch64-unknown-linux-ohos
pnpm vitul harmonyos build --debug --no-bundle
pnpm vitul harmonyos dev
pnpm vitul harmonyos build
pnpm vitul harmonyos build --app
```

| Command | Result |
| --- | --- |
| `build --debug --no-bundle` | Stage the web assets and Rust static library for DevEco Studio. Skips ohpm and Hvigor. |
| `dev` | Build a debug HAP, install the signed package and start EntryAbility once. Use `hdc list targets` and `--device ID` to select a device. Live reload is unavailable. |
| `build` | Produce a release HAP under `entry/build/default/outputs/default/` in the generated project. Add `--debug` for a debug HAP. |
| `build --app` | Ask Hvigor to produce a distribution App Pack under `build/outputs/default/`. Verify its signing before submission. |

[Device installation](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/hap-package/)
requires a signed `.hap`. If only an `-unsigned.hap` appears, check signing, device
authorization and the bundle name in DevEco Studio.

The generated module declares `phone` and `tablet` per [Huawei's device type configuration](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/module-configuration-file/).
The public OpenHarmony 5.0.0 SDK validator expects `default` for phones and rejects
`phone`. Validate the complete project with DevEco Studio and the HarmonyOS SDK.

## Configuration and migration

The default template needs no additional fields. In a root `vitul.conf.json` with
`schemaVersion: 2`, these settings are optional.

```json
{
  "harmonyos": {
    "bundleName": "com.example.field_notes",
    "versionCode": 1001,
    "readPasteboard": false
  }
}
```

- The default bundle name uses `identifier` with hyphens converted to underscores.
  Use at least three dot-separated parts and start with a letter. Each part contains
  letters, digits and interior underscores. Check for collisions before release.
- The version name comes from `version`. The default version code is
  `major × 1000000 + minor × 1000 + patch + 1`. Prerelease suffixes do not increase
  it. Override `versionCode` with an increasing positive integer when needed.
- Icons use `app-icon.png`, falling back to the first PNG in `bundle.icon`.
  Use a command string for `build.beforeBuildCommand` and a local directory containing
  `index.html` for `build.frontendDist`. Use relative asset URLs and avoid symlinks.
  Both debug and release builds load packaged resources.
- Existing v2 projects need a `vitul-backend` library at `backend.manifest` with the
  template's `create_server` and `VitulOpenToolServer` interfaces. Check custom Rust
  dependencies for OHOS support. Merge the frontend adapters from
  [harmonyos.ts](../crates/vitul-cli/templates/harmonyos.ts),
  [opentool.ts](../crates/vitul-cli/templates/opentool.ts) and
  [host.ts](../crates/vitul-cli/templates/host.ts). Statically import `host` or `opentool`
  at startup to receive the port when the page loads. The CLI preserves application sources.

## Capabilities and verification

ArkWeb serves `https://vitul.invalid/index.html` from bundled resources. Only that origin receives
the [message port](https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/web-app-page-data-channel/).
The app declares internet permission. Node-API calls the in-process OpenTool router without
an HTTP listener. Frontend calls use `getOpenToolVersion`, `loadOpenTool`, `callOpenTool`
and `streamCallOpenTool`.

Host operations cover backgrounding, closing, selecting one file (temporary URI), clipboard
writes, notifications and external HTTP(S) links. Clipboard reads default to off.
Enabling `readPasteboard` also requires a [restricted permission and user consent](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/get-pastedata-permission-guidelines/).
Maximize, restore, fullscreen, directory selection, save dialogs and sidecars are unavailable.
Handle denied and unsupported operations in the app.

On a device, launch offline and check that the page shows `harmonyos`. Call `greet` with a
non-ASCII name and verify the reply. Use `streamCallOpenTool` for the same method and check
`start → data → done`. Check an unknown method, denied permissions, background and resume,
exit and relaunch.
