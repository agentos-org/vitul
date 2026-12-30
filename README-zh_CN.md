# Vitul

[English](README.md)

[GitHub 仓库](https://github.com/agentos-org/vitul) · [平台支持范围](docs/SUPPORT-zh_CN.md) · [维护与发布规则](docs/MAINTENANCE-zh_CN.md) · [CLI 5.3 更新](docs/releases/v5.3.0-zh_CN.md) · [从 CLI 4 升级](docs/releases/v5.0.0-zh_CN.md)

Vitul 是一套以 OpenTool 为核心的应用开发工具链。macOS、Windows、Android 和 iOS 应用使用系统 WebView；AgentOS 应用使用基于 Chromium 的嵌入式 WebView。鸿蒙原生应用使用 ArkWeb，目前为**实验性支持**。

## 从用户需求开始

先把需求写成目标平台上可观察的行为，再选择运行方式、API 和配置。
每个功能都要串起“支持条件 → 配置 → 实现代码 → 打包产物 → 启动与退出 → 验收”；
其中不需要的环节也应说明原因。字段存在、权限已声明或构建通过，不能单独证明功能完成。

| 你现在要解决的问题 | 阅读入口 | 应得到的结果 |
| --- | --- | --- |
| 判断需求能否在目标平台实现 | [支持范围](docs/SUPPORT-zh_CN.md) | 平台、运行模式、限制及宿主前提 |
| 决定功能放在前端、业务后端还是宿主 | [架构](ARCHITECTURE-zh_CN.md) | 实现责任和调用路径 |
| 新建应用并实现功能 | 下文创建流程；生成项目的 `VITUL-zh_CN.md` 与 `AGENTS.md` | 项目内的需求分解、文件定位和验证步骤 |
| 配置或打包 AgentOS 应用 | [AgentOS 配置说明](crates/vitul-cli/src/agentos_config/README-zh_CN.md) | 根配置字段、关联依赖和包内结果 |
| 参考已有实现 | [示例索引](examples/README-zh_CN.md) | 与运行模式匹配的代码、构建和启动流程 |
| 排查“配了但没生效” | 配置说明中的检查流程，以及对应能力的实现入口 | 区分配置、产物、授权和运行时问题 |

仓库文档描述当前源码。接入已发布的 CLI 时，先记录项目实际使用的 CLI、API 和宿主版本，
再核对[版本对应关系](docs/MAINTENANCE-zh_CN.md)。现有项目以其依赖和生成配置为起点，
不要把其他版本的示例或包内 manifest 直接覆盖到根配置。

## 运行目标

| 目标平台         | UI 运行时                      | 系统 API      | 应用后端                                                               |
| ---------------- | ------------------------------ | ------------- | ---------------------------------------------------------------------- |
| macOS 和 Windows | 系统 WebView                   | 平台宿主 IPC  | 基于 HTTP/JSON-RPC 的 OpenTool                                         |
| Android 和 iOS   | 系统 WebView                   | Tauri IPC     | 通过 Tauri IPC 传递 OpenTool JSON-RPC；`streamCall` 使用 Tauri Channel |
| [鸿蒙（实验性支持）](docs/harmonyos-zh_CN.md) | ArkWeb | ArkTS 消息端口 | 通过 Node-API 调用进程内 Rust OpenTool，支持流式事件 |
| [微信小程序（实验性支持）](docs/mp-wechat-zh_CN.md) | Taro React 与微信组件 | 微信 JS API | 可选 TypeScript OpenTool，在微信逻辑层运行 |
| [AgentOS 小程序（实验性支持）](docs/mp-agentos-zh_CN.md) | Flutter 系统 WebView | AgentOS Web Bridge | 可选 TypeScript OpenTool，运行在 QuickJS-NG |
| AgentOS          | 基于 Chromium 的嵌入式 WebView | 宿主 IPC 桥接 | 基于 HTTP/JSON-RPC 的 OpenTool                                         |

Vitul 的桌面应用目标为 macOS 和 Windows。普通 Linux 桌面不在支持范围内。

业务操作放在 OpenTool 后端中。窗口控制、对话框、剪贴板、通知等操作通过宿主 API 桥接执行。

## 鸿蒙原生应用（实验性支持）

使用 `@litevar/vitul-cli` 5.3.0 或更高版本。运行 `pnpm vitul harmonyos init` 生成 DevEco 工程，
配置签名后用 `pnpm vitul harmonyos dev` 构建并部署至 ARM64 设备。
`pnpm vitul harmonyos build` 生成 HAP，加 `--app` 生成 App Pack。
详见[鸿蒙开发指南](docs/harmonyos-zh_CN.md)中的安装、迁移和验证范围。

## 一个 SDK 开发两种小程序

两个小程序目标及共用的 [`@litevar/vitul-mp`](packages/mp/README.md#中文) SDK 均为**实验性**。
从包根导入 `callOpenTool`、`defineTool` 和 `storage` 等公共 API。将 `mpAgentos.opentool.entry` 与
`mpWechat.opentool.entry` 指向同一文件，按平台分别配置页面、权限和网络域名。
以[随手记](examples/mp/)为例，切换 `--target` 即可切换适配器。

## 微信小程序（实验性支持）

用 `vitul create field-notes --template mp-wechat` 创建微信项目，或在已有 v2 项目中
新增 `mpWechat` 配置和 `@litevar/vitul-mp` 依赖。
`pnpm vitul dev --target mp-wechat` 启动浏览器模拟和监听重编译，
`pnpm vitul build --target mp-wechat` 生成 `dist-mp-wechat/` 工程。
以上步骤无需微信账号。详见[微信开发指南](docs/mp-wechat-zh_CN.md)。

构建本地 CLI 后，在仓库根目录用[随手记](examples/mp/README.md) 同时试用两个目标。

```sh
pnpm --filter vitul-notes run dev:all
pnpm --filter vitul-notes run build:all
```

## AgentOS 小程序（实验性支持）

用 `vitul create field-notes --template mp-agentos` 显式创建小程序。
默认模板继续使用 Rust 后端。已有 v2 项目可按需添加 `mpAgentos` 配置和
`@litevar/vitul-mp` 依赖。

```sh
pnpm vitul dev --target mp-agentos
pnpm vitul build --target mp-agentos
```

可在浏览器预览，或用已登录的 AgentOS Mobile 开发版扫描终端二维码。Android 和 iOS 共用
`dist-mp-agentos/` 下的同一个 `.agt`。参阅[源码使用、权限与协议](docs/mp-agentos-zh_CN.md)
及[随手记示例](examples/mp/README.md)。

## 熟悉 Tauri？

Vitul 是一套独立维护、源自 [Tauri 2 上游源码仓库](https://github.com/tauri-apps/tauri) 的 OpenTool 优先工具链，并保留继承代码中的版权和许可证声明。Vitul 沿用熟悉的 Tauri 命令和项目习惯，同时定义自己的项目格式、API、插件支持范围和 AgentOS 流程。它不是 Tauri 官方项目，也不会自动导入已有 Tauri App：

| 方面         | Tauri                                                   | Vitul                                                                                                    |
| ------------ | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 基础定位     | 桌面应用框架                                            | 源自 Tauri 2 代码的 OpenTool 优先工具链                                                                  |
| 桌面 UI      | 系统 WebView                                            | macOS 和 Windows 同样使用系统 WebView                                                                    |
| 命令行       | `tauri`、`cargo tauri`                                  | `vitul`、`cargo vitul`                                                                                   |
| 项目配置路径 | `src-tauri/tauri.conf.json`                             | 项目根目录的 `vitul.conf.json`                                                                           |
| 前端调用     | 通常通过 IPC 命令处理宿主和应用操作                     | 宿主 IPC 处理系统操作；OpenTool JSON-RPC 处理业务操作                                                    |
| 构建目标     | Linux、macOS、Windows 桌面应用；Android 和 iOS 移动应用 | macOS/Windows 桌面应用、Android/iOS 移动应用、鸿蒙移动应用（实验性支持），以及 AgentOS ARM64/x64 的 `.agt` 应用 |
| API 与插件   | Tauri API 及其插件生态                                  | 以 Vitul 自身支持范围为准；共享源码不代表兼容 Tauri 功能或插件                                           |

你已有的 Rust、WebView、窗口、权限、打包和 CLI 使用习惯都可以沿用。使用 `vitul create` 或 `pnpm create vitul-app` 创建新应用。Vitul 使用自己的项目格式，不会导入或自动转换已有的 Tauri 项目。Android 和 iOS 使用系统 WebView 与 Tauri IPC；Vitul 通过 IPC 传递 OpenTool 请求格式，并使用 Tauri Channel 传递流事件。移动后端链接进 App，在原生进程内运行。移动构建需要对应的平台工具链，iOS 构建需要 macOS 和 Xcode。详见 [Tauri 移动端前置要求](https://v2.tauri.app/start/prerequisites/)。

## 创建并运行应用

Vitul 创建的新应用默认使用 React、TypeScript、Tailwind CSS 4、Vite 和 pnpm，
通过官方 Vite 插件集成 Tailwind。生成的 iOS 应用以 iOS 26.0 为最低系统版本。
`@litevar/vitul` 提供全局命令 `vitul`。执行以下命令，用 npm 已发布的最新版 `create-vitul-app` 创建应用。

```sh
pnpm create vitul-app@latest my-app
cd my-app
pnpm install
pnpm vitul dev
```

生成的项目要求 Node.js 22.13 或更新版本，并固定使用 pnpm 12.4.2。

### 开发端口

| 服务 | 默认值 | 修改方式 |
| --- | --- | --- |
| 应用前端 | `http://localhost:1520` | 同步修改 `vite.config.ts` 的 `server.port` 和 `vitul.conf.json` 的 `build.devUrl`。 |
| Vite 设备热更新 | 设置 `VITUL_DEV_HOST` 时使用 `1521` | 修改 `vite.config.ts` 的 `server.hmr.port`。本机开发通常复用前端端口。 |
| 微信小程序预览 | `http://127.0.0.1:1523/` | 被占用时自动顺延。用 `--port 1523` 固定端口。 |
| AgentOS 小程序预览 | `http://127.0.0.1:1522/` | 被占用时自动尝试下一个端口。用 `--port 1522` 可以固定端口。 |

预设 Vite 模板使用固定前端端口。对于未配置 `build.devUrl` 的静态应用，
内置服务器从 `1520` 开始寻找可用端口。扫码配对使用独立的局域网临时端口。
升级 CLI 会保留已有项目自行配置的端口。

### 使用全局 CLI 创建项目

也可以全局安装 CLI，再使用熟悉的 `vitul create` 流程：

```sh
npm install --global @litevar/vitul-cli
mkdir time-memo && cd time-memo
vitul create . --identifier com.example.timeMemo --yes
pnpm install
pnpm build
pnpm vitul dev
```

也可以使用 `--product-name "Time Memo"` 设置应用显示名，使用
`--window-title "Time Memo"` 单独覆盖桌面窗口标题。默认包名取自项目目录名；
默认显示名和窗口标题使用目录名的标题格式。`--identifier` 会按原值写入配置。

如需使用尚未发布到 npm 的仓库源码改动，可从源码构建 CLI：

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

脚手架默认会加入已发布的 CLI 依赖。按上面的命令移除该依赖后，项目脚本会使用从此仓库安装的 `vitul` 可执行文件。

根据应用运行的平台，选择对应命令和构建环境：

| 目标平台               | 命令                                                                                                                   | 运行时与构建产物                                                                                                       | 构建条件                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| AgentOS ARM64/x64      | `pnpm vitul build --target agentos`                                                                                    | 使用 AgentOS 内嵌的 Chromium WebView，生成带 v1 manifest 的 `.agt` 包。Shell 启动时为后端分配动态 loopback 端口。 | Docker 按声明的 AgentOS 架构构建 Rust 后端。                                                                                          |
| Android                | 开发：`pnpm vitul android dev`<br>APK：`pnpm vitul android build --apk`<br>Play 商店：`pnpm vitul android build --aab` | 使用系统 Android WebView；生成 `.apk` 或 `.aab`。OpenTool 后端运行在 App 进程内，通过 Tauri IPC 通信。                 | 需要 Android Studio、Android SDK/NDK 和 Android Rust target。                                                                               |
| iOS                    | 开发：`pnpm vitul ios dev`<br>构建：`pnpm vitul ios build`                                                             | 使用系统 WKWebView；生成 `.ipa`。OpenTool 后端运行在 App 进程内，通过 Tauri IPC 通信。                                 | 需要 macOS、Xcode 和 iOS Rust target。                                                                                                      |
| [鸿蒙（实验性支持）](docs/harmonyos-zh_CN.md) | `pnpm vitul harmonyos init`、`dev`、`build` | ArkWeb 和进程内 OpenTool，生成 `.hap` 或 `.app`。 | HarmonyOS 5+ ARM64、DevEco 工具链、Rust OHOS 目标，设备安装需签名。 |
| Windows                | 开发：`pnpm vitul dev`<br>构建：`pnpm vitul build`                                                                     | 使用系统 WebView2；默认生成 `.msi` 安装包和 NSIS `.exe` 安装程序。                                                     | 在 Windows 上构建；需要 Rust MSVC 工具链、Node.js/pnpm、Visual Studio C++ Build Tools（“使用 C++ 的桌面开发”工作负载）和 WebView2 Runtime。 |
| macOS                  | 开发：`pnpm vitul dev`<br>构建：`pnpm vitul build`                                                                     | 使用系统 WebView；默认生成 `.app` 应用包和 `.dmg` 磁盘映像。                                                           | 在 macOS 上构建；需要 Rust、Node.js/pnpm 和 Xcode Command Line Tools（`xcode-select --install`）。                                          |

Vitul 在根目录的 `vitul.conf.json` 中统一配置桌面、移动和 AgentOS 设置。
使用 `bundle.targets` 选择桌面产物格式，使用 `agentos.targets` 声明 AgentOS 架构。
运行桌面或移动工具时，Vitul 会在 `src-vitul/` 下生成并忽略运行时配置；开发者只需编辑
根配置。对于未通过 `vitul create` 创建的已有项目，`vitul agentos init` 也会生成根目录
`vitul.conf.json`。

AgentOS process 应用在 `agentos.build` 和 `agentos.run` 中声明构建步骤、产物和启动方式；
执行 `vitul agentos validate` 检查配置，再运行 `vitul build --target agentos`。
进程应用支持 AgentOS ARM64/x64。remote-web 应用通过 `agentos.type: "remote-web"` 和 HTTPS
`agentos.web.url` 配置，生成与架构无关的 URL 包。AgentOS `.agt` 使用 manifest v1；AgentOS
会将动态分配的 loopback 宿主端口映射到 `agentos.run.port` 指定的容器内端口（默认 `9627`）。

process 应用默认在容器中运行。Vitul 的 native 模式要求使用 AgentOS native process profile v1，
在 `agentos.execution` 中同时设置 `mode: "native"` 和 `native` 对象；旧的仅含 `mode: "native"`
配置会被拒绝。Native 仅适用于 process 应用，要求持久数据，不支持开机或登录自启。
它支持按权限声明的 Host Provider、External Wayland 和部分 system-deployment 操作；
容器设备映射、bind mount 和 LXC 操作仍仅适用于容器。详见
[AgentOS 配置说明](crates/vitul-cli/src/agentos_config/README-zh_CN.md)。

OpenTool 的 `rpc.version: 2` 是独立的 API 绑定版本。相关命令不会构建 Ubuntu 24 系统镜像或
AgentOS Desktop 宿主应用；这两者由 AgentOS 自己的项目构建。

## AgentOS SDK

`vitul create` 默认模板预置 `agentos-sdk-ts`。前端通过 OpenTool 调用 Rust 业务后端，
需要访问 Gateway 时再接入该 SDK。`mp-agentos` 和 `mp-wechat` 模板的页面和工具使用
`@litevar/vitul-mp`。

| 代码运行位置 | SDK | 用途 |
| --- | --- | --- |
| Vitul Web 前端 | [`agentos-sdk-ts`](https://github.com/agentos-org/agentos-sdk-ts) | 调用本地或远程 AgentOS Gateway。 |
| AgentOS Mobile 小程序或微信小程序 | [`@litevar/vitul-mp`](packages/mp/README.md#中文) | 连接 TypeScript 页面、OpenTool 和宿主 API。两个目标均为实验性功能。 |
| AgentOS Mobile 的 WebView 和 QuickJS | [`agentos-mobile-sdk-ts`](https://www.npmjs.com/package/agentos-mobile-sdk-ts) | 让页面通过[桥接接口](docs/mp-agentos-zh_CN.md#bridge-10-与对话授权)调用 OpenTool，让工具访问已获授权的移动端能力。 |
| AgentOS Mobile 宿主 | [`agentos_mobile_sdk`](https://pub.dev/packages/agentos_mobile_sdk) | 在原生 Dart 或 Flutter 应用内运行对话和工具。 |
| AgentOS Desktop 或其他 Dart 客户端 | [`agentos_sdk`](https://github.com/agentos-org/agentos-sdk-dart) | 通过 Dart 调用 AgentOS Gateway。 |

`@litevar/vitul-mp` 直接依赖 `agentos-mobile-sdk-ts`，只在 `mp-agentos` 目标中使用它。
跨端小程序继续从 `@litevar/vitul-mp` 导入公共 API 即可。移动端 SDK 沿用
`agentos-sdk-ts` 的 `sdk.模块.方法()` 调用方式，具体能力由 Mobile 宿主提供。

接入 AgentOS SaaS 时，可在 Node.js 20+ 后端或部署脚本中使用
[`agentos-plus-sdk-ts`](https://www.npmjs.com/package/agentos-plus-sdk-ts)
登录、查询用量或发布静态站点。Vitul 模板未预装此包，按需在对应的 Node.js 项目中单独安装。

## 仓库结构

- `crates/vitul-cli/` 包含 Vitul 项目生成器、开发运行器和 AgentOS 打包器。
- `crates/tauri-*` 包含从 Tauri 派生的桌面运行时代码；Cargo package 和 Rust crate 名称为当前引擎保留。
- `packages/` 包含 JavaScript API 包（`@tauri-apps/api`）和 Vitul CLI 包（`@litevar/vitul-cli`）。
- `crates/create-vitul-app/` 是 `vitul create` 使用的内部脚手架 crate，源自上游 `create-tauri-app`，由 Vitul 仓库统一维护。

Vitul 在内部复用部分 Tauri 源码和工具。新项目使用 Vitul 文件名和命令；对用户公开的 CLI 入口为 `vitul`、`cargo vitul` 和 `create-vitul-app`。当前 JavaScript API 包为继承的运行时模块保留了 `@tauri-apps/api` 包名，但这不表示现有 Tauri App 或插件可以不经修改直接运行。Vitul 自有功能放在 `crates/vitul-*`；继承代码保留原有版权和许可证声明。

## 项目状态

Vitul 当前处于 1.0 之前的预览阶段。平台能力和验证范围见[支持矩阵](docs/SUPPORT-zh_CN.md)，版本与发布承诺见[维护规则](docs/MAINTENANCE-zh_CN.md)。外部问题反馈和代码贡献请通过 [GitHub 仓库](https://github.com/agentos-org/vitul)提交。
