# 鸿蒙原生应用（实验性支持）

[English](harmonyos.md)

适用于 HarmonyOS 5.0.0（API 12）及以上的 ARM64 手机和平板。使用普通 Vitul
应用模板，沿用 Web 前端和进程内 Rust OpenTool 后端。首版提供单个 entry 模块、
本地资源和一次性构建部署。鸿蒙签名、真机行为和上架流程仍需在目标环境验收。

## 使用 npm 版 CLI

`@litevar/vitul-cli` 从 5.3.0 开始提供鸿蒙命令。新项目可直接指定版本创建。

```sh
npx --yes @litevar/vitul-cli@5.3.0 create field-notes --yes
cd field-notes
pnpm install
pnpm vitul harmonyos init
```

已有项目先运行 `pnpm add -D @litevar/vitul-cli@^5.3.0`，用
`pnpm exec vitul harmonyos --help` 检查项目实际调用的 CLI。
5.2.0 及更早模板还需按[配置和迁移](#配置和迁移)补齐前端适配。

## 从源码试用

先在仓库根目录构建 CLI。下例在临时目录创建应用，
让项目脚本直接使用刚编好的 CLI。已有项目可以跳到下一节。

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

也可以在本仓库使用 [Vitul Demo](../examples/starter/vitul-demo/README-zh_CN.md)。
先按示例说明构建前端依赖，在示例目录用 `../../../target/debug/vitul harmonyos init`
调用源码 CLI。

## 构建和运行

1. 运行 `pnpm vitul harmonyos init` 生成 `src-vitul/gen/harmonyos/`。生成工程无需安装鸿蒙 SDK。
   用 DevEco Studio 打开这个目录，在 Project Structure 中配置签名。根
   `build-profile.json5` 只在缺失时生成，请在本地保管签名资料。其余宿主文件由 CLI 更新。
2. 安装 [Rust OHOS 目标](https://doc.rust-lang.org/rustc/platform-support/openharmony.html)。
   确认当前 `cargo` 和 `rustc` 使用安装了该目标的工具链。
   按[华为命令行工具指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides-V14/ide-commandline-get-V14/)
   配置 SDK，并让 `ohpm`、`hvigorw`、`hdc` 在 PATH 中可用。
3. 按需要选择以下命令。构建和部署会自动刷新工程、执行 `build.beforeBuildCommand`
   并打包 `build.frontendDist` 下的本地页面。开发时修改代码后重新运行命令。

```sh
rustup target add aarch64-unknown-linux-ohos
pnpm vitul harmonyos build --debug --no-bundle
pnpm vitul harmonyos dev
pnpm vitul harmonyos build
pnpm vitul harmonyos build --app
```

| 命令 | 结果 |
| --- | --- |
| `build --debug --no-bundle` | 准备 ArkWeb 资源和 Rust 静态库，可继续在 DevEco Studio 构建。无需运行 ohpm 或 Hvigor。 |
| `dev` | 构建调试 HAP，安装签名包并启动 EntryAbility。多台设备时用 `hdc list targets` 查看 ID，再加 `--device ID`。当前无热更新。 |
| `build` | 默认构建 release HAP，可加 `--debug`。在工程内的 `entry/build/default/outputs/default/` 查看。 |
| `build --app` | 通过 Hvigor 生成供发布的 App Pack，输出到 `build/outputs/default/`。发布前检查签名。 |

区分[安装包和上架包](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/hap-package/)。
设备安装使用已签名的 `.hap`。如果仅生成 `-unsigned.hap`，检查 DevEco 的签名配置、
设备授权和 bundleName 是否一致。

生成的模块按[华为的设备类型配置](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/module-configuration-file/)
声明 `phone` 和 `tablet`。OpenHarmony 5.0.0 公共 SDK 的校验器使用 `default` 表示手机，
会拒绝 `phone`。请用 DevEco Studio 和 HarmonyOS SDK 验证完整工程。

## 配置和迁移

默认模板无需新增字段。根 `vitul.conf.json` 保持 `schemaVersion: 2`，可选配置如下。

```json
{
  "harmonyos": {
    "bundleName": "com.example.field_notes",
    "versionCode": 1001,
    "readPasteboard": false
  }
}
```

- 默认从 `identifier` 取包名，将连字符换成下划线。至少三段，第一段以字母开头，
  每段仅含字母、数字和下划线，首尾不能是下划线。发布前检查是否重名。
- 版本名取自 `version`。默认版本号为 `major × 1000000 + minor × 1000 + patch + 1`。
  预发布后缀不影响版本号，需要时指定递增的正整数 `versionCode`。
- 启动图标优先取 `app-icon.png`，其次使用 `bundle.icon` 的首个 PNG。
  `build.beforeBuildCommand` 接受命令字符串。使用相对资源路径和包含 `index.html` 的项目内目录，
  资源树不能包含符号链接。调试和发布均加载包内资源。
- 原有 v2 项目需保留 `backend.manifest` 指向的 `vitul-backend` 库及模板的
  `create_server`、`VitulOpenToolServer` 接口。检查自定义 Rust 依赖的 OHOS 支持。
  对照 [harmonyos.ts](../crates/vitul-cli/templates/harmonyos.ts)、
  [opentool.ts](../crates/vitul-cli/templates/opentool.ts) 和
  [host.ts](../crates/vitul-cli/templates/host.ts) 合并前端适配。让入口静态导入
  `host` 或 `opentool`，以便在页面加载完成时接收消息端口。`init` 会保留业务源码。

## 能力和验收

ArkWeb 通过资源拦截从包内加载 `https://vitul.invalid/index.html`，仅向该来源交付
[消息端口](https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/web-app-page-data-channel/)。
应用声明网络权限，业务后端通过 Node-API 在进程内运行，不监听 HTTP 端口。
页面沿用 `getOpenToolVersion`、`loadOpenTool`、`callOpenTool` 和 `streamCallOpenTool`。

宿主提供退到后台、关闭、单文件选择（返回临时 URI）、写入剪贴板、通知和外部 HTTP(S) 链接。
读取剪贴板默认关闭，启用 `readPasteboard` 后还需按[华为剪贴板权限指南](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/get-pastedata-permission-guidelines/)
申请受限权限及用户授权。最大化、还原、全屏、目录选择、另存为和 sidecar 暂不支持。
应用需要捕获拒绝或不可用错误。

请在目标设备断网启动，确认页面可用且宿主显示 `harmonyos`。输入中文名称调用
`greet`，检查返回内容。用 `streamCallOpenTool` 调用同一方法，检查
`start → data → done` 和未知方法的错误处理。最后测试授权拒绝、前后台切换、退出和重新启动。
