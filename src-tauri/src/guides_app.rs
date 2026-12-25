//! Build guides from Mobalytics (11 Dec 2026): kept as the page read them (see src/mobaGuide.ts), with which stage
//! you're looking at and the quest rewards you've ticked. One small file in the data folder.

use crate::AppState;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("guides.json") }

/// `{ list: [guide…], active: url or null, stage: {url: n}, done: {url: [quest…]} }`.
#[tauri::command]
pub fn guides_get(app: AppHandle) -> Value {
    std::fs::read_to_string(path(&app)).ok().and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({ "list": [], "active": null, "stage": {}, "done": {} }))
}

#[tauri::command]
pub fn guides_save(app: AppHandle, v: Value) -> Result<(), String> {
    let s = serde_json::to_string(&v).map_err(|e| e.to_string())?;
    std::fs::write(path(&app), s).map_err(|e| e.to_string())?;
    use tauri::Emitter;
    let _ = app.emit("guides-changed", ());
    Ok(())
}

/// The guide's passive tree in a window of its own (11 Dec 2026), a normal one with a frame so it can sit on a second
/// screen; the window-state plugin keeps where it was. Shows the stage picked in My build (guides-changed).
/// Must stay `(async)`: a plain command makes the window on the main thread, which then waits on itself: a white window
/// that couldn't be closed (25 Dec 2026; see `poe_login`).
#[tauri::command(async)]
pub fn guide_tree_window(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("guidetree") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(&app, "guidetree", tauri::WebviewUrl::App("index.html".into()))
        .title("Passive tree - PoE Lodestone")
        .inner_size(1100.0, 1200.0)
        .min_inner_size(500.0, 500.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
