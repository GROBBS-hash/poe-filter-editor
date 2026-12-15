//! The game's own drop sounds (`PlayAlertSound 1`-`16`, `ShDivine`…) as .ogg files, so the sound picker can play them
//! (15 Dec 2026: he clicked "Game sound 6" and heard nothing). Nothing is shipped or downloaded: the first time one is
//! played, they're unpacked from his own game install into the app's data folder (`game_sounds\poe1|poe2`).
//!
//! Where they are (found 15 Dec on his PoE 2 installs): the FMOD sound bank `FMOD/Desktop/Four_ItemFilter.bank`, loose
//! in his Steam install, or `ItemFilter.bank` stored plainly (not in a compressed bundle) inside his standalone `Content.ggpk`. The bank holds
//! an FSB5 file of 44 Vorbis sounds: AlertSound_01..16, SH22Divine/Exalted/Chaos/…, plus ItemFilter_n and Loop_n.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

fn read(f: &mut File, n: usize) -> std::io::Result<Vec<u8>> {
    let mut b = vec![0u8; n];
    f.read_exact(&mut b)?;
    Ok(b)
}
fn u32le(b: &[u8]) -> u32 { u32::from_le_bytes(b[..4].try_into().unwrap()) }
fn u64le(b: &[u8]) -> u64 { u64::from_le_bytes(b[..8].try_into().unwrap()) }

/// A name in a GGPK record: UTF-16 (versions 2-3) or UTF-32 (4+), ending with a zero.
fn read_name(f: &mut File, utf32: bool) -> std::io::Result<String> {
    let mut s = String::new();
    loop {
        if utf32 {
            let c = u32le(&read(f, 4)?);
            if c == 0 { break; }
            s.push(char::from_u32(c).unwrap_or('?'));
        } else {
            let c = u16::from_le_bytes(read(f, 2)?.try_into().unwrap());
            if c == 0 { break; }
            s.push(char::from_u32(c as u32).unwrap_or('?'));
        }
        if s.len() > 512 { break; }
    }
    Ok(s)
}

/// One file out of Content.ggpk by its path, e.g. ["FMOD", "Desktop", "ItemFilter.bank"]. Only walks the folders on
/// the way, so it reads a few kilobytes of a 30+ GB file.
pub fn ggpk_file(ggpk: &Path, want: &[&str]) -> std::io::Result<Option<Vec<u8>>> {
    let mut f = File::open(ggpk)?;
    let head = read(&mut f, 12)?;
    if &head[4..8] != b"GGPK" { return Ok(None); }
    let utf32 = u32le(&head[8..]) >= 4;
    let n = (u32le(&head) as usize).saturating_sub(12) / 8;
    let offs: Vec<u64> = read(&mut f, n * 8)?.chunks(8).map(u64le).collect();
    for off in offs {
        if let Some(b) = find(&mut f, off, want, utf32, 0)? { return Ok(Some(b)); }
    }
    Ok(None)
}

fn find(f: &mut File, off: u64, want: &[&str], utf32: bool, depth: u32) -> std::io::Result<Option<Vec<u8>>> {
    if depth > 16 || want.is_empty() { return Ok(None); }
    f.seek(SeekFrom::Start(off))?;
    let h = read(f, 8)?;
    let len = u32le(&h) as u64;
    match &h[4..8] {
        b"PDIR" => {
            let d = read(f, 40)?; // name length, entry count, hash
            let count = u32le(&d[4..]) as usize;
            let name = read_name(f, utf32)?;
            let rest: &[&str] = if name.is_empty() { want } else if want.len() > 1 && name.eq_ignore_ascii_case(want[0]) { &want[1..] } else { return Ok(None) };
            let kids: Vec<u64> = read(f, count * 12)?.chunks(12).map(|e| u64le(&e[4..])).collect();
            for k in kids {
                if let Some(b) = find(f, k, rest, utf32, depth + 1)? { return Ok(Some(b)); }
            }
            Ok(None)
        }
        b"FILE" => {
            read(f, 36)?; // name length, hash
            let name = read_name(f, utf32)?;
            if want.len() != 1 || !name.eq_ignore_ascii_case(want[0]) { return Ok(None); }
            let start = f.stream_position()?;
            let size = (off + len).saturating_sub(start) as usize;
            Ok(Some(read(f, size)?))
        }
        _ => Ok(None),
    }
}

/// The game's name for a sound in the bank, as the filter writes it: "AlertSound_06" → "6", "SH22Divine" → "ShDivine".
fn filter_name(bank_name: &str) -> Option<String> {
    if let Some(n) = bank_name.strip_prefix("AlertSound_").and_then(|n| n.parse::<u32>().ok()) { return Some(n.to_string()); }
    let l = bank_name.to_ascii_lowercase();
    if l.starts_with("sh") {
        let word: String = bank_name[2..].trim_start_matches(|c: char| c.is_ascii_digit()).to_string();
        if !word.is_empty() && word.chars().all(|c| c.is_ascii_alphabetic()) { return Some(format!("Sh{word}")); }
    }
    None
}

/// Writes each drop sound in an FMOD bank as "<filter name>.ogg"; returns how many.
pub fn unpack(bank: &[u8], dir: &Path) -> Result<usize, String> {
    let at = bank.windows(4).position(|w| w == b"FSB5").ok_or("No sounds in the game's sound bank")?;
    // fsbex reads a little past the end of the last sound (AlertSound_01 failed without this; the files are complete).
    let mut fsb = bank[at..].to_vec();
    fsb.extend(std::iter::repeat_n(0u8, 1 << 16));
    let b = fsbex::Bank::new(std::io::Cursor::new(fsb)).map_err(|e| format!("Couldn't read the game's sound bank: {e}"))?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut n = 0;
    for s in b {
        let Some(name) = s.name().and_then(filter_name) else { continue };
        let mut out = vec![];
        // An error at the very end still leaves a whole, playable file (checked with ffmpeg, 15 Dec).
        let _ = s.write(&mut out);
        if out.len() < 1000 { continue; }
        std::fs::write(dir.join(format!("{name}.ogg")), out).map_err(|e| e.to_string())?;
        n += 1;
    }
    Ok(n)
}

/// The folder with this game's drop sounds, unpacking them from the install the first time.
pub fn ensure(data_dir: &Path, poe2: bool) -> Result<PathBuf, String> {
    let dir = data_dir.join("game_sounds").join(if poe2 { "poe2" } else { "poe1" });
    if dir.join("1.ogg").is_file() { return Ok(dir); }
    let game = if poe2 { "Path of Exile 2" } else { "Path of Exile" };
    let log = filter_core::area::find_log(poe2, &[]).ok_or(format!("Couldn't find where {game} is installed"))?;
    let install = log.parent().and_then(|p| p.parent()).ok_or("Couldn't find the game's folder")?;
    let ggpk = install.join("Content.ggpk");
    // PoE 2 calls it Four_ItemFilter.bank (loose in his Steam install, 15 Dec); his standalone PoE 2 had ItemFilter.bank
    // inside Content.ggpk. Same 44 sounds. Loose first, then inside Content.ggpk.
    let mut bank = None;
    for name in ["Four_ItemFilter.bank", "ItemFilter.bank"] {
        bank = std::fs::read(install.join("FMOD").join("Desktop").join(name)).ok();
        if bank.is_none() && ggpk.is_file() { bank = ggpk_file(&ggpk, &["FMOD", "Desktop", name]).ok().flatten(); }
        if bank.is_some() { break; }
    }
    let bank = bank.ok_or("Couldn't find the drop sounds in the game's files")?;
    let n = unpack(&bank, &dir)?;
    if n == 0 { return Err("The game's sound bank had no drop sounds".into()); }
    Ok(dir)
}

#[cfg(test)]
mod tests {
    #[test]
    fn names() {
        assert_eq!(super::filter_name("AlertSound_06").as_deref(), Some("6"));
        assert_eq!(super::filter_name("AlertSound_16").as_deref(), Some("16"));
        assert_eq!(super::filter_name("SH22Divine").as_deref(), Some("ShDivine"));
        assert_eq!(super::filter_name("ShExalted").as_deref(), Some("ShExalted"));
        assert_eq!(super::filter_name("Loop_2"), None);
        assert_eq!(super::filter_name("ItemFilter_8"), None);
    }

    /// His PoE 2 install: `GGPK=<Content.ggpk> cargo test -p poe-filter-editor game_sounds::tests::real -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn real() {
        let Ok(p) = std::env::var("GGPK") else { return };
        let bank = super::ggpk_file(std::path::Path::new(&p), &["FMOD", "Desktop", "ItemFilter.bank"]).unwrap().expect("bank found");
        let dir = std::env::temp_dir().join("poe_game_sounds_test");
        let n = super::unpack(&bank, &dir).unwrap();
        println!("{n} sounds in {}", dir.display());
        assert!(n >= 26, "{n}");
        assert!(dir.join("1.ogg").is_file() && dir.join("16.ogg").is_file() && dir.join("ShDivine.ogg").is_file());
    }
}

#[cfg(test)]
mod ensure_tests {
    /// `cargo test -p poe-filter-editor game_sounds::ensure_tests -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn both_games() {
        for poe2 in [true, false] {
            let d = std::env::temp_dir().join(format!("poe_gs_ensure_{poe2}"));
            println!("poe2={poe2}: log {:?} -> {:?}", filter_core::area::find_log(poe2, &[]), super::ensure(&d, poe2));
        }
    }
}
