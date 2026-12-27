//! The mp-agentos target never runs the desktop project's build scripts or backend.
mod config;

use crate::agentos::{archive::archive_command, archive_name};
use crate::mini_program::{self, safe_path};
use anyhow::{Context, Result, ensure};
use config::Project;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{ffi::OsString, fs, io, path::Path};

pub(super) const TARGET: &str = "mp-agentos";
pub(super) const CONFIG_KEY: &str = "mpAgentos";
pub(super) const SDK: &str = "@litevar/vitul-mp-agentos";
const OUTPUT_DIR: &str = "dist-mp-agentos";

pub fn run(root: &Path, mode: &str, args: &[OsString]) -> Result<()> {
  let project = Project::read(root)?;
  let stage = tempfile::tempdir()?;
  let staging = stage.path();
  let context = json!({
    "mode":mode, "out":staging, "config":project.settings, "manifest":project.manifest,
    "port":crate::option_value(args,"--port","--port"), "host":crate::option_value(args,"--host","--host"),
    "qr":!args.iter().any(|s|s=="--no-qr")
  });
  mini_program::tooling(root, TARGET, mode, SDK, &context)?;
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
