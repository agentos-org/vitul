//! Shared CLI routing, validation and scaffolding for mini program targets.
use crate::{mp_agentos, mp_wechat};
use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
  collections::HashSet,
  ffi::OsString,
  fs, io,
  path::{Component, Path, PathBuf},
  process::{Command, Stdio},
};

const SDK: &str = "@litevar/vitul-mp";

// Only named targets can select a tooling entry. Everything after "--"
// belongs to the app, not to the CLI.
pub fn target(args: &[OsString]) -> Result<Option<&'static str>> {
  let mut found = None;
  let mut args = args.iter().take_while(|v| *v != "--");
  while let Some(arg) = args.next() {
    let value = match arg.to_str() {
      Some("--target" | "-t") => args.next().and_then(|v| v.to_str()),
      Some(arg) => arg.strip_prefix("--target="),
      None => None,
    };
    match value {
      Some(mp_agentos::TARGET) => found = Some(mp_agentos::TARGET),
      Some(mp_wechat::TARGET) => found = Some(mp_wechat::TARGET),
      Some("agentos-arm64" | "agentos-x64") => {}
      Some(name) if name.starts_with("mp-") || name.starts_with("agentos-") => {
        bail!("unsupported Vitul target: {name}. See vitul --help")
      }
      _ => {}
    }
  }
  Ok(found)
}

pub fn run(root: &Path, mode: &str, args: &[OsString], target: &str) -> Result<()> {
  let agentos = target == mp_agentos::TARGET;
  if args.iter().any(|a| a == "-h" || a == "--help") {
    let extra = match (mode, agentos) {
      ("dev", true) => {
        " [--port PORT] [--host LAN_IP] [--no-qr]\nBrowser preview starts at 1522 and tries the next free port. --port selects a fixed port."
      }
      ("dev", false) => {
        " [--port PORT]\nBrowser preview starts at 1523. The local WeChat project is rebuilt on changes."
      }
      _ => "",
    };
    println!("vitul {mode} --target {target}{extra}");
    return Ok(());
  }
  let mut rest = args.iter();
  let mut seen = false;
  while let Some(arg) = rest.next() {
    let s = arg.to_string_lossy();
    match s.as_ref() {
      flag if matches!(flag, "-t" | "--target") || flag.starts_with("--target=") => {
        let value = match flag.strip_prefix("--target=") {
          Some(value) => value,
          None => rest
            .next()
            .and_then(|a| a.to_str())
            .context("missing --target value")?,
        };
        ensure!(
          !seen && value == target,
          "only one --target may be specified"
        );
        seen = true;
      }
      "--port" | "--host" if mode == "dev" && (agentos || s == "--port") => {
        let val = rest.next().context("missing dev option value")?;
        ensure!(!val.to_string_lossy().starts_with('-'), "missing {s} value");
      }
      "--no-qr" if mode == "dev" && agentos => {}
      _ if mode == "dev" && (s.starts_with("--port=") || (agentos && s.starts_with("--host="))) => {
      }
      _ => bail!("unsupported {target} option: {s}"),
    }
  }
  ensure!(seen, "expected --target {target}");
  if let Some(port) = crate::option_value(args, "--port", "--port") {
    ensure!(port.parse::<u16>().is_ok_and(|p| p > 0), "invalid --port");
  }
  if agentos {
    mp_agentos::run(root, mode, args)
  } else {
    mp_wechat::run(root, mode, args)
  }
}

pub fn tooling(root: &Path, target: &str, mode: &str, context: &Value) -> Result<()> {
  let adapter = match target {
    mp_agentos::TARGET => "agentos",
    mp_wechat::TARGET => "wechat",
    _ => bail!("unsupported Vitul target: {target}"),
  };
  // A Node/N-API parent may mark fd 0 close-on-exec. Give the preview its
  // own terminal descriptor so QR refresh also works via "pnpm vitul dev".
  #[cfg(unix)]
  let input = {
    use std::{io::IsTerminal, os::fd::AsFd};
    if mode == "dev" && io::stdin().is_terminal() {
      Stdio::from(io::stdin().as_fd().try_clone_to_owned()?)
    } else {
      Stdio::null()
    }
  };
  #[cfg(not(unix))]
  let input = Stdio::inherit();
  let mut child = Command::new("node")
    .args(["--input-type=module", "-e"])
    .arg(format!(
      "import {{ run }} from '{SDK}/{adapter}/tooling'; await run(JSON.parse(process.argv[1]))"
    ))
    .arg(context.to_string())
    .current_dir(root)
    .stdin(input)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()
    .with_context(|| format!("{target} requires Node.js 22.12+ and {SDK} in the project"))?;
  // Node wrappers may set close-on-exec on the terminal descriptors.
  // Forward both streams while Vite is alive, including the pairing QR.
  let mut out = child.stdout.take().unwrap();
  let mut err = child.stderr.take().unwrap();
  let copy = std::thread::spawn(move || io::copy(&mut err, &mut io::stderr()));
  io::copy(&mut out, &mut io::stdout())?;
  let status = child.wait()?;
  copy
    .join()
    .map_err(|_| anyhow::anyhow!("{target} log forwarding failed"))??;
  ensure!(
    status.success(),
    "{target} {mode} failed. Verify the project has {SDK} installed."
  );
  Ok(())
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Network {
  allowed_domains: Vec<String>,
}

pub(crate) fn safe_path(root: &Path, raw: &str, file: bool) -> Result<PathBuf> {
  ensure!(
    !raw.is_empty()
      && !raw.chars().any(char::is_control)
      && !raw.contains(['\\', ':', '"', '<', '>', '&', '#', '?', '%'])
      && !raw
        .split('/')
        .any(|p| p.is_empty() || p == "." || p == ".." || p == "node_modules"),
    "invalid project-relative path: {raw}"
  );
  let mut path = root.to_owned();
  for part in Path::new(raw).components() {
    let Component::Normal(part) = part else {
      bail!("invalid project-relative path: {raw}")
    };
    path.push(part);
    let metadata =
      fs::symlink_metadata(&path).with_context(|| format!("missing {}", path.display()))?;
    ensure!(
      !metadata.file_type().is_symlink(),
      "symlinks are forbidden: {}",
      path.display()
    );
  }
  ensure!(
    if file { path.is_file() } else { path.is_dir() },
    "wrong file type: {raw}"
  );
  Ok(path)
}

pub(crate) fn valid_labels(value: &str) -> bool {
  value.len() <= 253
    && value.contains('.')
    && value.split('.').all(|label| {
      !label.is_empty()
        && label.len() <= 63
        && !label.starts_with('-')
        && !label.ends_with('-')
        && label
          .bytes()
          .all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == b'-')
    })
}

pub fn check_permissions(
  permissions: &[String],
  network: Option<&Network>,
  target: &str,
) -> Result<()> {
  let mut seen = HashSet::new();
  for p in permissions {
    ensure!(
      (matches!(
        p.as_str(),
        "storage" | "fs.app" | "file.user-selected" | "network"
      ) || (p == "modelkit" && target == mp_agentos::TARGET)) && seen.insert(p),
      "unknown or duplicate mini program permission: {p}"
    );
  }
  ensure!(
    permissions.iter().any(|p| p == "network") == network.is_some(),
    "network permission and network.allowedDomains must be declared together"
  );
  if let Some(net) = network {
    ensure!(
      !net.allowed_domains.is_empty(),
      "network.allowedDomains must not be empty"
    );
    let mut domains = HashSet::new();
    for d in &net.allowed_domains {
      ensure!(
        valid_labels(d)
          && d
            .rsplit('.')
            .next()
            .is_some_and(|t| t.bytes().all(|b| b.is_ascii_lowercase()))
          && domains.insert(d),
        "invalid or duplicate allowed domain: {d}"
      );
    }
  }
  Ok(())
}

pub fn create(root: &Path, name: &str, product: &str, id: &str, target: &str) -> Result<()> {
  ensure!(
    !root.exists() || fs::read_dir(root)?.next().is_none(),
    "{target} project directory must be empty"
  );
  fs::create_dir_all(root.join("src"))?;
  macro_rules! example {
    ($p:literal) => {
      include_bytes!(concat!("../../../examples/mp/", $p))
    };
  }
  macro_rules! copy {
    ($p:literal) => {
      fs::write(root.join($p), example!($p))?
    };
  }
  copy!("src/notes.ts");
  copy!("src/opentool.ts");
  copy!("src/useNotes.ts");
  copy!("src/env.d.ts");
  copy!("tsconfig.json");
  // pnpm 12 requires a choice for lifecycle scripts. esbuild ships the
  // platform binary as an optional dependency and works without postinstall.
  fs::write(
    root.join("pnpm-workspace.yaml"),
    "allowBuilds:\n  esbuild: false\n",
  )?;
  let mut package: Value = serde_json::from_slice(example!("package.json"))?;
  package["name"] = json!(name);
  // Only the dual-target example starts two CLI processes together.
  package["devDependencies"]
    .as_object_mut()
    .unwrap()
    .remove("concurrently");
  package["devDependencies"]["@litevar/vitul-cli"] = json!(crate::init::JS_CLI_REQUIREMENT);
  let mut config: Value = serde_json::from_slice(example!("vitul.conf.json"))?;
  config["identifier"] = json!(id);
  config["productName"] = json!(product);
  let other_key = if target == mp_agentos::TARGET {
    copy!("src/main.tsx");
    copy!("src/style.css");
    copy!("src/opentool.json");
    copy!("icon.png");
    config[mp_agentos::CONFIG_KEY]
      .as_object_mut()
      .unwrap()
      .remove("nameZh");
    mp_wechat::CONFIG_KEY
  } else {
    fs::create_dir_all(root.join("src/wechat"))?;
    copy!("src/wechat/index.tsx");
    copy!("src/wechat/assets.d.ts");
    copy!("src/wechat/style.css");
    copy!("src/wechat/files.tsx");
    copy!("src/wechat/copies.ts");
    copy!("src/wechat/editor.tsx");
    copy!("src/wechat/editor.css");
    package["dependencies"]["react"] = json!("18.3.1");
    package["dependencies"]
      .as_object_mut()
      .unwrap()
      .remove("react-dom");
    package["devDependencies"]["@types/react"] = json!("^18");
    package["devDependencies"]
      .as_object_mut()
      .unwrap()
      .remove("@types/react-dom");
    mp_agentos::CONFIG_KEY
  };
  config.as_object_mut().unwrap().remove(other_key);
  package["dependencies"][SDK] = json!("^0.3.0");
  package["scripts"]
    .as_object_mut()
    .unwrap()
    .retain(|k, _| !k.contains(':'));
  for mode in ["dev", "build"] {
    package["scripts"][mode] = json!(format!("vitul {mode} --target {target}"));
  }
  for (path, value) in [("package.json", package), ("vitul.conf.json", config)] {
    fs::write(root.join(path), serde_json::to_vec_pretty(&value)?)?;
  }
  fs::write(
    root.join(".gitignore"),
    format!("node_modules/\ndist-{target}/\n"),
  )?;
  let walkthrough = if target == mp_wechat::TARGET {
    "\nTap a note or import text on the Files (文件) tab to open the editor subpackage. Save a copy, then return to Files. Browser preview keeps files in memory and simulates sharing with a download. Import `dist-mp-wechat/` in WeChat DevTools for device testing.\n\n点击笔记或在「文件」页导入文本，进入编辑器分包。保存副本后返回「文件」查看。浏览器使用内存存储，模拟转发时仅下载副本。请在微信开发者工具导入 `dist-mp-wechat/` 验证真机行为。\n"
  } else {
    ""
  };
  fs::write(
    root.join("README.md"),
    format!(
      "# {product}\n\nVitul mini program for `{target}` using `{SDK}`.\n\nUse Node.js 22.12+ and pnpm. Run `pnpm install`, `pnpm check`, then `pnpm dev` for preview or `pnpm build` for `dist-{target}/`.\n\n[Development guide](https://github.com/agentos-org/vitul/blob/main/docs/{target}.md) · [中文文档](https://github.com/agentos-org/vitul/blob/main/docs/{target}-zh_CN.md)\n{walkthrough}"
    ),
  )?;
  println!(
    "Created {}. Run pnpm install and pnpm dev in that directory.",
    root.display()
  );
  Ok(())
}
