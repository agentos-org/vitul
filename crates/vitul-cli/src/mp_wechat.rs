//! Local WeChat builds only. Never pass other platforms' settings or credentials to Node.
use crate::mini_program::{self, Network, safe_path};
use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{ffi::OsString, path::Path};

pub(super) const TARGET: &str = "mp-wechat";
pub(super) const CONFIG_KEY: &str = "mpWechat";
pub(super) const SDK: &str = "@litevar/vitul-mp-wechat";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Settings {
  app_id: Option<String>,
  frontend: Entry,
  opentool: Option<Entry>,
  #[serde(default)]
  permissions: Vec<String>,
  network: Option<Network>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Entry {
  entry: String,
}

pub fn run(root: &Path, mode: &str, args: &[OsString]) -> Result<()> {
  let raw = crate::project_config::root_config(root)?;
  ensure!(
    raw["schemaVersion"] == 2,
    "mp-wechat requires schemaVersion 2"
  );
  let product = raw["productName"]
    .as_str()
    .filter(|s| !s.trim().is_empty())
    .context("missing productName in vitul.conf.json")?;
  let cfg: Settings = serde_path_to_error::deserialize(&raw[CONFIG_KEY])
    .context("invalid or missing mpWechat configuration")?;
  if let Some(id) = &cfg.app_id {
    ensure!(
      id.len() == 18 && id.starts_with("wx") && id[2..].bytes().all(|b| b.is_ascii_hexdigit()),
      "invalid mpWechat.appId (omit it for local builds)"
    );
  }
  mini_program::check_permissions(&cfg.permissions, cfg.network.as_ref())?;
  let entry = &cfg.frontend.entry;
  safe_path(root, entry, true).context("mpWechat.frontend.entry")?;
  ensure!(
    entry.ends_with(".tsx") || entry.ends_with(".jsx"),
    "mpWechat.frontend.entry must be a React TSX or JSX page"
  );
  if let Some(tool) = &cfg.opentool {
    safe_path(root, &tool.entry, true).context("mpWechat.opentool.entry")?;
    ensure!(
      tool.entry.ends_with(".js") || tool.entry.ends_with(".ts"),
      "mpWechat.opentool.entry must be a TS or JS module"
    );
  }
  let context = json!({"mode":mode,"config":cfg,"productName":product,"port":crate::option_value(args,"--port","--port")});
  mini_program::tooling(root, TARGET, mode, SDK, &context)
}
