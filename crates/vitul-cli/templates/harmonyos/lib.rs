//! ARM64 static library linked by the entry module's Node-API library.
mod mobile;

use futures_util::FutureExt;
use mobile::OpenToolIpcState;
use serde_json::{json, Value};
use std::{
  ffi::c_void,
  panic::AssertUnwindSafe,
  sync::{Arc, Mutex, OnceLock},
};
use tokio::{runtime::Runtime, task::JoinSet};

#[derive(Default)]
struct Session {
  state: Arc<OpenToolIpcState>,
  calls: JoinSet<()>,
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);
static RUNTIME: OnceLock<Runtime> = OnceLock::new();

async fn handle(
  state: &OpenToolIpcState,
  message: &str,
  emit: impl Fn(Value) -> Result<(), String>,
) -> Result<Value, String> {
  let msg: Value = serde_json::from_str(message).map_err(|e| e.to_string())?;
  let payload = &msg["payload"];
  let operation = payload["operation"]
    .as_str()
    .ok_or("missing OpenTool operation")?;
  mobile::dispatch(
    state,
    operation.into(),
    payload.get("request").cloned(),
    Some(emit),
  )
  .await
}

// The context is a Node-API thread-safe function, never an ArkTS object or env.
// Its single native reference is transferred to the task, including on abort.
struct Callback {
  ctx: *mut c_void,
  send: extern "C" fn(*mut c_void, *const u8, usize) -> bool,
  release: extern "C" fn(*mut c_void),
}
unsafe impl Send for Callback {}
unsafe impl Sync for Callback {}

impl Callback {
  fn deliver(&self, value: Value) -> Result<(), String> {
    let data = value.to_string();
    if (self.send)(self.ctx, data.as_ptr(), data.len()) {
      Ok(())
    } else {
      Err("ArkTS callback closed".into())
    }
  }

  async fn run(self, state: Arc<OpenToolIpcState>, message: String) {
    let outcome = AssertUnwindSafe(handle(&state, &message, |frame| {
      self.deliver(json!({"frame":frame}))
    }))
    .catch_unwind()
    .await;
    let result = match outcome {
      Ok(Ok(value)) => json!({"value":value}),
      Ok(Err(error)) => json!({"error":error}),
      Err(_) => json!({"error":"OpenTool task panicked"}),
    };
    let _ = self.deliver(result);
  }
}

impl Drop for Callback {
  fn drop(&mut self) {
    (self.release)(self.ctx);
  }
}

/// # Safety
/// `data` is valid for `len` bytes during this call. The caller transfers one
/// thread-safe callback reference, to be released exactly once by Rust.
#[no_mangle]
pub unsafe extern "C" fn vitul_dispatch(
  data: *const u8,
  len: usize,
  ctx: *mut c_void,
  send: extern "C" fn(*mut c_void, *const u8, usize) -> bool,
  release: extern "C" fn(*mut c_void),
) -> bool {
  let callback = Callback { ctx, send, release };
  let Ok(text) = std::str::from_utf8(unsafe { std::slice::from_raw_parts(data, len) }) else {
    return false;
  };
  let mut current = SESSION.lock().unwrap();
  if RUNTIME.get().is_none() {
    let Ok(runtime) = Runtime::new() else {
      return false;
    };
    let _ = RUNTIME.set(runtime);
  }
  let session = current.get_or_insert_with(Session::default);
  while session.calls.try_join_next().is_some() {}
  session.calls.spawn_on(
    callback.run(session.state.clone(), text.to_owned()),
    RUNTIME.get().unwrap().handle(),
  );
  true
}

#[no_mangle]
pub extern "C" fn vitul_shutdown() {
  if let Some(mut session) = SESSION.lock().unwrap().take() {
    session.calls.abort_all();
    RUNTIME.get().unwrap().spawn(async move {
      while session.calls.join_next().await.is_some() {}
      if let Some(server) = session.state.server.get() {
        let _ = server.stop().await;
      }
    });
  }
}
