use serde_json::{Value, json};
use std::{
  fs,
  path::Path,
  process::{Command, Output},
};
const CLI: &str = env!("CARGO_BIN_EXE_vitul");

fn run(root: &Path, args: &[&str]) -> Output {
  Command::new(CLI)
    .current_dir(root)
    .args(args)
    .output()
    .unwrap()
}

#[test]
fn explicit_template_has_no_desktop_backend() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path().join("field");
  let out = run(
    temp.path(),
    &[
      "create",
      "field",
      "--template",
      "mp-agentos",
      "--identifier",
      "org.example.field",
    ],
  );
  assert!(
    out.status.success(),
    "{}",
    String::from_utf8_lossy(&out.stderr)
  );
  assert!(!root.join("backend").exists() && !root.join("src-vitul").exists());
  for file in [
    "pnpm-workspace.yaml",
    "src/main.tsx",
    "src/opentool.ts",
    "src/opentool.json",
    "src/env.d.ts",
    "icon.png",
  ] {
    assert!(root.join(file).is_file(), "{file}");
  }
  let config: Value =
    serde_json::from_slice(&fs::read(root.join("vitul.conf.json")).unwrap()).unwrap();
  assert_eq!(config["identifier"], "org.example.field");
  assert!(config.get("agentos").is_none());
  assert_eq!(config["mpAgentos"]["frontend"]["entry"], "src/main.tsx");
  assert!(config.get("agentosMobile").is_none());
  assert!(config.get("mpWechat").is_none());
  assert!(root.join("src/notes.ts").is_file());
  assert!(!root.join("src/wechat").exists());
  let npm: Value = serde_json::from_slice(&fs::read(root.join("package.json")).unwrap()).unwrap();
  assert_eq!(npm["dependencies"]["@litevar/vitul-mp"], "^0.3.0");
  assert_eq!(
    npm["dependencies"]
      .as_object()
      .unwrap()
      .keys()
      .filter(|name| name.starts_with("@litevar/"))
      .count(),
    1
  );
  assert!(!npm.to_string().contains("workspace:"));
  for action in ["dev", "build"] {
    assert_eq!(
      npm["scripts"][action],
      format!("vitul {action} --target mp-agentos")
    );
  }
  assert!(
    fs::read_to_string(root.join(".gitignore"))
      .unwrap()
      .lines()
      .any(|s| s == "dist-mp-agentos/")
  );
  for args in [
    ["build", "--target", "agentos", "--target=mp-agentos"],
    ["dev", "-t", "mp-agentos", "--target=agentos"],
  ] {
    let out = run(&root, &args);
    assert!(!out.status.success());
    assert!(String::from_utf8_lossy(&out.stderr).contains("only one --target"));
  }
  assert!(
    !run(temp.path(), &["create", "field", "-t", "mp-agentos"])
      .status
      .success()
  );
}

#[test]
fn unsupported_names_never_start_desktop_or_generate_a_project() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path();
  for args in [
    vec!["build", "--target=agentos-mobile"],
    vec!["dev", "-t", "agentos-mobile"],
    vec!["build", "--target", "mp-unknown"],
  ] {
    let out = run(root, &args);
    assert!(!out.status.success());
    assert!(String::from_utf8_lossy(&out.stderr).contains("unsupported Vitul target"));
  }
  let create = run(root, &["create", "old", "--template", "agentos-mobile"]);
  assert!(!create.status.success());
  assert!(!root.join("old").exists());
  assert!(!root.join("src-vitul").exists());

  let mut config: Value =
    serde_json::from_slice(include_bytes!("../../../examples/mp/vitul.conf.json")).unwrap();
  let old = config.as_object_mut().unwrap().remove("mpAgentos").unwrap();
  config["agentosMobile"] = old;
  fs::write(root.join("vitul.conf.json"), config.to_string()).unwrap();
  let out = run(root, &["build", "--target", "mp-agentos"]);
  assert!(!out.status.success());
  assert!(String::from_utf8_lossy(&out.stderr).contains("missing mpAgentos"));
  assert!(!root.join("dist-mp-agentos").exists());
}

#[test]
fn rejects_invalid_input_before_launching_node_or_touching_last_package() {
  let tmp = tempfile::tempdir().unwrap();
  let root = tmp.path();
  fs::write(
    root.join("icon.png"),
    include_bytes!("../../../examples/mp/icon.png"),
  )
  .unwrap();
  fs::write(root.join("index.html"), "<main>test</main>").unwrap();
  fs::create_dir(root.join("dist-mp-agentos")).unwrap();
  let last = root.join("dist-mp-agentos/test-1.0.0-mp-agentos.agt");
  fs::write(&last, "old").unwrap();
  let mut config = json!({"schemaVersion":2,"identifier":"com.example.test","productName":"Test","version":"1.0.0","bundle":{"icon":["icon.png"]}});
  let cases = [
    json!({"frontend":{"entry":"missing.ts"}}),
    json!({"frontend":{"entry":"../index.html"}}),
    json!({"frontend":{"entry":"/index.html"}}),
    json!({"frontend":{"entry":"index.html"},"permissions":["network"]}),
    json!({"frontend":{"entry":"index.html"},"permissions":["modelkit"]}),
    json!({"frontend":{"entry":"index.html"},"permissions":["modelkit","network","modelkit"],"network":{"allowedDomains":["api.example.org"]}}),
    json!({"frontend":{"entry":"index.html"},"permissions":["network"],"network":{"allowedDomains":["*.net"]}}),
    json!({"frontend":{"entry":"index.html"},"permissions":["network"],"network":{"allowedDomains":["127.0.0.1"]}}),
    json!({"frontend":{"entry":"index.html"},"permissions":["native.spawn"]}),
    json!({"frontend":{"entry":"index.html"},"opentool":{"entry":"index.html"}}),
    json!({"frontend":{"entry":"index.html"},"minHostVersion":"01.1"}),
  ];
  let mut reject = |settings: Value| {
    config["mpAgentos"] = settings;
    fs::write(root.join("vitul.conf.json"), config.to_string()).unwrap();
    let out = run(root, &["build", "--target=mp-agentos"]);
    assert!(!out.status.success());
    assert!(
      !String::from_utf8_lossy(&out.stderr).contains("installed."),
      "unexpected node invocation"
    );
    assert_eq!(fs::read_to_string(&last).unwrap(), "old");
  };
  for case in cases {
    reject(case);
  }
  #[cfg(unix)]
  {
    std::os::unix::fs::symlink("index.html", root.join("redirect.html")).unwrap();
    reject(json!({"frontend":{"entry":"redirect.html"}}));
  }
}
