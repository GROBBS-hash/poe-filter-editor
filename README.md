# PoE Lodestone Eclipse

A Windows companion for Path of Exile and Path of Exile 2. Edit your loot filter while playing, check prices, plan your next maps and see which drops your changes affect. This edition branches from [PoE Lodestone at 4a219f9](https://github.com/GROBBS-hash/poe-filter-editor/tree/4a219f9).

**Windows download withdrawn.** Antivirus software flagged the portable test build. The cause is unconfirmed. Do not run it, restore it from quarantine or disable protection. If you already ran it, update your security software and run a full system scan.

[First launch](docs/eclipse/setup.png) · [PoE 2](docs/eclipse/poe2.png) · [Quick edit](docs/eclipse/quick.png)

![Home with an active filter, custom shortcuts and a session plan](docs/eclipse/home.png)

The screenshots use sample profiles in the browser preview. Your session suggestions depend on your own data. The withdrawn test build was unsigned and cross-compiled on Linux. Windows startup, game overlays, account connections and in-game actions still need testing on a Windows PC.

## Profile compatibility

In the original app, go to **Filters → Share with friends → Save as a file** before quitting. After setup in Eclipse, use **Filters → Open a pack file**. Review the contents, choose a unique name and select **Add as a new filter**. Share packs carry edits, saved looks, themes and price settings. They exclude the original base file and account logins.

Eclipse keeps its own app data in `%APPDATA%\com.grobbs.lodestoneeclipse` and its backups in `EclipseBackups` in the game's filter directory. Both editions share the game's filter directory. Eclipse checks for existing output files when creating, copying and importing profiles. App upgrades are manual. The existing price and NeverSink data refreshes remain enabled.

## Try a comparison

Go to **Compare drops**, choose **Levelling** or **Maps**, then **Now hidden**. Expand a row to read both rule explanations. Select **Edit item** to open the same example in the editor. Comparing is read-only. The counts describe the sampled drops and personal edits, so a clean comparison cannot guarantee that every possible drop is visible.

![Original and edited labels for the same drops](docs/eclipse/compare.png)

## Other shortcuts

| Action | Default |
| --- | --- |
| Quick edit an item under the cursor | F2 |
| Collect multiple items with Ctrl+C | F3 |
| Check the price of an item | Ctrl+D |
| Search items, tools, rules and help in the editor | Ctrl+F or Ctrl+K |
| Go back or forward in the editor | Alt+Left or Alt+Right |

Use **Customise** on Home to pin tools separately for each game. **My edits** can show hidden items, disabled rules and overridden rules. The original colour choices and price window layouts are available in Settings.

## Development

Use Node 22.12+ and stable Rust with the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/). On this branch, run the following from the repository root.

```sh
npm ci
npm run tauri dev
```

To build the desktop app locally, run `npm run tauri build`. The original release script is intentionally disabled for Eclipse. Keep the original release channel separate.

```sh
npm run build
cargo test --locked -p filter-core --lib --test end_to_end
```

To check the UI using fixtures, start `npm run dev`. Open `http://localhost:1432/preview-app.html`, `/preview-app.html?setup`, `/preview-qm.html` or `/preview.html`. With Python Playwright and its Chromium browser installed, run `python tools/eclipse_smoke.py`. These checks exercise the interface with mock desktop commands. To test the real game, run the desktop app.

The Rust engine is in `core/`, the native Windows integration in `src-tauri/`, and the React UI in `src/`. Historical project notes describe the original edition. See [third-party notices](THIRD_PARTY_NOTICES.md) for data credits.

## Levelling gear data

`core/data/poe1_uniques.json`, `poe1_gems.json` and `levelling_stats.json` are built from Path of Building Community's
open item/gem data and RePoE's base items with `tools/build_levelling_data.py` (see the top of that file).

## Passive tree data

`public/tree_poe1.json` is built from GGG's official export (https://github.com/grindinggear/skilltree-export) with
`tools/build_tree_data.py`. Re-run it when a new league's tree comes out.
