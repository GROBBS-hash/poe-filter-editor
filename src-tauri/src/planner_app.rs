//! A guide's stages into the game's own Build Planner (25 Dec 2026, src/buildFile.ts makes them): `*.build` files in
//! Documents\My Games\Path of Exile 2\BuildPlanner, which the game watches. Only files Lodestone wrote are ever changed.

use super::*;
use serde::Deserialize;

const OURS: &str = "Lodestone - ";

#[derive(Deserialize)]
pub struct BuildFile { name: String, text: String }

/// A name Windows takes.
fn file_name(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    format!("{OURS}{}.build", s.chars().take(100).collect::<String>().trim_end_matches(['.', ' ']))
}

/// Writes them in `dir`, and clears away the ones Lodestone put there before (one build at a time, so the list in game
/// stays short).
fn put(dir: &Path, files: &[BuildFile]) -> Result<usize, String> {
    if files.is_empty() { return Err("This guide has no passive tree to show in the game".into()); }
    if files.iter().any(|f| serde_json::from_str::<serde_json::Value>(&f.text).is_err()) { return Err("That build didn't come out right".into()); }
    std::fs::create_dir_all(dir).map_err(err)?;
    let names: Vec<String> = files.iter().map(|f| file_name(&f.name)).collect();
    for (f, n) in files.iter().zip(&names) { std::fs::write(dir.join(n), &f.text).map_err(err)?; }
    for e in std::fs::read_dir(dir).map_err(err)?.flatten() {
        let n = e.file_name().to_string_lossy().into_owned();
        if n.starts_with(OURS) && n.ends_with(".build") && !names.contains(&n) { let _ = std::fs::remove_file(e.path()); }
    }
    Ok(files.len())
}

#[tauri::command]
pub fn planner_save(files: Vec<BuildFile>) -> Result<usize, String> { put(&filter_dir(Game::Poe2).join("BuildPlanner"), &files) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_own_files_change() {
        let dir = std::env::temp_dir().join(format!("planner-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Act 1 - Ky.build"), "his").unwrap();
        let f = |n: &str| BuildFile { name: n.into(), text: "{}".into() };
        assert_eq!(put(&dir, &[f("Squire 1 - Levels 1: to 19"), f("Squire 2")]), Ok(2));
        assert_eq!(put(&dir, &[f("Squire 2"), f("Squire 3")]), Ok(2));
        let mut left: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        left.sort();
        assert_eq!(left, ["Act 1 - Ky.build", "Lodestone - Squire 2.build", "Lodestone - Squire 3.build"]);
        assert!(put(&dir, &[]).is_err() && put(&dir, &[BuildFile { name: "x".into(), text: "not json".into() }]).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(file_name("A: b/c?  d."), "Lodestone - A b c d.build");
    }
}
