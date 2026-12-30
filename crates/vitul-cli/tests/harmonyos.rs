use serde_json::{Value, json};
use std::{
  fs,
  path::Path,
  process::{Command, Output},
};

const PROJECT: &str = "src-vitul/gen/harmonyos";

fn cli(root: &Path, args: &[&str]) -> Output {
  Command::new(env!("CARGO_BIN_EXE_vitul"))
    .args(args)
    .current_dir(root)
    .output()
    .unwrap()
}

fn read_json(path: &Path) -> Value {
  serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
}

fn fixture(root: &Path) {
  fs::create_dir_all(root.join("backend/src")).unwrap();
  fs::write(root.join("backend/src/lib.rs"), "").unwrap();
  fs::write(root.join("backend/Cargo.toml"), "").unwrap();
  fs::write(
    root.join("app-icon.png"),
    include_bytes!("../../../tests/fixtures/desktop-api/.icons/icon.png"),
  )
  .unwrap();
  fs::write(root.join("vitul.conf.json"),json!({
    "schemaVersion":2,"identifier":"org.example.field-notes","version":"1.2.3","productName":"随手记",
    "backend":{"type":"opentool","manifest":"backend/Cargo.toml"},
    "build":{"frontendDist":"dist"},
    "mpWechat":{"ignored":true}
  }).to_string()).unwrap();
}

fn ok(output: Output) {
  assert!(
    output.status.success(),
    "{}",
    String::from_utf8_lossy(&output.stderr)
  );
}

#[test]
fn generates_a_native_mobile_project_and_preserves_deveco_signing() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path();
  fixture(root);
  let dir = root.join(PROJECT);
  let config = root.join("vitul.conf.json");
  let mut original = read_json(&config);
  ok(cli(root, &["harmonyos", "init"]));
  assert_eq!(read_json(&config), original);
  assert!(!root.join("src-vitul/vitul.conf.json").exists());
  let app = read_json(&dir.join("AppScope/app.json5"));
  assert_eq!(app["app"]["bundleName"], "org.example.field_notes");
  assert_eq!(app["app"]["versionCode"], 1002004);
  let module = dir.join("entry/src/main/module.json5");
  assert_eq!(
    read_json(&module)["module"]["requestPermissions"],
    json!([{"name":"ohos.permission.INTERNET"}])
  );
  for file in [
    "entry/src/main/ets/pages/Index.ets",
    "entry/src/main/ets/pages/Host.ets",
    "entry/src/main/ets/entryability/EntryAbility.ets",
    "entry/src/main/cpp/CMakeLists.txt",
    "entry/src/main/cpp/types/libvitul/Index.d.ts",
    "entry/src/main/cpp/bridge.cpp",
    "AppScope/resources/base/media/app_icon.png",
    "rust/src/mobile.rs",
    "rust/src/lib.rs",
    "hvigor/hvigor-config.json5",
  ] {
    assert!(dir.join(file).is_file(), "{file}");
  }
  let cargo = fs::read_to_string(dir.join("rust/Cargo.toml")).unwrap();
  assert!(cargo.contains("../../../../backend") && !cargo.contains("tauri"));
  let profile = dir.join("build-profile.json5");
  fs::write(&profile, "// local signing configuration\n{}").unwrap();
  original["harmonyos"] =
    json!({"bundleName":"com.example.notes","versionCode":4,"readPasteboard":true});
  fs::write(config, original.to_string()).unwrap();
  ok(cli(root, &["harmonyos", "init"]));
  assert_eq!(
    fs::read_to_string(profile).unwrap(),
    "// local signing configuration\n{}"
  );
  assert_eq!(
    read_json(&dir.join("AppScope/app.json5"))["app"]["versionCode"],
    4
  );
  assert_eq!(
    read_json(&module)["module"]["requestPermissions"][1]["name"],
    "ohos.permission.READ_PASTEBOARD"
  );
}

#[test]
fn validates_options_paths_and_config_before_writing() {
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path();
  let help = cli(root, &["harmonyos", "--help"]);
  assert!(help.status.success() && String::from_utf8_lossy(&help.stdout).contains("experimental"));
  fixture(root);
  for args in [
    vec!["init", "--app"],
    vec!["dev", "--device"],
    vec!["build", "--app", "--no-bundle"],
    vec!["build", "--apk"],
  ] {
    assert!(
      !cli(root, &[&["harmonyos"][..], &args].concat())
        .status
        .success()
    );
  }
  let file = root.join("vitul.conf.json");
  let original = read_json(&file);
  for bad in [
    json!({"bundleName":"../no"}),
    json!({"bundleName":"x..example.demo"}),
    json!({"readPasteboard":"true"}),
    json!({"versionCode":0}),
    json!({"password":"private"}),
  ] {
    let mut cfg = original.clone();
    cfg["harmonyos"] = bad;
    fs::write(&file, cfg.to_string()).unwrap();
    let result = cli(root, &["harmonyos", "init"]);
    assert!(!result.status.success());
    assert!(!String::from_utf8_lossy(&result.stderr).contains("private"));
  }
  for (key, field) in [("backend", "manifest"), ("build", "frontendDist")] {
    let mut cfg = original.clone();
    cfg[key][field] = json!("../outside");
    fs::write(&file, cfg.to_string()).unwrap();
    assert!(!cli(root, &["harmonyos", "init"]).status.success());
  }
  assert!(!root.join(PROJECT).exists());
  fs::write(file, original.to_string()).unwrap();
  fs::create_dir_all(root.join(PROJECT)).unwrap();
  fs::write(root.join(PROJECT).join("hvigorfile.ts"), "user").unwrap();
  assert!(!cli(root, &["harmonyos", "init"]).status.success());
  assert_eq!(
    fs::read_to_string(root.join(PROJECT).join("hvigorfile.ts")).unwrap(),
    "user"
  );
}

#[cfg(unix)]
#[test]
fn stages_builds_and_deploys_only_signed_debug_packages() {
  use std::os::unix::fs::{PermissionsExt, symlink};
  let temp = tempfile::tempdir().unwrap();
  let root = temp.path();
  fixture(root);
  let tools = root.join("tools");
  let log = root.join("tools.log");
  fs::create_dir(&tools).unwrap();
  // Simulate the toolchain to verify paths, mode, installation and launch order.
  for (name, script) in [
    (
      "cargo",
      r#"mkdir -p target/aarch64-unknown-linux-ohos/debug
echo archive >target/aarch64-unknown-linux-ohos/debug/libvitul_harmonyos.a"#,
    ),
    ("ohpm", "test -f entry/src/main/cpp/libvitul_harmonyos.a"),
    (
      "hvigorw",
      r#"case "$*" in
 *assembleApp*) mkdir -p build/outputs/default; echo app > build/outputs/default/project.app ;;
 *) dir=entry/build/default/outputs/default; mkdir -p "$dir"; echo hap > "$dir/entry-default-$SIGNING.hap" ;;
esac"#,
    ),
    (
      "hdc",
      r#"if [ "$FAIL_INSTALL" = 1 ]; then echo '[Fail] install failed'; else echo success; fi"#,
    ),
  ] {
    let path = tools.join(name);
    fs::write(
      &path,
      format!("#!/bin/sh\nset -e\necho \"{name} $*\" >> \"$TEST_LOG\"\n{script}\n"),
    )
    .unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
  }
  let run = |args: &[&str], signing: &str, fail: bool| {
    Command::new(env!("CARGO_BIN_EXE_vitul"))
      .current_dir(root)
      .env("PATH", format!("{}:/bin:/usr/bin", tools.display()))
      .env("TEST_LOG", &log)
      .env("SIGNING", signing)
      .env("FAIL_INSTALL", if fail { "1" } else { "0" })
      .arg("harmonyos")
      .args(args)
      .output()
      .unwrap()
  };
  let dist = root.join("dist");
  fs::create_dir(&dist).unwrap();
  fs::write(dist.join("index.html"), "web").unwrap();
  fs::write(dist.join("old.js"), "first").unwrap();
  ok(run(&["build", "--debug", "--no-bundle"], "unsigned", false));
  assert!(!fs::read_to_string(&log).unwrap().contains("ohpm"));
  let web = root
    .join(PROJECT)
    .join("entry/src/main/resources/rawfile/web");
  assert!(web.join("old.js").is_file());
  fs::remove_file(dist.join("old.js")).unwrap();
  symlink(&log, dist.join("unexpected")).unwrap();
  assert!(
    !run(&["build", "--debug"], "unsigned", false)
      .status
      .success()
  );
  assert!(web.join("old.js").is_file());
  fs::remove_file(dist.join("unexpected")).unwrap();
  ok(run(&["build", "--debug", "--app"], "unsigned", false));
  assert!(!web.join("old.js").exists());
  assert_eq!(fs::read_to_string(web.join("index.html")).unwrap(), "web");
  let args = &["dev", "--device", "test-phone"];
  assert!(!run(args, "unsigned", false).status.success());
  assert!(!fs::read_to_string(&log).unwrap().contains("hdc"));
  assert!(!run(args, "signed", true).status.success());
  assert!(!fs::read_to_string(&log).unwrap().contains("aa start"));
  ok(run(args, "signed", false));
  let calls = fs::read_to_string(&log).unwrap();
  assert!(calls.contains("hvigorw assembleApp") && calls.contains("hvigorw assembleHap"));
  assert!(calls.contains("hdc -t test-phone install -r"));
  // Keep the previous signed output alongside a newer unsigned build.
  assert!(!run(args, "unsigned", false).status.success());
  assert_eq!(
    fs::read_to_string(&log)
      .unwrap()
      .matches("hdc -t test-phone install -r")
      .count(),
    2
  );
  assert!(
    calls
      .ends_with("hdc -t test-phone shell aa start -a EntryAbility -b org.example.field_notes\n")
  );
}
