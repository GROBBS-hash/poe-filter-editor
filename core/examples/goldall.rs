// Dev tool (19 Dec 2026, he asked "check other things aren't hidden"): does every rare that Rares for gold should show
// really come out in its look, in each of his PoE 2 filters, in the campaign and in maps?
// cargo run -p filter-core --example goldall -- <app data folder> <PoE 2 filter folder>
// Uses his own Rares for gold settings (switched on if they're off). Nothing is written.
use filter_core::evaluate::{evaluate, Ctx};
use filter_core::filter::parse_filter;
use filter_core::gold_rares::{picks_in, table};
use filter_core::item::Item;
use filter_core::profiles::{render_profile, Game, Store};
use std::path::Path;

fn main() {
    let mut args = std::env::args().skip(1);
    let data = args.next().expect("app data folder");
    let dir = args.next().expect("PoE 2 filter folder");
    let data = Path::new(&data);
    // The names the game has, like the app: NeverSink's newest PoE 2 file plus the trade site's list.
    let mut names = std::collections::HashSet::new();
    for e in std::fs::read_dir(data.join("neversink").join("poe2")).unwrap().flatten() {
        if !e.file_name().to_string_lossy().contains("5-UBER-STRICT") { continue; }
        names.extend(filter_core::rules::known_bases(&parse_filter(&std::fs::read_to_string(e.path()).unwrap())));
    }
    if let Some(more) = std::fs::read_to_string(data.join("poe2_trade_items.json")).ok().and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok()) {
        names.extend(more);
    }
    filter_core::profiles::set_poe2_known(names.clone());
    let known = |n: &str| names.contains(n);
    let mut store = Store::load(&data.join("profiles.json"));
    store.settings.gold_rares.on = true;
    let o = store.settings.gold_rares.clone();
    println!("Settings: maps {}+ a square, campaign {}+, item level {}+, size {}", o.min_per_square, o.min_campaign, o.min_ilvl, o.max_size);
    let prices = std::fs::read_to_string(data.join("prices_poe2.json")).ok().and_then(|t| serde_json::from_str(&t).ok());
    let class_of = |n: &str| table().bases.iter().find(|b| b.name() == n).map(|b| b.class().to_string()).unwrap_or_default();
    // (area level, campaign?) to try; items drop at the area's level.
    let areas = [(20, true), (35, true), (50, true), (64, true), (68, false), (75, false), (80, false), (83, false)];
    let ids: Vec<String> = store.profiles.values().filter(|p| p.game == Game::Poe2).map(|p| p.id.clone()).collect();
    for id in ids {
        let name = store.profiles[&id].name.clone();
        let segs = match render_profile(&store, &id, Path::new(&dir), prices.as_ref(), None) {
            Ok((text, _)) => parse_filter(&text),
            Err(e) => { println!("\n== {name}: can't build: {e}"); continue; }
        };
        let (mut checked, mut wrong) = (0, Vec::new());
        for (area, campaign) in areas {
            for (base, need) in picks_in(&o, &known, campaign) {
                if need > area { continue; }
                let item = Item { item_class: class_of(base), rarity: "Rare".into(), base_type: base.into(), item_level: Some(area),
                    unidentified: true, item_tier: Some(1), ..Default::default() };
                let r = evaluate(&segs, &Ctx { item: &item, area_level: Some(area), stack: None, from_screen: false });
                checked += 1;
                if r.visibility != "Show" || !r.decided_by.starts_with("Rares for gold") {
                    wrong.push(format!("{base} (area {area}): {} by {}", r.visibility, r.decided_by));
                }
            }
        }
        println!("\n== {name}: {checked} checks, {} not in the gold look", wrong.len());
        for w in wrong.iter().take(40) { println!("   {w}"); }
    }
}
