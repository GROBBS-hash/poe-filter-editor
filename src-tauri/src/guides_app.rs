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
