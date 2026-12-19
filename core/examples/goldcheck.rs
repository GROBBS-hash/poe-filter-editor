// Dev tool: does "Rares for gold" really show those rares in his PoE 2 filters, and only when it's on?
// cargo run -p filter-core --example goldcheck -- <app data folder> <PoE 2 filter folder> [min gold a square]
// Builds every PoE 2 filter in memory (nothing is written; GOLD_DUMP=<folder> saves the "on" copies there to read)
// with it off and on, and says what each test rare gets.
use filter_core::evaluate::{evaluate, Ctx};
use filter_core::filter::parse_filter;
use filter_core::item::Item;
use filter_core::profiles::{render_profile, Game, Store};
use std::path::Path;

fn main() {
    let mut args = std::env::args().skip(1);
    let data = args.next().expect("app data folder");
    let dir = args.next().expect("PoE 2 filter folder");
    let min: u32 = args.next().and_then(|a| a.parse().ok()).unwrap_or(600);
    let data = Path::new(&data);
    // The names the game has, from the newest NeverSink PoE 2 file (like the app does).
    let mut names = std::collections::HashSet::new();
    for e in std::fs::read_dir(data.join("neversink").join("poe2")).unwrap().flatten() {
        if !e.file_name().to_string_lossy().contains("5-UBER-STRICT") { continue; }
        let t = std::fs::read_to_string(e.path()).unwrap();
        names.extend(filter_core::rules::known_bases(&parse_filter(&t)));
    }
    // Plus the trade site's names, like the app (league_app::refresh_poe2_items).
    if let Some(more) = std::fs::read_to_string(data.join("poe2_trade_items.json")).ok().and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok()) {
        names.extend(more);
    }
    filter_core::profiles::set_poe2_known(names);
    let mut store = Store::load(&data.join("profiles.json"));
    let prices = std::fs::read_to_string(data.join("prices_poe2.json")).ok().and_then(|t| serde_json::from_str(&t).ok());
    let rare = |cls: &str, base: &str, ilvl: u32| Item { item_class: cls.into(), rarity: "Rare".into(), base_type: base.into(),
        item_level: Some(ilvl), unidentified: true, item_tier: Some(1), ..Default::default() };
    let tests = [
        (rare("Rings", "Gold Ring", 80), 80), (rare("Amulets", "Solar Amulet", 79), 79), (rare("Daggers", "Ritual Dagger", 81), 81),
        (rare("Belts", "Fine Belt", 82), 82), (rare("Body Armours", "Assassin Garb", 82), 82), (rare("Two Hand Maces", "Ruination Maul", 82), 82),
        (rare("Sceptres", "Shrine Sceptre", 82), 82), (rare("Rings", "Gold Ring", 40), 40), (rare("Jewels", "Emerald", 80), 80),
        // Levelling (19 Dec: "no rares showing" in the campaign at 450 a square).
        (rare("Rings", "Iron Ring", 30), 30), (rare("Amulets", "Bloodstone Amulet", 33), 33), (rare("Body Armours", "Leather Vest", 30), 30),
        (rare("Boots", "Rawhide Boots", 31), 31), (rare("Bows", "Recurve Bow", 34), 34), (rare("Daggers", "Simple Dagger", 32), 32),
        (rare("Spears", "Hunting Spear", 35), 35), (rare("Helmets", "Felt Cap", 36), 36), (rare("Traps", "Medallion Trap", 57), 57), (rare("Bucklers", "Pearl Buckler", 59), 59),
    ];
    let ids: Vec<String> = store.profiles.values().filter(|p| p.game == Game::Poe2).map(|p| p.id.clone()).collect();
    for id in ids {
        println!("\n== {} ({})", store.profiles[&id].name, store.profiles[&id].base_file.rsplit(['\\', '/']).next().unwrap_or(""));
        let mut out = Vec::new();
        for on in [false, true] {
            store.settings.gold_rares = filter_core::gold_rares::GoldRares { on, min_per_square: min, ..Default::default() };
            match render_profile(&store, &id, Path::new(&dir), prices.as_ref(), None) {
                Ok((text, _)) => {
                    // GOLD_DUMP=<folder>: also save the built filter with it on, to read.
                    if let (true, Ok(d)) = (on, std::env::var("GOLD_DUMP")) { let _ = std::fs::write(Path::new(&d).join(format!("{id}.filter")), &text); }
                    out.push(parse_filter(&text))
                }
                Err(e) => { println!("  can't build: {e}"); break; }
            }
        }
        if out.len() < 2 { continue; }
        for (item, area) in &tests {
            let v = |segs| { let c = Ctx { item, area_level: Some(*area), stack: None, from_screen: false }; evaluate(segs, &c) };
            let (off, on) = (v(&out[0]), v(&out[1]));
            println!("  {:16} ilvl {:2} area {:2}: off {:5} ({}) | on {:5} ({})", item.base_type, item.item_level.unwrap(), area,
                off.visibility, off.decided_by, on.visibility, on.decided_by);
        }
    }
}
