//! Local WeChat builds only. Never pass other platforms' settings or credentials to Node.
use crate::mini_program::{self, Network, safe_path};
use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{collections::HashSet, ffi::OsString, path::Path};

pub(super) const TARGET: &str = "mp-wechat";
pub(super) const CONFIG_KEY: &str = "mpWechat";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Settings {
  app_id: Option<String>,
  frontend: Frontend,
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

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Frontend {
  #[serde(skip_serializing_if = "Option::is_none")]
  entry: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pages: Option<Vec<Page>>,
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  sub_packages: Vec<Package>,
  #[serde(skip_serializing_if = "Option::is_none")]
  tab_bar: Option<TabBar>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Page {
  path: String,
  entry: String,
  #[serde(skip_serializing_if = "Option::is_none")]
  title: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Package {
  root: String,
  pages: Vec<Page>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct TabBar {
  list: Vec<Tab>,
  #[serde(skip_serializing_if = "Option::is_none")]
  color: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  selected_color: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  background_color: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Tab {
  page_path: String,
  text: String,
}

fn check_route(path: &str) -> Result<()> {
  ensure!(
    path.split('/').all(|part| !part.is_empty()
      && part
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))),
    "invalid mpWechat route or package root: {path}"
  );
  Ok(())
}

fn check_entry(root: &Path, entry: &str) -> Result<()> {
  safe_path(root, entry, true).context("mpWechat.frontend entry")?;
  ensure!(
    entry.ends_with(".tsx") || entry.ends_with(".jsx"),
    "mpWechat.frontend entry must be a React TSX or JSX page"
  );
  Ok(())
}

impl Frontend {
  fn validate(&self, root: &Path) -> Result<()> {
    let mut paths = HashSet::new();
    let mut validate_pages = |pages: &[Page], prefix: &str| -> Result<()> {
      ensure!(!pages.is_empty(), "mpWechat pages cannot be empty");
      for page in pages {
        check_route(&page.path)?;
        let path = format!("{prefix}{}", page.path).to_ascii_lowercase();
        ensure!(
          !matches!(path.as_str(), "app" | "runtime" | "comp" | "base" | "utils")
            && !page.path.eq_ignore_ascii_case("__vitul")
            && paths.insert(path),
          "duplicate or reserved mpWechat page: {}",
          page.path
        );
        check_entry(root, &page.entry)?;
      }
      Ok(())
    };
    let main = match (&self.entry, &self.pages) {
      (Some(entry), None) => {
        check_entry(root, entry)?;
        vec!["pages/index/index"]
      }
      (None, Some(pages)) => {
        validate_pages(pages, "")?;
        pages.iter().map(|p| p.path.as_str()).collect()
      }
      _ => anyhow::bail!("set exactly one of mpWechat.frontend.entry or pages"),
    };
    let mut roots: Vec<String> = Vec::new();
    for package in &self.sub_packages {
      check_route(&package.root)?;
      let prefix = format!("{}/", package.root.to_ascii_lowercase());
      ensure!(
        !roots
          .iter()
          .any(|other| other.starts_with(&prefix) || prefix.starts_with(other))
          && !main
            .iter()
            .any(|page| page.to_ascii_lowercase().starts_with(&prefix)),
        "overlapping mpWechat package: {}",
        package.root
      );
      roots.push(prefix.clone());
      validate_pages(&package.pages, &prefix)?;
    }
    if let Some(tabs) = &self.tab_bar {
      ensure!(
        (2..=5).contains(&tabs.list.len()),
        "mpWechat tabBar requires 2 to 5 tabs"
      );
      let mut seen = HashSet::new();
      for tab in &tabs.list {
        ensure!(
          main.contains(&tab.page_path.as_str())
            && seen.insert(&tab.page_path)
            && !tab.text.trim().is_empty(),
          "mpWechat tabBar requires distinct main pages and labels"
        );
      }
      for color in [&tabs.color, &tabs.selected_color, &tabs.background_color]
        .into_iter()
        .flatten()
      {
        ensure!(
          color.len() == 7
            && color.starts_with('#')
            && color[1..].bytes().all(|b| b.is_ascii_hexdigit()),
          "invalid mpWechat tabBar color"
        );
      }
    }
    Ok(())
  }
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
  mini_program::check_permissions(&cfg.permissions, cfg.network.as_ref(), TARGET)?;
  cfg.frontend.validate(root)?;
  if let Some(tool) = &cfg.opentool {
    safe_path(root, &tool.entry, true).context("mpWechat.opentool.entry")?;
    ensure!(
      tool.entry.ends_with(".js") || tool.entry.ends_with(".ts"),
      "mpWechat.opentool.entry must be a TS or JS module"
    );
  }
  let context = json!({"mode":mode,"config":cfg,"productName":product,"port":crate::option_value(args,"--port","--port")});
  mini_program::tooling(root, TARGET, mode, &context)
}
