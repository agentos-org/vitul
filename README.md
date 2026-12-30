# Vitul

[简体中文](README-zh_CN.md)

[GitHub repository](https://github.com/agentos-org/vitul) · [Supported platforms](docs/SUPPORT.md) · [Maintenance and releases](docs/MAINTENANCE.md) · [CLI 5.3 changes](docs/releases/v5.3.0.md) · [Upgrade from CLI 4](docs/releases/v5.0.0.md)

Vitul is an OpenTool-first app development toolchain. Apps on macOS, Windows,
Android, and iOS use their system WebView; AgentOS apps use an embedded WebView
based on Chromium. **Experimental HarmonyOS support** uses ArkWeb.

## Start with the user requirement

Describe observable behavior on the target platform before choosing a runtime,
API, or configuration. Trace each feature through support conditions,
configuration, implementation, packaged artifacts, startup/shutdown, and acceptance.
Explain any inapplicable step. A field, permission declaration, or successful build
alone does not prove that a feature works.

| Question | Entry point | Expected outcome |
| --- | --- | --- |
| Can the target platform support the requirement? | [Support](docs/SUPPORT.md) | Platform, execution mode, limits, and host prerequisites |
| Where should the implementation live? | [Architecture](ARCHITECTURE.md) | Frontend, business backend, or host ownership and call path |
| How do I implement a new app feature? | Creation flow below; generated `VITUL.md` and `AGENTS.md` | Project-local dependency and verification steps |
| How do I configure or package AgentOS? | [AgentOS configuration](crates/vitul-cli/src/agentos_config/README.md) | Root fields, dependencies, and package output |
| Which implementation can I reuse? | [Examples](examples/README.md) | Code, build, and startup flow matching the runtime |
| Why did a setting have no effect? | Configuration checks and the relevant implementation entry point | Separate config, artifact, authorization, and runtime failures |

Repository documentation describes current source. For a released CLI, record the
project's CLI, API, and host versions and check the [version map](docs/MAINTENANCE.md).
Start from the existing project's dependencies and generated configuration; do not
replace root config with another version's example or a packaged manifest.

## Runtime targets

| Target            | UI runtime                      | System APIs       | App backend                                                         |
| ----------------- | ------------------------------- | ----------------- | ------------------------------------------------------------------- |
| macOS and Windows | System WebView                  | Host-specific IPC | OpenTool over HTTP/JSON-RPC                                         |
| Android and iOS   | System WebView                  | Tauri IPC         | OpenTool JSON-RPC over Tauri IPC; `streamCall` uses a Tauri Channel |
| [HarmonyOS (experimental)](docs/harmonyos.md) | ArkWeb | ArkTS message port | In-process Rust OpenTool via Node-API, including streams |
| [WeChat mini programs (experimental)](docs/mp-wechat.md) | Taro React and WeChat components | WeChat JS APIs | Optional local TypeScript OpenTool |
| [AgentOS mini programs (experimental)](docs/mp-agentos.md) | Flutter system WebView | AgentOS Web Bridge | Optional TypeScript OpenTool on QuickJS-NG |
| AgentOS           | Embedded Chromium-based WebView | Host IPC bridge   | OpenTool over HTTP/JSON-RPC                                         |

Vitul targets macOS and Windows for desktop apps. General-purpose Linux desktop
apps are outside the supported scope.

Business operations belong in the OpenTool backend. Window controls, dialogs,
clipboard, notifications, and other operating-system actions go through the
host API bridge.

## HarmonyOS mobile apps (experimental)

Use `@litevar/vitul-cli` 5.3.0 or later. Run `pnpm vitul harmonyos init` to generate the DevEco
project. Configure signing, then use `pnpm vitul harmonyos dev` to deploy to an ARM64 device.
`pnpm vitul harmonyos build` produces a HAP. Add `--app` for an App Pack. See the
[HarmonyOS guide](docs/harmonyos.md) for installation, migration and verification scope.

## One SDK for both mini program targets

Both mini program targets and their shared [`@litevar/vitul-mp`](packages/mp/README.md)
SDK are **experimental**. Import `callOpenTool`, `defineTool` and APIs such as
`storage` from the package root.
Point `mpAgentos.opentool.entry` and `mpWechat.opentool.entry` at the same
file. Give each target its own page, permissions and allowed domains.
[Vitul Notes](examples/mp/) selects the adapter with `--target`.

## WeChat mini programs (experimental)

Use `vitul create field-notes --template mp-wechat` or add `mpWechat`
and `@litevar/vitul-mp` to a v2 app. Run `pnpm vitul dev --target mp-wechat`
for local browser simulation and `pnpm vitul build --target mp-wechat`
to generate `dist-mp-wechat/`. Both work without a WeChat account.
See the [WeChat guide](docs/mp-wechat.md).

After building the CLI, try [Vitul Notes](examples/mp/README.md)
on both platforms from this repository.

```sh
pnpm --filter vitul-notes run dev:all
pnpm --filter vitul-notes run build:all
```

## AgentOS mini programs (experimental)

Use `vitul create field-notes --template mp-agentos` for a mini app.
The default template keeps the Rust backend. An existing schema v2 app can
opt in through `mpAgentos` and `@litevar/vitul-mp`.

```sh
pnpm vitul dev --target mp-agentos
pnpm vitul build --target mp-agentos
```

Preview in a browser or scan the terminal QR with a signed-in AgentOS Mobile
development build. Share the resulting `dist-mp-agentos/*.agt` between Android and iOS.
See the [source setup, permissions and protocol](docs/mp-agentos.md)
and [Notes example](examples/mp/README.md).

## Coming from Tauri?

Vitul is an independently maintained, OpenTool-first toolchain derived from
the [Tauri 2 source repository](https://github.com/tauri-apps/tauri), with
inherited copyright and license notices preserved. It follows familiar Tauri
command and project conventions, while defining its own project format,
supported APIs, plugins, and AgentOS workflow. It is not an official Tauri
project, and existing Tauri apps are not automatically imported:

| Area                | Tauri                                                               | Vitul                                                                                                                |
| ------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Foundation          | Desktop app framework                                               | OpenTool-first toolchain derived from Tauri 2 source                                                                 |
| Desktop UI          | System WebView                                                      | Same system WebView on macOS and Windows                                                                             |
| CLI                 | `tauri`, `cargo tauri`                                              | `vitul`, `cargo vitul`                                                                                               |
| Project config path | `src-tauri/tauri.conf.json`                                         | `vitul.conf.json` at the project root                                                                                |
| Frontend calls      | IPC commands commonly handle host and app operations                | Host IPC handles operating-system actions; OpenTool JSON-RPC handles business operations                             |
| Build targets       | Linux, macOS, and Windows desktop apps; Android and iOS mobile apps | macOS/Windows desktop apps, Android/iOS mobile apps, experimental HarmonyOS apps, and AgentOS ARM64/x64 `.agt` apps |
| API and plugins     | Tauri APIs and its plugin ecosystem                                 | Vitul's supported APIs and plugins; shared source does not promise Tauri feature or plugin compatibility             |

Your Rust, WebView, window, permission, packaging, and CLI habits carry over.
Create a new app with `vitul create` or `pnpm create vitul-app`; Vitul uses its
own project format and does not import or automatically convert an existing
Tauri project. Android and iOS use native WebViews and Tauri IPC; Vitul
routes the OpenTool request format through that IPC, with stream events carried
by a Tauri Channel. The mobile backend is linked into the app and runs in its
native process. Mobile builds need the platform toolchains; iOS builds require
macOS and Xcode. See [Tauri's mobile prerequisites](https://v2.tauri.app/start/prerequisites/).

## Create and run an app

Vitul-created apps use a preset stack of React, TypeScript, Tailwind CSS 4,
Vite, and pnpm. Generated iOS apps target iOS 26.0. Tailwind 4 requires Safari
16.4 or newer, and is integrated through its official Vite plugin.
`@litevar/vitul` provides the global `vitul` command. To create an app with
the latest published version of `create-vitul-app`, run the following commands.

```sh
pnpm create vitul-app@latest my-app
cd my-app
pnpm install
pnpm vitul dev
```

Generated projects require Node.js 22.13 or newer and use pnpm 12.4.2.

### Development ports

| Service | Default | How to change it |
| --- | --- | --- |
| App frontend | `http://localhost:1520` | Match `server.port` in `vite.config.ts` to `build.devUrl` in `vitul.conf.json`. |
| Vite hot reload for devices | `1521` when `VITUL_DEV_HOST` is set | Set `server.hmr.port` in `vite.config.ts`. Local development normally reuses the frontend port. |
| WeChat mini program preview | `http://127.0.0.1:1523/` | Tries the next free port. Use `--port 1523` for a fixed port. |
| AgentOS mini program preview | `http://127.0.0.1:1522/` | The preview tries the next free port. Use `--port 1522` to require that port. |

The preset Vite frontend uses a fixed port. For static apps without a
`build.devUrl`, the built-in server tries ports starting at `1520`.
The QR code uses a separate temporary LAN port. Existing projects keep
their configured ports when you upgrade the CLI.

### Create an app with the global CLI

You can also install the CLI globally and create in the current empty
directory. The package name comes from the directory, and the display name is
derived from it:

```sh
npm install --global @litevar/vitul-cli
mkdir time-memo && cd time-memo
vitul create . --identifier com.example.timeMemo --yes
pnpm install
pnpm build
pnpm vitul dev
```

Use `--product-name "Time Memo"` to set the app display name and
`--window-title "Time Memo"` to override the desktop window title. The default
package name comes from the project directory; the default display name and
window title use its title-cased form. The `--identifier` value is preserved.

To run CLI changes from this repository before they are published, build it from source:

```sh
git clone https://github.com/agentos-org/vitul.git
cd vitul
cargo install --path crates/vitul-cli --locked
mkdir ../my-app && cd ../my-app
vitul create . --identifier com.example.myApp --yes
pnpm remove -D @litevar/vitul-cli
pnpm install
pnpm build
pnpm vitul dev
```

The generated package includes the published CLI by default. Remove that
dependency as shown to make package scripts use the `vitul` executable
installed from this checkout.

Choose the row for the platform where the app will run:

| Target                | Commands                                                                                                               | Runtime and build output                                                                                                                                                      | Requirements                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| AgentOS ARM64/x64     | `pnpm vitul build --target agentos`                                                                                    | AgentOS embeds a Chromium-based WebView. The `.agt` package uses manifest v1. AgentOS maps an assigned loopback host port to the configured container port. | Docker builds the Rust backend for each declared AgentOS architecture.                                                                 |
| Android               | Dev: `pnpm vitul android dev`<br>APK: `pnpm vitul android build --apk`<br>Play Store: `pnpm vitul android build --aab` | System Android WebView; produces an `.apk` or `.aab`. The OpenTool backend runs in the app process and uses Tauri IPC.                                                        | Android Studio, Android SDK/NDK, and the Android Rust target.                                                                        |
| iOS                   | Dev: `pnpm vitul ios dev`<br>Build: `pnpm vitul ios build`                                                             | System WKWebView; produces an `.ipa`. The OpenTool backend runs in the app process and uses Tauri IPC.                                                                        | macOS, Xcode, and the iOS Rust target.                                                                                               |
| [HarmonyOS (experimental)](docs/harmonyos.md) | `pnpm vitul harmonyos init`, `dev`, `build` | ArkWeb and in-process OpenTool. Outputs a `.hap` or `.app`. | HarmonyOS 5+ ARM64, DevEco tools and the Rust OHOS target. Device installation requires signing. |
| Windows               | Dev: `pnpm vitul dev`<br>Build: `pnpm vitul build`                                                                     | System WebView2; `.msi` and NSIS `.exe` installers by default.                                                                                                                | Build on Windows with Rust MSVC, Node.js/pnpm, Visual Studio C++ Build Tools (“Desktop development with C++”), and WebView2 Runtime. |
| macOS                 | Dev: `pnpm vitul dev`<br>Build: `pnpm vitul build`                                                                     | System WebView; `.app` bundle and `.dmg` disk image by default.                                                                                                               | Build on macOS with Rust, Node.js/pnpm, and Xcode Command Line Tools (`xcode-select --install`).                                     |

Vitul uses one root `vitul.conf.json` for desktop, mobile, and AgentOS settings.
Set desktop package formats with `bundle.targets` and AgentOS architectures with
`agentos.targets`. Vitul generates ignored desktop runtime config under
`src-vitul/`; edit the root config. `vitul agentos init` creates this same root
file for an existing project that was not created with `vitul create`.

For an AgentOS process app, configure `agentos.build`, `agentos.run`, and the
app metadata in `vitul.conf.json`, then run `vitul agentos validate` and
`vitul build --target agentos`. Process apps target AgentOS ARM64/x64.
Remote-web apps use `agentos.type: "remote-web"` and an HTTPS `agentos.web.url`,
and produce an architecture-independent URL package.

Process apps run in a container by default. Vitul native execution requires the
AgentOS native process profile v1, with both `mode: "native"` and a `native`
object under `agentos.execution`; mode-only legacy configs are rejected. Native
profile is limited to process apps and requires persistent data. It supports
authorized Host Providers, External Wayland, and supported system-deployment
operations. Device assignment, bind mounts, and LXC operations remain container-only.
Boot and login autostart cannot be enabled. See the
[AgentOS config guide](crates/vitul-cli/src/agentos_config/README.md) and its
[Chinese version](crates/vitul-cli/src/agentos_config/README-zh_CN.md).

OpenTool's `rpc.version: 2` is an independent API binding version. These
commands do not build the Ubuntu 24 system image or the AgentOS Desktop host
application; build those from their AgentOS projects.

## AgentOS SDKs

The default `vitul create` template includes `agentos-sdk-ts`. It calls the
Rust backend through OpenTool and only connects to the Gateway when you add
that integration. The `mp-agentos` and `mp-wechat` templates use
`@litevar/vitul-mp` for their pages and tools.

| Where your code runs | SDK | What it does |
| --- | --- | --- |
| Vitul web frontend | [`agentos-sdk-ts`](https://github.com/agentos-org/agentos-sdk-ts) | Calls a local or remote AgentOS Gateway. |
| AgentOS Mobile or WeChat mini program | [`@litevar/vitul-mp`](packages/mp/README.md) | Connects TypeScript pages to OpenTool and host APIs. Both targets are experimental. |
| AgentOS Mobile WebView and QuickJS | [`agentos-mobile-sdk-ts`](https://www.npmjs.com/package/agentos-mobile-sdk-ts) | Connects the page to OpenTool through the [WebView bridge](docs/mp-agentos.md#bridge-10-and-harness) and gives tools access to authorized Mobile services. |
| AgentOS Mobile host | [`agentos_mobile_sdk`](https://pub.dev/packages/agentos_mobile_sdk) | Runs conversations and tools in a native Dart or Flutter app. |
| AgentOS Desktop or another Dart client | [`agentos_sdk`](https://github.com/agentos-org/agentos-sdk-dart) | Calls the AgentOS Gateway from Dart. |

`@litevar/vitul-mp` depends on `agentos-mobile-sdk-ts` and uses it for
`mp-agentos` only. Mini programs can keep importing the shared API from
`@litevar/vitul-mp`. The Mobile SDK follows the `sdk.module.method()` style of
`agentos-sdk-ts` and exposes the APIs provided by the Mobile host.

For AgentOS SaaS, a Node.js 20+ backend or deployment script can use
[`agentos-plus-sdk-ts`](https://www.npmjs.com/package/agentos-plus-sdk-ts)
for sign-in, usage queries, or publishing a static site. Install it separately
in that Node.js project. Vitul templates do not include it.

## Repository layout

- `crates/vitul-cli/` contains the Vitul project generator, development runner,
  and AgentOS packagers. AgentOS settings live in the root `vitul.conf.json`.
- `crates/tauri-*` contains desktop runtime code derived from Tauri. Its Cargo
  package and Rust crate names are retained for the current engine.
- `packages/` contains the JavaScript API package (`@tauri-apps/api`), the
  Vitul CLI package (`@litevar/vitul-cli`), and the `@litevar/vitul` (command
  `vitul`) / `create-vitul-app` npm command packages.
- `crates/create-vitul-app/` contains the internal scaffold crate used by
  `vitul create`, derived from the upstream `create-tauri-app` project.

Vitul reuses parts of Tauri's source and tooling internally. New projects use
Vitul filenames and commands; the user-facing CLI entry points are `vitul`,
`cargo vitul`, and `create-vitul-app`. The JavaScript API package currently
uses the `@tauri-apps/api` name for inherited runtime modules; that package name
does not promise that existing Tauri apps or plugins work unchanged. Vitul-native
features live under `crates/vitul-*`; inherited source keeps its original
copyright and license notices.

## Project status

Vitul is a pre-1.0 project. See the [support matrix](docs/SUPPORT.md) for
platform coverage and the [maintenance policy](docs/MAINTENANCE.md) for version
and release commitments. External bug reports and pull requests belong in the
[GitHub repository](https://github.com/agentos-org/vitul).
