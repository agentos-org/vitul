//! The mp-agentos target never runs the desktop project's build scripts or backend.
mod config;

use crate::agentos::{archive::archive_command, archive_name};
use anyhow::{Context, Result, bail, ensure};
use config::{Project, safe_path};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
  ffi::OsString,
  fs, io,
  path::Path,
  process::{Command, Stdio},
};

pub(super) const TARGET: &str = "mp-agentos";
pub(super) const CONFIG_KEY: &str = "mpAgentos";
const SDK: &str = "@litevar/vitul-mp-agentos";
const OUTPUT_DIR: &str = "dist-mp-agentos";

pub fn run(root: &Path, mode: &str, args: &[OsString]) -> Result<()> {
  if args.iter().any(|a| a == "-h" || a == "--help") {
    println!(
      "vitul {mode} --target {TARGET}{}",
      if mode == "dev" {
        " [--port PORT] [--host LAN_IP] [--no-qr]\nBrowser preview starts at 1522 and tries the next free port. --port selects a fixed port."
      } else {
        ""
      }
    );
    return Ok(());
  }
  let mut rest = args.iter();
  let mut target = false;
  while let Some(arg) = rest.next() {
    let s = arg.to_string_lossy();
    match s.as_ref() {
      flag if matches!(flag, "-t" | "--target") || flag.starts_with("--target=") => {
        let value = match flag.strip_prefix("--target=") {
          Some(value) => value,
          None => rest
            .next()
            .and_then(|arg| arg.to_str())
            .context("missing --target value")?,
        };
        ensure!(
          !target && value == TARGET,
          "only one --target may be specified"
        );
        target = true;
      }
      "--port" | "--host" if mode == "dev" => {
        rest.next().context("missing dev option value")?;
      }
      "--no-qr" if mode == "dev" => {}
      _ if mode == "dev" && (s.starts_with("--host=") || s.starts_with("--port=")) => {}
      _ => bail!("unsupported mp-agentos option: {s}"),
    }
  }
  ensure!(target, "expected --target {TARGET}");
  let project = Project::read(root)?;
  let stage = tempfile::tempdir()?;
  let staging = stage.path();
  let context = json!({
    "mode":mode, "out":staging, "config":project.settings, "manifest":project.manifest,
    "port":crate::option_value(args,"--port","--port"), "host":crate::option_value(args,"--host","--host"),
    "qr":!args.iter().any(|s|s=="--no-qr")
  });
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
      "import {{ run }} from '{SDK}/tooling'; await run(JSON.parse(process.argv[1]))"
    ))
    .arg(context.to_string())
    .current_dir(root)
    .stdin(input)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()
    .with_context(|| format!("{TARGET} requires Node.js 22.12+ and {SDK} in the project"))?;
  // Node wrappers may set close-on-exec on the terminal descriptors.
  // Forward both streams while Vite is alive, including the pairing QR.
  let mut out = child.stdout.take().unwrap();
  let mut err = child.stderr.take().unwrap();
  let copy = std::thread::spawn(move || io::copy(&mut err, &mut io::stderr()));
  io::copy(&mut out, &mut io::stdout())?;
  let status = child.wait()?;
  copy
    .join()
    .map_err(|_| anyhow::anyhow!("mp-agentos log forwarding failed"))??;
  ensure!(
    status.success(),
    "{TARGET} {mode} failed. Verify the project has {SDK} installed."
  );
  if mode == "dev" {
    return Ok(());
  }
  safe_path(staging, "web/index.html", true)?;
  let mut totals = (0, 0);
  check_tree(staging, staging, &mut totals)?;
  if let Some(tool) = &project.settings.opentool {
    let js = safe_path(staging, "opentool/opentool.js", true)?;
    ensure!(
      js.metadata()?.len() <= 4194304,
      "OpenTool script exceeds 4 MiB"
    );
    if let Some(schema) = &tool.schema {
      fs::copy(
        safe_path(root, schema, true)?,
        staging.join("opentool/opentool.json"),
      )?;
    }
  } else {
    ensure!(!staging.join("opentool").exists(), "unexpected tool bundle");
  }
  fs::copy(project.icon, staging.join("icon.png"))?;
  let manifest = serde_json::to_vec_pretty(&project.manifest)?;
  ensure!(manifest.len() <= 1024 * 1024, "Manifest exceeds 1 MiB");
  fs::write(staging.join("app.json"), manifest)?;
  let dest = root.join(OUTPUT_DIR);
  if !dest.exists() {
    fs::create_dir(&dest)?;
  }
  safe_path(root, OUTPUT_DIR, false)?;
  let package = dest.join(format!(
    "{}-{}-{TARGET}.agt",
    archive_name(project.manifest["name"].as_str().unwrap()),
    project.manifest["version"].as_str().unwrap()
  ));
  let temp = tempfile::NamedTempFile::new_in(&dest)?;
  ensure!(
    archive_command(staging, temp.path())?.status()?.success(),
    "failed to archive mp-agentos package"
  );
  let mut digest = Sha256::new();
  let size = io::copy(&mut fs::File::open(temp.path())?, &mut digest)?;
  ensure!(
    size <= 32 * 1024 * 1024,
    "mp-agentos package exceeds 32 MiB"
  );
  temp.persist(&package)?;
  println!(
    "{}\n{size} bytes\nSHA-256: {:x}",
    package.display(),
    digest.finalize()
  );
  Ok(())
}

fn check_tree(root: &Path, dir: &Path, totals: &mut (usize, u64)) -> Result<()> {
  for entry in fs::read_dir(dir)? {
    let entry = entry?;
    let path = entry.path();
    let kind = entry.file_type()?;
    let relative = path
      .strip_prefix(root)?
      .to_str()
      .context("non-UTF8 asset")?
      .replace(std::path::MAIN_SEPARATOR, "/");
    let name = entry.file_name();
    let name = name.to_str().unwrap();
    ensure!(
      !kind.is_symlink()
        && !name.starts_with('.')
        && name != "node_modules"
        && relative.len() <= 512
        && !relative.chars().any(char::is_control)
        && !relative.contains(['\\', '%', ':', '?', '#']),
      "unsafe staged asset: {relative}"
    );
    if kind.is_dir() {
      ensure!(
        relative == "web"
          || relative == "web/assets"
          || relative.starts_with("web/assets/")
          || relative == "opentool",
        "unexpected directory: {relative}"
      );
      check_tree(root, &path, totals)?;
    } else {
      let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
      ensure!(
        kind.is_file()
          && (relative == "web/index.html"
            || relative == "opentool/opentool.js"
            || (relative.starts_with("web/assets/")
              && matches!(
                ext.as_str(),
                "js"
                  | "css"
                  | "svg"
                  | "png"
                  | "jpg"
                  | "jpeg"
                  | "webp"
                  | "avif"
                  | "gif"
                  | "ico"
                  | "woff"
                  | "woff2"
                  | "otf"
                  | "ttf"
                  | "mp3"
                  | "ogg"
                  | "wav"
                  | "mp4"
                  | "webm"
              ))),
        "unexpected mp-agentos asset: {relative}"
      );
      totals.0 += 1;
      totals.1 += entry.metadata()?.len();
      ensure!(
        totals.0 <= 1000 && totals.1 <= 56 * 1024 * 1024,
        "mp-agentos assets exceed package limits"
      );
    }
  }
  Ok(())
}

pub fn create(root: &Path, name: &str, product: &str, id: &str) -> Result<()> {
  ensure!(
    !root.exists() || fs::read_dir(root)?.next().is_none(),
    "mp-agentos project directory must be empty"
  );
  fs::create_dir_all(root.join("src"))?;
  macro_rules! example {
    ($p:literal) => {
      include_bytes!(concat!("../../../../examples/mp-agentos/", $p))
    };
  }
  macro_rules! copy {
    ($p:literal) => {
      fs::write(root.join($p), example!($p))?
    };
  }
  copy!("src/main.tsx");
  copy!("src/opentool.ts");
  copy!("src/style.css");
  copy!("src/env.d.ts");
  copy!("src/opentool.json");
  copy!("tsconfig.json");
  copy!("icon.png");
  copy!("README.md");
  let mut package: Value = serde_json::from_slice(example!("package.json"))?;
  package["name"] = json!(name);
  package["dependencies"][SDK] = json!("^0.1.0");
  package["devDependencies"]["@litevar/vitul-cli"] = json!("^4.0.0");
  let mut config: Value = serde_json::from_slice(example!("vitul.conf.json"))?;
  config["identifier"] = json!(id);
  config["productName"] = json!(product);
  config[CONFIG_KEY].as_object_mut().unwrap().remove("nameZh");
  for (path, value) in [("package.json", package), ("vitul.conf.json", config)] {
    fs::write(root.join(path), serde_json::to_vec_pretty(&value)?)?;
  }
  fs::write(
    root.join(".gitignore"),
    format!("node_modules/\n{OUTPUT_DIR}/\n"),
  )?;
  println!(
    "Created {}. Run pnpm install and pnpm dev in that directory.",
    root.display()
  );
  Ok(())
}
