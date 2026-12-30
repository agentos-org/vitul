# Vitul CLI

[English](README.md) · [升级到 CLI 5](../../docs/releases/v5.0.0-zh_CN.md)

Vitul CLI 面向用户提供 `vitul` 命令。它负责运行 Vitul 应用生命周期命令，并在需要时使用从 Tauri 派生的桌面工具。

[CLI 5.2](../../docs/releases/v5.2.0-zh_CN.md) 配合 `@litevar/vitul-mp@^0.3.0` 支持 AgentOS 应用模型和微信多页工程。

## 开发端口

新项目的前端默认端口为 `1520`，设置 `VITUL_DEV_HOST` 时设备热更新使用 `1521`。
AgentOS 和微信小程序预览分别从 `1522` 和 `1523` 开始寻找空闲端口。若要固定预览端口，使用
`vitul dev --target mp-agentos --port 1522`。

## 鸿蒙原生应用（实验性支持）

[CLI 5.3](../../docs/releases/v5.3.0-zh_CN.md) 新增鸿蒙命令。
在普通应用项目中运行 `vitul harmonyos init` 生成 DevEco 工程。使用
`vitul harmonyos dev` 部署到已授权的设备，使用 `vitul harmonyos build` 构建 HAP。
参阅[源码使用和验证范围](../../docs/harmonyos-zh_CN.md)。

## 微信小程序（实验性支持）

使用 `vitul create notes --template mp-wechat` 创建项目，随后运行 `dev` 或 `build` 时
指定 `--target mp-wechat`。配合 `@litevar/vitul-mp` 可以在无账号环境预览并生成
微信工程。参阅[微信开发指南](../../docs/mp-wechat-zh_CN.md)。

## AgentOS 小程序（实验性支持）

使用 `vitul create notes --template mp-agentos` 创建小程序，随后对 `dev`
和 `build` 显式指定 `--target mp-agentos`。需要 Node.js 22.12+ 和
`@litevar/vitul-mp`。参阅[源码配置与扫码联调](../../docs/mp-agentos-zh_CN.md)。
独立 Android、iOS 应用继续使用原有命令。

## npm 包

此包提供 `vitul` 和 `create-vitul-app` 命令包使用的原生 JavaScript 绑定。新项目也会将 `@litevar/vitul-cli` 安装为开发依赖，用于提供 `vitul` 项目脚本命令。

原生绑定及其目标平台包 `@litevar/vitul-cli-*` 通过 GitHub Actions 发布。`vitul` 和 `create-vitul-app` 命令包装包使用单独的手动工作流，可独立发布。本地开发时，可从源码目录运行 `cargo install --path crates/vitul-cli --locked` 安装 Rust CLI。

项目命令使用 `vitul`，例如 `pnpm vitul dev` 和 `pnpm vitul build`。新 Vitul 项目不会提供 `tauri` 命令别名。

此 JavaScript 包通过 npm 分发 Vitul CLI。运行时边界说明请参阅[架构文档](../../ARCHITECTURE-zh_CN.md)。

## 许可证

继承代码保留其原有版权和许可证声明。
