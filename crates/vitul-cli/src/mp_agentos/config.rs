use super::{CONFIG_KEY, TARGET};
use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
  collections::HashSet,
  fs,
  path::{Component, Path, PathBuf},
};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct Settings {
  #[serde(default)]
  name_zh: Option<String>,
  #[serde(default)]
  icon: Option<String>,
  #[serde(default)]
  min_host_version: Option<String>,
  frontend: Frontend,
  pub opentool: Option<Tool>,
  #[serde(default)]
  permissions: Vec<String>,
  network: Option<Network>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Frontend {
  entry: String,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Tool {
  entry: String,
  pub schema: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Network {
  allowed_domains: Vec<String>,
}

pub(super) struct Project {
  pub settings: Settings,
  pub manifest: Value,
  pub icon: PathBuf,
}

pub(super) fn safe_path(root: &Path, raw: &str, file: bool) -> Result<PathBuf> {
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

fn valid_labels(value: &str) -> bool {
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

fn require_version(version: &str, field: &str) -> Result<()> {
  let parsed = semver::Version::parse(version)
    .with_context(|| format!("{field} must be a semantic version"))?;
  ensure!(
    version.len() <= 64
      && parsed.to_string() == version
      && [parsed.major, parsed.minor, parsed.patch]
        .into_iter()
        .all(|n| n <= u32::MAX as u64),
    "invalid {field}: {version}"
  );
  Ok(())
}

impl Project {
  pub fn read(root: &Path) -> Result<Self> {
    let raw = crate::project_config::root_config(root)?;
    ensure!(
      raw["schemaVersion"] == 2,
      "mp-agentos requires schemaVersion 2"
    );
    let string = |field: &str| {
      raw[field]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .with_context(|| format!("missing {field} in vitul.conf.json"))
    };
    let id = string("identifier")?.to_ascii_lowercase();
    ensure!(valid_labels(&id), "identifier must be a reverse-DNS ID");
    let version = string("version")?;
    require_version(version, "version")?;
    let name = string("productName")?;
    let cfg: Settings = serde_path_to_error::deserialize(&raw[CONFIG_KEY])
      .context("invalid or missing mpAgentos configuration")?;
    let mut manifest = json!({
      "manifestVersion":1, "platform":TARGET, "appType":"miniapp", "architecture":"any",
      "bundleId":id,"name":name,"version":version, "icon":"icon.png",
      "frontend":{"entry":"web/index.html"},"permissions":cfg.permissions
    });
    if let Some(v) = &cfg.min_host_version {
      require_version(v, "mpAgentos.minHostVersion")?;
      manifest["minHostVersion"] = json!(v);
    }
    if let Some(zh) = cfg.name_zh.as_deref().or_else(|| raw["nameZh"].as_str()) {
      ensure!(!zh.trim().is_empty(), "nameZh must not be blank");
      manifest["name_zh"] = json!(zh);
    }
    let mut seen = HashSet::new();
    for p in &cfg.permissions {
      ensure!(
        matches!(
          p.as_str(),
          "storage" | "fs.app" | "file.user-selected" | "network"
        ) && seen.insert(p),
        "unknown or duplicate mp-agentos permission: {p}"
      );
    }
    ensure!(
      cfg.permissions.iter().any(|p| p == "network") == cfg.network.is_some(),
      "network permission and network.allowedDomains must be declared together"
    );
    if let Some(net) = &cfg.network {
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
      manifest["network"] = json!(net);
    }
    let icon = cfg
      .icon
      .as_deref()
      .or_else(|| {
        let icons = &raw["bundle"]["icon"];
        icons.as_str().or_else(|| {
          icons
            .as_array()?
            .iter()
            .filter_map(Value::as_str)
            .find(|s| s.to_ascii_lowercase().ends_with(".png"))
        })
      })
      .context("provide mpAgentos.icon or a PNG bundle.icon")?;
    let icon = safe_path(root, icon, true)?;
    ensure!(
      icon.metadata()?.len() <= 1024 * 1024,
      "mp-agentos icon exceeds 1 MiB"
    );
    let data = fs::read(&icon)?;
    ensure!(
      data.len() >= 24
        && data[16..24]
          .as_chunks::<4>()
          .0
          .iter()
          .all(|v| (1..=4096).contains(&u32::from_be_bytes(*v)))
        && data.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),
      "mp-agentos icon must be PNG (max 4096 x 4096)"
    );
    let entry = &cfg.frontend.entry;
    safe_path(root, entry, true).context("mpAgentos.frontend.entry")?;
    ensure!(
      [".html", ".ts", ".tsx", ".js", ".jsx", ".mjs"]
        .iter()
        .any(|e| entry.ends_with(e)),
      "unsupported frontend.entry"
    );
    if let Some(tool) = &cfg.opentool {
      ensure!(
        &tool.entry != entry
          && [".ts", ".js", ".mjs"]
            .iter()
            .any(|e| tool.entry.ends_with(e)),
        "opentool.entry must be a separate JS or TS module"
      );
      safe_path(root, &tool.entry, true).context("mpAgentos.opentool.entry")?;
      manifest["opentool"] = json!({"runtime":"quickjs","entry":"opentool/opentool.js"});
      if let Some(path) = &tool.schema {
        ensure!(path.ends_with(".json"), "expected a JSON OpenTool schema");
        let source = safe_path(root, path, true)?;
        ensure!(
          source.metadata()?.len() <= 1024 * 1024,
          "OpenTool schema exceeds 1 MiB"
        );
        let bytes = fs::read(source)?;
        let schema: Value = serde_json::from_slice(&bytes).context("invalid opentool.json")?;
        let functions = schema["functions"]
          .as_array()
          .context("opentool.json requires functions")?;
        ensure!(
          schema["opentool"] == "2.0.0"
            && schema["info"].is_object()
            && !functions.is_empty()
            && functions.len() <= 32,
          "invalid OpenTool 2.0.0 document"
        );
        let mut names = HashSet::new();
        for f in functions {
          let name = f["name"].as_str().context("missing tool function name")?;
          ensure!(
            !name.is_empty()
              && name.len() <= 48
              && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
              && names.insert(name)
              && f["description"].is_string()
              && f["parameters"].is_array(),
            "invalid or duplicate OpenTool function: {name}"
          );
        }
        manifest["opentool"]["schema"] = json!("opentool/opentool.json");
      }
    }
    Ok(Project {
      settings: cfg,
      manifest,
      icon,
    })
  }
}
