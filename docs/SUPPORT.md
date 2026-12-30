# Supported Platforms and Features

Vitul is a pre-1.0 project. This page describes what the current source tree
implements and what its automated checks cover. Vitul adopts familiar Tauri
commands and development conventions, but does not promise feature or plugin
compatibility or automatically import existing Tauri projects.

## Platform matrix

| Target          | UI and system APIs                                           | OpenTool transport                                                                                   | Build output                                                     | Current validation                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS desktop   | System WebView and Vitul host APIs                           | Local backend over HTTP/JSON-RPC                                                                     | `.app` and, by default, `.dmg`                                   | Inherited workflows exercise some desktop code; app signing and distribution remain app-owner tasks.                                                                                                |
| Windows desktop | WebView2 and Vitul host APIs                                 | Local backend over HTTP/JSON-RPC                                                                     | `.msi` and, by default, NSIS `.exe`                              | Inherited workflows exercise some desktop code; app signing and distribution remain app-owner tasks.                                                                                                |
| Android         | Android System WebView and Vitul host APIs                   | OpenTool router linked into the app process and called over native IPC; streams use a native channel | `.apk` or `.aab`                                                 | Existing mobile workflows exercise some runtime code. Validate app-specific OpenTool behavior on a device or emulator.                                                                              |
| iOS             | WKWebView and Vitul host APIs                                | OpenTool router linked into the app process and called over native IPC; streams use a native channel | `.ipa`                                                           | Existing mobile workflows exercise some runtime code. Validate app-specific OpenTool behavior on a device or simulator.                                                                             |
| [HarmonyOS mobile (`harmonyos`)](harmonyos.md), experimental | ArkWeb, ArkTS and a subset of host APIs | Message port and Node-API to in-process OpenTool, including streams | DevEco project, `.hap` for devices or `.app` for distribution | Configuration, generation, messaging and ARM64 native library builds. Hvigor packaging, signing, permissions and device behavior require platform verification. |
| [WeChat mini programs (`mp-wechat`)](mp-wechat.md), experimental | Taro React and WeChat JS APIs | Local TypeScript OpenTool | `dist-mp-wechat/` project | Browser simulation, page navigation, subpackages, files and permission checks. Device verification and release require WeChat. |
| [AgentOS mini programs (`mp-agentos`)](mp-agentos.md), experimental | AgentOS Mobile WebView and permission checks | AgentOS Web Bridge to QuickJS-NG | Shared Android/iOS `.agt` | Browser layout, packaging and pairing tests. App model registration, callbacks and revocation tested on Android and iOS simulators. Public distribution is pending. |
| AgentOS ARM64/x64 | AgentOS Shell's embedded Chromium-based WebView and host IPC | App process over HTTP/JSON-RPC on a Shell-assigned loopback port | `.agt` using manifest v1 | CI builds the ARM64 OpenTool example and checks the package manifest and contents. CLI fixture tests cover x64 manifests. Both architectures still need window, permission and installation checks in AgentOS Shell. |

Vitul supports desktop apps on macOS and Windows. General-purpose Linux desktop
apps are outside this scope. Docker builds AgentOS backends using `linux/arm64`
for ARM64 and `linux/amd64` for x64.
The Tauri-derived source may have capabilities beyond the targets listed here;
those capabilities are not a Vitul support commitment.

## Choose capabilities by requirement

The platform matrix identifies targets; this table identifies the layers needed
for a feature. [AgentOS configuration](../crates/vitul-cli/src/agentos_config/README.md)
owns field details; [Architecture](../ARCHITECTURE.md) explains ownership.
Verify cross-platform requirements on each target.

| Requirement | Support conditions and dependencies | Evidence of completion |
| --- | --- | --- |
| Business logic and data | OpenTool backend; AgentOS persistence requires both declaration and persistent paths | Correct calls and expected data after restart |
| System interaction | Host API, target implementation, permissions; browser preview has partial fallbacks | Success on the target host plus denial/unavailable handling |
| Language and appearance | Initial host context, change subscriptions, translations, semantic styles | Correct initial state and live updates without losing business state |
| Window and process lifecycle | Execution mode, close policy, backend implementation, host management | Expected close, reopen, exit, and child cleanup |
| External programs or sidecars | Target binary, bundle declaration, permissions, spawn and stop code | Complete installed files and successful start/stop |
| Providers, deployment, networking | AgentOS protocol, declarations, methods, permissions, host services | Valid declarations plus real execution, failure handling, and recovery |
| Distribution | Platform tools, artifact format, signing, host version | Installation and user workflow on the target environment |

Process apps default to containers. Evaluate native profiles when host access is
required and check their restrictions. Remote-web packages have no local process
and cannot satisfy requirements needing a packaged backend. An inherited Tauri
module, a permission named `native.*`, or a working example does not establish
support across targets.

Configuration validation, package inspection, and host acceptance are distinct
evidence. The CI scope below covers only the checks explicitly listed, not all
application behavior.

## API boundary

Use the host API for operating-system actions such as window control, dialogs,
clipboard, notifications, and sidecars. Put application business operations in
an OpenTool backend. Desktop and AgentOS apps call that backend through
HTTP/JSON-RPC. Android and iOS apps use native IPC. HarmonyOS (experimental)
uses an ArkWeb message port and Node-API. All three mobile targets call OpenTool
in the app process without starting an HTTP server.

Vitul has its own supported configuration, Rust APIs, JavaScript APIs, and
desktop tooling. Check each API and plugin against Vitul's examples and tests;
shared source code or familiar package names do not promise Tauri app or plugin
compatibility.

## Build requirements

Use the operating system's native toolchain for desktop builds. Android builds
need Android Studio, the Android SDK/NDK, and the Rust Android target. iOS builds
need macOS, Xcode, and the Rust iOS target. Experimental HarmonyOS builds require
the DevEco tools and the ARM64 OHOS Rust target. Device installation requires signing.
The AgentOS ARM64/x64 packager uses Docker to build the backend. See the root [README](../README.md) for
commands and package formats.

## What CI checks

For experimental HarmonyOS support, the workflow below tests frontend messaging
and runs `harmonyos init` and `harmonyos build --debug --no-bundle` on a fresh app.
It checks the staged web assets and ARM64 Rust archive. HAP packaging, signing and
installation need separate verification.

The `Vitul AgentOS ARM64 package smoke` workflow builds the repository's OpenTool example
with the Vitul CLI, then checks that the output is an ARM64 process app with a
v1 manifest, container port, frontend entry, health check, and OpenTool RPC
configuration. It also generates a fresh project, installs its dependencies,
builds the frontend, and checks that its `vitul` script resolves the installed
Vitul CLI. Other inherited workflows exercise portions of the Tauri-derived
source; their status is not evidence that every Vitul target or plugin is
tested.
