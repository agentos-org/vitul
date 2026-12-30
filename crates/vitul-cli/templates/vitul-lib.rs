#[tauri::command]
fn opentool_endpoint() -> Result<String, String> {
  std::env::var("VITUL_OPENTOOL_BASE")
    .map_err(|_| "OpenTool backend was not started by `vitul dev`".to_owned())
}

#[tauri::command]
fn opentool_transport() -> &'static str {
  #[cfg(mobile)]
  {
    "ipc"
  }
  #[cfg(not(mobile))]
  {
    "http"
  }
}

#[cfg(mobile)]
mod mobile;
#[cfg(mobile)]
use mobile::OpenToolIpcState;

#[cfg(mobile)]
#[tauri::command(rename_all = "camelCase")]
async fn opentool_ipc(
  operation: String,
  request: Option<serde_json::Value>,
  webview: tauri::Webview,
  on_event: Option<tauri::ipc::JavaScriptChannelId>,
  state: tauri::State<'_, OpenToolIpcState>,
) -> Result<serde_json::Value, String> {
  let emit = on_event.map(|id| {
    let channel = id.channel_on(webview);
    move |frame| channel.send(frame).map_err(|error| error.to_string())
  });
  mobile::dispatch(&state, operation, request, emit).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_shell::init());

  #[cfg(mobile)]
  let builder = builder.manage(OpenToolIpcState::default());

  #[cfg(mobile)]
  let builder = builder.invoke_handler(tauri::generate_handler![
    opentool_endpoint,
    opentool_transport,
    opentool_ipc
  ]);

  #[cfg(not(mobile))]
  let builder = builder.invoke_handler(tauri::generate_handler![
    opentool_endpoint,
    opentool_transport
  ]);

  let app = builder
    .build(tauri::generate_context!())
    .expect("error while building Vitul application");
  app.run(|app_handle, event| {
    #[cfg(mobile)]
    if matches!(event, tauri::RunEvent::Exit) {
      use tauri::Manager;

      if let Some(state) = app_handle.try_state::<OpenToolIpcState>() {
        if let Some(server) = state.server.get() {
          let _ = tauri::async_runtime::block_on(server.stop());
        }
      }
    }
    #[cfg(not(mobile))]
    let _ = (app_handle, event);
  });
}
