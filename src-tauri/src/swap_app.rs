// Home's "Swap or hold?" (25 Dec 2026): core `swap.rs` has the rule; this keeps the hours it needs. Only the numbers of
// its orbs are kept per hour (`exchange/poe2/rates12-{league}.json`), read from the same public hourly figures as Convert. The first
// look reads about 45 hours, then one new hour and the few before it on earlier days each time.
use super::*;
use filter_core::swap::{self, Hour, Swap};
use std::collections::BTreeMap;

#[derive(Serialize, Clone)]
pub struct SwapView { rows: Vec<Swap>, newest: i64, /** Gold to buy one of each, by name. */ gold: Vec<(&'static str, f64)> }

/// The last answer, when it was made, and its league.
static LAST: Mutex<Option<(String, i64, SwapView)>> = Mutex::new(None);

#[tauri::command(async)]
pub fn swap_view(app: AppHandle) -> Result<Option<SwapView>, String> {
    let (poe2, league) = trade_league(&app);
    if !poe2 { return Ok(None); }
    // Held while it reads, so two pages asking at once don't both download.
    let mut last = LAST.lock().unwrap();
    let now = exchange_app::unix();
    if let Some((l, at, v)) = last.as_ref() { if *l == league && now - at < 600 { return Ok(Some(v.clone())); } }
    let slug: String = league.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
    let dir = app.state::<AppState>().data_dir.join("exchange").join("poe2");
    let file = dir.join(format!("rates12-{slug}.json"));
    let mut hours: BTreeMap<i64, Hour> = std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    let newest = fill(&mut hours, &league, now)?;
    let _ = std::fs::create_dir_all(&dir);
    let _ = std::fs::write(&file, serde_json::to_string(&hours).unwrap_or_default());
    let v = SwapView { rows: swap::swaps(&hours, newest), newest, gold: exchange_app::FEES.to_vec() };
    *last = Some((league, now, v.clone()));
    Ok(Some(v))
}

/// Reads the hours an answer needs and that aren't kept yet; the newest one that's out.
fn fill(hours: &mut BTreeMap<i64, Hour>, league: &str, now: i64) -> Result<i64, String> {
    let read = |h: i64| -> Result<Option<Hour>, String> { Ok(exchange_app::digest(true, h)?.map(|v| swap::hour(&filter_core::exchange::markets(&v, league, true)))) };

    // The newest hour that's out (about an hour behind).
    let top = now / 3600 * 3600;
    let mut newest = 0;
    for back in 1..=5 {
        let h = top - back * 3600;
        if !hours.contains_key(&h) { if let Some(x) = read(h)? { hours.insert(h, x); } }
        if hours.contains_key(&h) { newest = h; break; }
    }
    if newest == 0 { return Err("The Currency Exchange figures aren't out yet".into()); }
    let missing: Vec<i64> = swap::wanted(newest).into_iter().filter(|h| !hours.contains_key(h)).collect();
    // Four at a time. One that fails is left for the next look; one never published counts as nothing traded.
    let got: Vec<(i64, Hour)> = std::thread::scope(|s| {
        let parts: Vec<_> = (0..4).map(|n| { let (missing, read) = (&missing, &read);
            s.spawn(move || missing.iter().skip(n).step_by(4).filter_map(|h| Some((*h, read(*h).ok()?.unwrap_or_default()))).collect::<Vec<_>>()) }).collect();
        parts.into_iter().flat_map(|p| p.join().unwrap_or_default()).collect()
    });
    hours.extend(got);
    hours.retain(|h, _| *h > newest - (swap::DAYS + 2) * 86400);
    Ok(newest)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// LEAGUE="Conquerors of Wraeclast" cargo test -p poe-filter-editor --lib live_hours -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_hours() {
        let league = std::env::var("LEAGUE").unwrap();
        let (mut h, t) = (BTreeMap::new(), std::time::Instant::now());
        let newest = fill(&mut h, &league, exchange_app::unix()).unwrap();
        println!("{} hours in {:?}, newest {newest}", h.len(), t.elapsed());
        for s in swap::swaps(&h, newest) { println!("{s:?}"); }
        let t = std::time::Instant::now();
        fill(&mut h, &league, exchange_app::unix()).unwrap();
        println!("again: {:?}", t.elapsed());
    }
}
