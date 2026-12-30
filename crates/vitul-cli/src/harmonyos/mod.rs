//! Standalone ArkWeb host. Never forward OHOS to the Linux Wry runtime.
mod project;

use crate::mini_program::safe_path;
use anyhow::{Context, Result, bail, ensure};
use project::Project;
use std::{
  ffi::OsString,
  fs,
  path::{Path, PathBuf},
  process::Command,
};

pub const CONFIG_KEY: &str = "harmonyos";
const TARGET: &str = "aarch64-unknown-linux-ohos";
const HELP: &str = "HarmonyOS mobile (experimental, ARM64, API 12+)

  vitul harmonyos init                 Generate a DevEco project in src-vitul/gen/harmonyos
  vitul harmonyos dev [--device ID]    Build, install and launch a signed debug HAP once
  vitul harmonyos build [--debug] [--app | --no-bundle]
                                       Build a release HAP by default, an App Pack
                                       with --app, or just stage web and Rust assets

Requires a v2 Vitul app. For packaging put ohpm and hvigorw on PATH.
Configure signing in DevEco Studio before dev. Device deployment requires hdc.";

pub fn run(root: &Path, args: Vec<OsString>) -> Result<()> {
  if args.is_empty()
    || args
      .iter()
      .any(|v| v == "-h" || v == "--help" || v == "help")
  {
    println!("{HELP}");
    return Ok(());
  }
  let mut args = args.iter();
  let action = args.next().unwrap().to_str().unwrap_or_default();
  ensure!(
    matches!(action, "init" | "build" | "dev"),
    "unknown harmonyos command. See vitul harmonyos --help"
  );
  let mut debug = action == "dev";
  let mut device = None;
  let mut app = false;
  let mut no_bundle = false;
  while let Some(arg) = args.next() {
    match (action, arg.to_str()) {
      ("dev", Some("--device")) if device.is_none() => {
        device = Some(
          args
            .next()
            .and_then(|v| v.to_str())
            .filter(|v| !v.is_empty() && !v.starts_with('-') && !v.chars().any(char::is_whitespace))
            .context("missing or invalid --device ID")?,
        );
      }
      ("build", Some("--app")) if !no_bundle && !app => app = true,
      ("build", Some("--debug")) if !debug => debug = true,
      ("build", Some("--no-bundle")) if !app && !no_bundle => no_bundle = true,
      _ => bail!(
        "unsupported harmonyos {action} option: {}. See vitul harmonyos --help",
        arg.to_string_lossy()
      ),
    }
  }
  let project = Project::read(root)?;
  project.generate()?;
  if !root.join("src/harmonyos.ts").is_file() {
    eprintln!(
      "Warning: older projects need the HarmonyOS adapter in src/harmonyos.ts, src/opentool.ts and src/host.ts. See docs/harmonyos.md."
    );
  }
  if action == "init" {
    return Ok(());
  }

  let mode = if debug { "debug" } else { "release" };
  stage(root, &project, mode)?;
  if no_bundle {
    println!(
      "Staged web assets and the ARM64 Rust archive. Open {} in DevEco Studio to package.",
      project.dir.display()
    );
    return Ok(());
  }

  let packages = package(&project.dir, app, mode)?;
  if action == "dev" {
    deploy(&project.dir, &project.bundle, device, &packages)?;
  }
  Ok(())
}

fn stage(root: &Path, project: &Project, mode: &str) -> Result<()> {
  if let Some(script) = project
    .before_build
    .as_deref()
    .filter(|s| !s.trim().is_empty())
  {
    let mut hook = if cfg!(windows) {
      let mut cmd = Command::new("cmd");
      cmd.args(["/S", "/C"]);
      cmd
    } else {
      let mut cmd = Command::new("sh");
      cmd.arg("-c");
      cmd
    };
    run_tool(
      hook.arg(script).current_dir(root),
      "build.beforeBuildCommand",
    )?;
  }
  let frontend = safe_path(root, &project.frontend, false).context("build.frontendDist")?;
  ensure!(
    frontend.join("index.html").is_file(),
    "build.frontendDist must include index.html"
  );
  let out = &project.dir;
  let staging = tempfile::tempdir_in(out)?;
  copy_web(&frontend, &staging.path().join("web"))?;

  let mut cargo = Command::new("cargo");
  cargo.current_dir(out.join("rust")).args([
    "build",
    "--lib",
    "--target",
    TARGET,
    "--target-dir",
    "target",
  ]);
  if mode == "release" {
    cargo.arg("--release");
  }
  run_tool(
    &mut cargo,
    "Rust OpenTool bridge (rustup target add aarch64-unknown-linux-ohos)",
  )?;
  let archive = out.join(format!("rust/target/{TARGET}/{mode}/libvitul_harmonyos.a"));
  ensure!(
    archive.is_file(),
    "missing Rust archive {}",
    archive.display()
  );
  let native = safe_path(out, "entry/src/main/cpp", false)?.join("libvitul_harmonyos.a");
  ensure!(!native.is_symlink(), "refusing linked archive");
  fs::copy(archive, native)?;
  let resources = safe_path(out, "entry/src/main/resources", false)?.join("rawfile");
  ensure!(!resources.is_symlink(), "refusing linked rawfile directory");
  fs::create_dir_all(&resources)?;
  let web = resources.join("web");
  if web.try_exists()? {
    fs::rename(&web, staging.path().join("previous"))?;
  }
  if let Err(error) = fs::rename(staging.path().join("web"), &web) {
    let previous = staging.path().join("previous");
    if previous.exists() {
      fs::rename(previous, &web)?;
    }
    return Err(error).context("could not stage ArkWeb resources");
  }
  Ok(())
}

fn package(out: &Path, app: bool, mode: &str) -> Result<Vec<PathBuf>> {
  let ohpm = if cfg!(windows) { "ohpm.bat" } else { "ohpm" };
  let hvigor = if cfg!(windows) {
    "hvigorw.bat"
  } else {
    "hvigorw"
  };
  run_tool(
    Command::new(ohpm)
      .current_dir(out)
      .args(["install", "--all"]),
    "ohpm (HarmonyOS Command Line Tools)",
  )?;
  let mut build = Command::new(hvigor);
  build.current_dir(out);
  if app {
    build.args(["assembleApp", "--mode", "project"]);
  } else {
    build.args([
      "assembleHap",
      "--mode",
      "module",
      "-p",
      "module=entry@default",
    ]);
  }
  build.args([
    "-p",
    "product=default",
    "-p",
    &format!("buildMode={mode}"),
    "--no-daemon",
  ]);
  run_tool(&mut build, "hvigorw (HarmonyOS Command Line Tools)")?;
  let outputs = if app {
    out.join("build/outputs/default")
  } else {
    out.join("entry/build/default/outputs/default")
  };
  let ext = if app { "app" } else { "hap" };
  let mut packages = Vec::new();
  for file in fs::read_dir(&outputs)
    .with_context(|| format!("missing {ext} output in {}", outputs.display()))?
  {
    let file = file?;
    let path = file.path();
    if file.file_type()?.is_file() && path.extension().is_some_and(|s| s == ext) {
      println!("Built {}", path.display());
      packages.push(path);
    }
  }
  ensure!(
    !packages.is_empty(),
    "hvigorw produced no .{ext} in {}",
    outputs.display()
  );
  Ok(packages)
}

fn deploy(dir: &Path, bundle: &str, device: Option<&str>, packages: &[PathBuf]) -> Result<()> {
  let signed: Vec<_> = packages
    .iter()
    .filter(|p| {
      p.file_name()
        .is_some_and(|s| s.to_string_lossy().ends_with("-signed.hap"))
    })
    .collect();
  let [hap] = signed.as_slice() else {
    bail!(
      "dev requires one signed HAP. Configure signing in {}/build-profile.json5 with DevEco Studio",
      dir.display()
    );
  };
  // Signing may have been turned off since the previous build.
  let signed_at = hap.metadata()?.modified()?;
  for file in packages {
    ensure!(
      file.metadata()?.modified()? <= signed_at,
      "the signed HAP is stale. Check the DevEco signing configuration"
    );
  }
  let hdc = || {
    let mut cmd = Command::new("hdc");
    cmd.current_dir(dir);
    if let Some(id) = device {
      cmd.args(["-t", id]);
    }
    cmd
  };
  // hdc can report a deployment failure on stdout while exiting successfully.
  check_hdc(
    hdc()
      .args(["install", "-r"])
      .arg(hap)
      .output()
      .context("could not run hdc")?,
    "install",
  )?;
  check_hdc(
    hdc()
      .args(["shell", "aa", "start", "-a", "EntryAbility", "-b", bundle])
      .output()?,
    "launch",
  )
}

fn check_hdc(result: std::process::Output, label: &str) -> Result<()> {
  let log = format!(
    "{}{}",
    String::from_utf8_lossy(&result.stdout),
    String::from_utf8_lossy(&result.stderr)
  );
  let message = log.to_ascii_lowercase();
  ensure!(
    result.status.success()
      && message.contains("success")
      && !message.contains("[fail]")
      && !message.contains("unsuccessful"),
    "hdc {label} failed: {log}"
  );
  print!("{log}");
  Ok(())
}

fn run_tool(tool: &mut Command, name: &str) -> Result<()> {
  let status = tool
    .status()
    .with_context(|| format!("could not run {name}"))?;
  ensure!(status.success(), "{name} failed ({status})");
  Ok(())
}

fn copy_web(source: &Path, dest: &Path) -> Result<()> {
  fs::create_dir(dest)?;
  for entry in fs::read_dir(source)? {
    let entry = entry?;
    let to = dest.join(entry.file_name());
    let kind = entry.file_type()?;
    if kind.is_dir() {
      copy_web(&entry.path(), &to)?;
    } else {
      ensure!(
        kind.is_file(),
        "non-regular frontend asset: {}",
        entry.path().display()
      );
      fs::copy(entry.path(), to)?;
    }
  }
  Ok(())
}
