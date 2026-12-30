use serde_json::{Value, json};
use std::{
  fs,
  path::Path,
  process::{Command, Output},
};

fn run(dir: &Path, args: &[&str]) -> Output {
  Command::new(env!("CARGO_BIN_EXE_vitul"))
    .args(args)
    .current_dir(dir)
    .output()
    .unwrap()
}

#[test]
fn wechat_template_uses_the_shared_tool_and_only_the_wechat_ui() {
  let tmp = tempfile::tempdir().unwrap();
  let out = run(
    tmp.path(),
    &[
      "create",
      "wx-notes",
      "--template=mp-wechat",
      "--identifier",
      "org.example.notes",
    ],
  );
  assert!(
    out.status.success(),
    "{}",
    String::from_utf8_lossy(&out.stderr)
  );
  let root = tmp.path().join("wx-notes");
  for file in [
    "pnpm-workspace.yaml",
    "src/wechat/index.tsx",
    "src/wechat/files.tsx",
    "src/wechat/copies.ts",
    "src/wechat/editor.tsx",
    "src/wechat/editor.css",
    "src/opentool.ts",
    "src/wechat/style.css",
    "src/notes.ts",
    "src/useNotes.ts",
    "README.md",
  ] {
    assert!(root.join(file).is_file(), "{file}");
  }
  for file in [
    "src/main.tsx",
    "src/wechat/opentool.ts",
    "src-vitul",
    "backend",
    "icon.png",
  ] {
    assert!(!root.join(file).exists(), "{file}");
  }
  let read =
    |name: &str| -> Value { serde_json::from_slice(&fs::read(root.join(name)).unwrap()).unwrap() };
  let cfg = read("vitul.conf.json");
  assert_eq!(cfg["identifier"], "org.example.notes");
  assert_eq!(
    cfg["mpWechat"]["permissions"],
    json!(["storage", "file.user-selected", "fs.app"])
  );
  assert!(cfg["mpWechat"].get("appId").is_none());
  assert!(cfg.get("mpAgentos").is_none());
  let package = read("package.json");
  assert_eq!(package["dependencies"]["@litevar/vitul-mp"], "^0.3.0");
  assert_eq!(
    package["dependencies"]
      .as_object()
      .unwrap()
      .keys()
      .filter(|name| name.starts_with("@litevar/"))
      .count(),
    1
  );
  assert!(!package.to_string().contains("workspace:"));
  for action in ["dev", "build"] {
    assert_eq!(
      package["scripts"][action],
      format!("vitul {action} --target mp-wechat")
    );
  }
  assert!(
    !run(tmp.path(), &["create", "wx-notes", "-t", "mp-wechat"])
      .status
      .success()
  );
}

#[test]
fn rejects_cross_target_and_invalid_wechat_options_before_loading_node() {
  let root = tempfile::tempdir().unwrap();
  let dir = root.path();
  for args in [
    vec!["dev", "--target", "mp-wechat", "--host", "127.0.0.1"],
    vec!["dev", "-t", "mp-wechat", "--port", "0"],
    vec!["build", "--target=mp-wechat", "--port=1555"],
    vec!["build", "-t", "mp-wechat", "--target=mp-agentos"],
    vec!["build", "-t", "mp-agentos", "--target=mp-wechat"],
  ] {
    let out = run(dir, &args);
    assert!(!out.status.success());
    assert!(!String::from_utf8_lossy(&out.stderr).contains("vitul.conf.json"));
  }
  let help = run(dir, &["dev", "--target=mp-wechat", "--help"]);
  assert!(help.status.success());
  let text = String::from_utf8_lossy(&help.stdout);
  assert!(text.contains("1523") && !text.contains("--host"));
  assert!(!dir.join("src-vitul").exists());
}

#[test]
fn validates_paths_appid_permissions_and_domains_before_writing_output() {
  let tmp = tempfile::tempdir().unwrap();
  let dir = tmp.path();
  fs::write(dir.join("page.tsx"), "export default function Page(){}").unwrap();
  fs::create_dir(dir.join("dist-mp-wechat")).unwrap();
  let previous = dir.join("dist-mp-wechat/project.config.json");
  fs::write(&previous, b"keep").unwrap();
  for bad in [
    json!({"appId":"broken"}),
    json!({"appSecret":"do not include credentials"}),
    json!({"frontend":{"entry":"../page.tsx"}}),
    json!({"opentool":{"entry":"missing.ts"}}),
    json!({"permissions":["storage","storage"]}),
    json!({"permissions":["native.spawn"]}),
    json!({"permissions":["network"]}),
    json!({"permissions":["network"],"network":{"allowedDomains":["*.example.org"]}}),
    json!({"network":{"allowedDomains":["api.example.org"]}}),
  ] {
    let mut cfg =
      json!({"schemaVersion":2,"productName":"Test","mpWechat":{"frontend":{"entry":"page.tsx"}}});
    for (key, value) in bad.as_object().unwrap() {
      cfg["mpWechat"][key] = value.clone();
    }
    fs::write(dir.join("vitul.conf.json"), cfg.to_string()).unwrap();
    let out = run(dir, &["build", "-t", "mp-wechat"]);
    assert!(!out.status.success(), "{bad}");
    let text = String::from_utf8_lossy(&out.stderr);
    assert!(
      !text.contains("installed.") && !text.contains("do not include credentials"),
      "{text}"
    );
    assert_eq!(fs::read(&previous).unwrap(), b"keep");
  }
}

#[test]
fn rejects_invalid_page_graph_before_invoking_the_sdk() {
  let root = tempfile::tempdir().unwrap();
  let dir = root.path();
  fs::write(dir.join("page.tsx"), "export default ()=>null").unwrap();
  let page = json!({"path":"pages/home","entry":"page.tsx"});
  let package = json!({"root":"editor","pages":[page]});
  for bad in [
    json!({"pages":[]}),
    json!({"entry":"page.tsx","pages":[page]}),
    json!({"pages":[page,page]}),
    json!({"pages":[page,{"path":"PAGES/home","entry":"page.tsx"}]}),
    json!({"pages":[{"path":"../other","entry":"page.tsx"}]}),
    json!({"pages":[{"path":"app","entry":"page.tsx"}]}),
    json!({"pages":[{"path":"home","entry":"missing.tsx"}]}),
    json!({"pages":[page],"subPackages":[{"root":"pages","pages":[page]}]}),
    json!({"pages":[page],"subPackages":[{"root":"../invalid","pages":[page]}]}),
    json!({"pages":[page],"subPackages":[package,{"root":"editor/nested","pages":[page]}]}),
    json!({"pages":[page],"subPackages":[{"root":"pack","pages":[]}]}),
    json!({"pages":[page],"tabBar":{"list":[{"pagePath":"pages/home","text":"Home"}]}}),
    json!({"pages":[page],"tabBar":{"list":[{"pagePath":"pages/home","text":"A"},{"pagePath":"pages/home","text":"B"}]}}),
    json!({"pages":[page],"subPackages":[package],"tabBar":{"list":[{"pagePath":"pages/home","text":"Home"},{"pagePath":"editor/pages/home","text":"Bad"}]}}),
  ] {
    let cfg = json!({"schemaVersion":2,"productName":"Test","mpWechat":{"frontend":bad}});
    fs::write(dir.join("vitul.conf.json"), cfg.to_string()).unwrap();
    let out = run(dir, &["build", "-t", "mp-wechat"]);
    let msg = String::from_utf8_lossy(&out.stderr);
    assert!(
      !out.status.success() && !msg.contains("installed.") && !dir.join("dist-mp-wechat").exists(),
      "{bad} {msg}"
    );
  }
}
