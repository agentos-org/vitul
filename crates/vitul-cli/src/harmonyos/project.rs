use super::CONFIG_KEY;
use crate::{mini_program::safe_path, project_config};
use anyhow::{Context, Result, ensure};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
  fs,
  path::{Path, PathBuf},
};

const DIRECTORY: &str = "src-vitul/gen/harmonyos";
const MARKER: &str = ".vitul-harmonyos";
const PROFILE: &str = "build-profile.json5";

#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Options {
  bundle_name: Option<String>,
  version_code: Option<u32>,
  read_pasteboard: bool,
}

pub(super) struct Project {
  pub dir: PathBuf,
  pub bundle: String,
  pub frontend: String,
  pub before_build: Option<String>,
  name: String,
  version: String,
  code: u32,
  backend: String,
  icon: image::DynamicImage,
  read_pasteboard: bool,
}

impl Project {
  pub fn read(root: &Path) -> Result<Self> {
    let cfg = project_config::root_config(root)?;
    ensure!(
      cfg["schemaVersion"] == 2,
      "HarmonyOS requires vitul.conf.json schemaVersion 2"
    );
    let settings: Options =
      serde_json::from_value(cfg.get(CONFIG_KEY).cloned().unwrap_or(json!({})))
        .context("invalid harmonyos configuration")?;
    let identifier = cfg["identifier"].as_str().context("missing identifier")?;
    let bundle = settings
      .bundle_name
      .unwrap_or_else(|| identifier.replace('-', "_"));
    ensure!(
      (7..=128).contains(&bundle.len())
        && bundle.split('.').count() >= 3
        && bundle.as_bytes()[0].is_ascii_alphabetic()
        && bundle.split('.').all(|part| {
          !part.is_empty()
            && !part.starts_with('_')
            && !part.ends_with('_')
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        }),
      "invalid harmonyos.bundleName. Use a reverse domain name such as com.example.demo"
    );
    let name = cfg["productName"]
      .as_str()
      .filter(|n| !n.trim().is_empty())
      .context("missing productName")?;
    let version = cfg["version"].as_str().context("missing version")?;
    let v = semver::Version::parse(version).context("HarmonyOS requires a semantic version")?;
    let code = match settings.version_code {
      Some(n) => n,
      None => {
        ensure!(
          v.major < 2147 && v.minor < 1000 && v.patch < 1000,
          "set harmonyos.versionCode for this version"
        );
        (v.major * 1_000_000 + v.minor * 1000 + v.patch + 1) as u32
      }
    };
    ensure!(
      (1..=i32::MAX as u32).contains(&code),
      "invalid harmonyos.versionCode"
    );
    ensure!(
      cfg["backend"]["type"] == "opentool",
      "HarmonyOS requires an OpenTool Rust backend"
    );
    let manifest = cfg["backend"]["manifest"]
      .as_str()
      .context("missing backend.manifest")?;
    let backend = manifest
      .strip_suffix("/Cargo.toml")
      .context("expected backend.manifest to end with /Cargo.toml")?;
    safe_path(root, manifest, true).context("backend.manifest")?;
    safe_path(root, &format!("{backend}/src/lib.rs"), true)
      .context("HarmonyOS requires backend/src/lib.rs")?;
    let build = &cfg["build"];
    let frontend = build["frontendDist"]
      .as_str()
      .context("build.frontendDist must name a local directory")?;
    ensure!(
      !frontend.starts_with("src-vitul/")
        && frontend != "src-vitul"
        && !frontend.contains([':', '\\'])
        && frontend
          .split('/')
          .all(|s| !matches!(s, "" | "." | ".." | "node_modules")),
      "invalid build.frontendDist"
    );
    let before_build = match &build["beforeBuildCommand"] {
      Value::Null => None,
      command => Some(
        command
          .as_str()
          .context("HarmonyOS expects a string build.beforeBuildCommand")?
          .to_owned(),
      ),
    };
    let icons = &cfg["bundle"]["icon"];
    let icon = icons
      .as_str()
      .filter(|s| s.ends_with(".png"))
      .or_else(|| {
        icons
          .as_array()?
          .iter()
          .filter_map(Value::as_str)
          .find(|s| s.ends_with(".png"))
      })
      .unwrap_or("app-icon.png");
    let icon = if root.join("app-icon.png").is_file() {
      "app-icon.png"
    } else {
      icon
    };
    let icon = fs::read(
      safe_path(root, icon, true)
        .context("HarmonyOS requires a PNG in bundle.icon or app-icon.png")?,
    )?;
    Ok(Self {
      dir: root.join(DIRECTORY),
      bundle,
      name: name.into(),
      version: version.into(),
      code,
      backend: backend.into(),
      frontend: frontend.into(),
      before_build,
      icon: image::load_from_memory_with_format(&icon, image::ImageFormat::Png)
        .context("invalid HarmonyOS PNG icon")?,
      read_pasteboard: settings.read_pasteboard,
    })
  }

  pub fn generate(&self) -> Result<()> {
    let out = &self.dir;
    // Only refresh Vitul-owned files. In particular, DevEco writes local signing
    // material to the root profile, so it must survive every subsequent build.
    for path in out.ancestors().take(3) {
      ensure!(
        !path.is_symlink(),
        "refusing linked output: {}",
        path.display()
      );
    }
    if out.exists() {
      ensure!(
        out.join(MARKER).is_file() || fs::read_dir(out)?.next().is_none(),
        "refusing to overwrite an existing project in {}",
        out.display()
      );
    }
    let write = |name: &str, bytes: &[u8]| -> Result<()> {
      let file = out.join(name);
      for p in file.ancestors().take_while(|p| *p != out) {
        ensure!(!p.is_symlink(), "refusing linked output: {}", p.display());
      }
      fs::create_dir_all(file.parent().unwrap())?;
      if fs::read(&file).ok().as_deref() != Some(bytes) {
        fs::write(&file, bytes).with_context(|| format!("could not write {}", file.display()))?;
      }
      Ok(())
    };
    let json_file =
      |name: &str, doc: Value| -> Result<()> { write(name, &serde_json::to_vec_pretty(&doc)?) };
    write(MARKER, b"1\n")?;
    write(".gitignore", b"*\n")?;
    ensure!(!out.join(PROFILE).is_symlink(), "refusing linked {PROFILE}");
    if !out.join(PROFILE).exists() {
      json_file(
        PROFILE,
        json!({
          "app":{
            "signingConfigs":[],
            "products":[{"name":"default","compatibleSdkVersion":"5.0.0(12)","runtimeOS":"HarmonyOS"}],
            "buildModeSet":[{"name":"debug"},{"name":"release"}]
          },
          "modules":[{"name":"entry","srcPath":"./entry","targets":[{"name":"default","applyToProducts":["default"]}]}]
        }),
      )?;
    }
    json_file(
      "oh-package.json5",
      json!({"modelVersion":"5.0.0","name":"vitul","version":"1.0.0","dependencies":{}}),
    )?;
    json_file(
      "hvigor/hvigor-config.json5",
      json!({"modelVersion":"5.0.0","dependencies":{}}),
    )?;
    for (path, tasks) in [
      ("hvigorfile.ts", "appTasks"),
      ("entry/hvigorfile.ts", "hapTasks"),
    ] {
      write(path, format!("import {{ {tasks} }} from '@ohos/hvigor-ohos-plugin';\nexport default {{ system: {tasks}, plugins: [] }};\n").as_bytes())?;
    }
    json_file(
      "AppScope/app.json5",
      json!({"app":{
        "bundleName":self.bundle,"versionName":self.version,"versionCode":self.code,
        "icon":"$media:app_icon","label":"$string:app_name"
      }}),
    )?;
    for (density, scale) in [("base", 1), ("xxxldpi", 4)] {
      for (name, size) in [("app_icon", 41), ("start_icon", 144)] {
        let pixels = size * scale;
        let mut png = std::io::Cursor::new(Vec::new());
        self
          .icon
          .thumbnail(pixels, pixels)
          .write_to(&mut png, image::ImageFormat::Png)?;
        write(
          &format!("AppScope/resources/{density}/media/{name}.png"),
          png.get_ref(),
        )?;
      }
    }
    json_file(
      "AppScope/resources/base/element/string.json",
      json!({"string":[{"name":"app_name","value":self.name}]}),
    )?;
    json_file(
      "entry/oh-package.json5",
      json!({"name":"entry","version":"1.0.0",
      "dependencies":{"libvitul.so":"file:./src/main/cpp/types/libvitul"}}),
    )?;
    json_file(
      "entry/build-profile.json5",
      json!({
        "apiType":"stageMode","buildOption":{"externalNativeOptions":{
          "path":"./src/main/cpp/CMakeLists.txt","abiFilters":["arm64-v8a"]
        }},"targets":[{"name":"default"}]
      }),
    )?;
    let mut permissions = vec![json!({"name":"ohos.permission.INTERNET"})];
    if self.read_pasteboard {
      permissions.push(json!({"name":"ohos.permission.READ_PASTEBOARD",
        "reason":"$string:paste_reason","usedScene":{"abilities":["EntryAbility"],"when":"inuse"}}));
    }
    json_file(
      "entry/src/main/module.json5",
      json!({"module":{
        "name":"entry","type":"entry","mainElement":"EntryAbility","deviceTypes":["phone","tablet"],
        "deliveryWithInstall":true,"installationFree":false,"pages":"$profile:main_pages",
        "requestPermissions":permissions,
        "abilities":[{"name":"EntryAbility","srcEntry":"./ets/entryability/EntryAbility.ets",
          "icon":"$media:app_icon","label":"$string:app_name","startWindowIcon":"$media:start_icon",
          "startWindowBackground":"$color:start_window","exported":true,
          "skills":[{"entities":["entity.system.home"],"actions":["ohos.want.action.home"]}]}]
      }}),
    )?;
    json_file(
      "entry/src/main/resources/base/profile/main_pages.json",
      json!({"src":["pages/Index"]}),
    )?;
    json_file(
      "entry/src/main/resources/base/element/color.json",
      json!({"color":[{"name":"start_window","value":"#FFFFFF"}]}),
    )?;
    json_file(
      "entry/src/main/resources/base/element/string.json",
      json!({"string":[{"name":"paste_reason","value":"Paste text at your request."}]}),
    )?;
    json_file(
      "entry/src/main/resources/zh_CN/element/string.json",
      json!({"string":[{"name":"paste_reason","value":"用于按你的操作粘贴文字。"}]}),
    )?;
    json_file(
      "entry/src/main/cpp/types/libvitul/oh-package.json5",
      json!({"name":"libvitul.so","version":"1.0.0","types":"./Index.d.ts"}),
    )?;

    macro_rules! template {
      ($file:literal) => {
        include_str!(concat!("../../templates/harmonyos/", $file))
      };
    }
    for (path, source) in [
      (
        "entry/src/main/ets/entryability/EntryAbility.ets",
        template!("EntryAbility.ets"),
      ),
      ("entry/src/main/ets/pages/Index.ets", template!("Index.ets")),
      ("entry/src/main/ets/pages/Host.ets", template!("Host.ets")),
      (
        "entry/src/main/cpp/CMakeLists.txt",
        template!("CMakeLists.txt"),
      ),
      ("entry/src/main/cpp/bridge.cpp", template!("bridge.cpp")),
      (
        "entry/src/main/cpp/types/libvitul/Index.d.ts",
        template!("Index.d.ts"),
      ),
      ("rust/src/lib.rs", template!("lib.rs")),
      (
        "rust/src/mobile.rs",
        include_str!("../../templates/mobile.rs"),
      ),
    ] {
      write(path, source.as_bytes())?;
    }
    let manifest = template!("Cargo.toml.in").replace(
      "__BACKEND__",
      &serde_json::to_string(&format!("../../../../{}", self.backend))?,
    );
    write("rust/Cargo.toml", manifest.as_bytes())?;
    let pasteboard = if self.read_pasteboard {
      template!("Pasteboard.ets")
    } else {
      r#"import { common } from '@kit.AbilityKit';

export async function readText(context: common.UIAbilityContext): Promise<string> {
  throw new Error('Enable harmonyos.readPasteboard to request access.');
}
"#
    };
    write(
      "entry/src/main/ets/pages/Pasteboard.ets",
      pasteboard.as_bytes(),
    )?;
    println!(
      "HarmonyOS (experimental): {} in {}",
      self.bundle,
      out.display()
    );
    Ok(())
  }
}
