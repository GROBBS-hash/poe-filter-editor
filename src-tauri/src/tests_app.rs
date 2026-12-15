//! Tests (15 Dec 2026, "I forget, there's too many things we're trying... a checkbox, notes, as evidence"): what he
//! ticked, timed and wrote for each test on the Tests page (src/Tests.tsx). Kept in tests.json in the data folder,
//! so Claude can read the results later and use them as evidence.

use crate::AppState;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn path(app: &AppHandle) -> PathBuf { app.state::<AppState>().data_dir.join("tests.json") }

/// `{ state: {test id: {done, notes, runs: [{field: value}], verdict, at}}, own: [his own tests] }`.
#[tauri::command]
pub fn tests_get(app: AppHandle) -> Value {
    std::fs::read_to_string(path(&app)).ok().and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({ "state": {}, "own": [] }))
}

#[tauri::command]
pub fn tests_save(app: AppHandle, v: Value) -> Result<(), String> {
    let s = serde_json::to_string_pretty(&v).map_err(|e| e.to_string())?;
    std::fs::write(path(&app), s).map_err(|e| e.to_string())
}
