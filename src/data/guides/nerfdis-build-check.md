# NerfDis: build check, 30 Nov 2026

Three research agents read MASTER T's guide (whole page, variant tabs, crafting notes, FAQ, the 3.30 video), the Path of Building source code, and poedb. Everything was checked against your character as it is today. Path of Building figures use your gear with the guide's settings: **72.9M DPS** (up from 63.9M yesterday), 2.81e5 toughness (EHP).

## Fix these (biggest risk first)

- [ ] **You are not immune to bleeding (60%).** The guide says bleeding while you blink around kills you. Your boots have the 60% craft but not the eldritch implicit, and your abyss jewel has no avoid bleed. Fix: Greater Eldritch Ichors on the boots until "38% avoid bleeding", then an Orb of Conflict to raise it to 41%. Or an abyss jewel with 40%+ avoid bleeding. {buy Greater Eldritch Ichor: bulk greater-eldritch-ichor}{buy Orb of Conflict: bulk orb-of-conflict}{buy abyss jewel, 40%+ avoid bleed: {"filters":{"type_filters":{"filters":{"category":{"option":"jewel.abyss"}}}},"stats":[{"type":"and","filters":[{"id":"explicit.stat_1618589784","value":{"min":40}}]}]}}
- [ ] **Stun: 93.5%, not 100%.** The Topaz flask's "of Surefootedness" is only 40%: bench-craft the 50% avoid-stun suffix instead. Helmet 24% and glove 23% are just under the 25% crafts.
- [ ] **Chest's +34% lightning resistance** (your point). Uncapped res is fire 83 / cold 83 / lightning 117, so The Wise Oak doesn't cut lightning damage by 6%. Path of Building: without it, the biggest lightning hit you survive goes from 41.6k to 44.3k (+6%), with the same damage. Your next chest should have chaos res, but **no fire, cold or lightning res**. Also check that no Balbala notable gives a single-element res.
- [ ] **Bosses: flask charges.** Your flasks gain about 1.1 charges a second (one empty slot plus the chest implicit) but use about 1.8-2.0 a second. Kills fill the gap in maps. On a long boss fight they can run dry; watch that Coruscating Elixir stays on.
- [ ] **Pact of Lycia.** The website shows "Heaven's Scourge" in your boots. That is the bolt Pact of Lycia makes, so it's probably the same gem; check in game that it says Pact of Lycia. Press it before bosses.

## Cheap damage

- [ ] **Gem quality.** These have none: Purity of Elements (guide 30%), Lightning Golem, Minion Life, Meat Shield (guide 30%), Arrogance, Discipline, the golems. Quality order from the guide's FAQ: Tendrils > Less Duration > golems > Infused Channelling > Arrogance. {buy Gemcutter's Prism: bulk gcp}
- [ ] **Keep these at zero:** Temporal Chains and Hextouch must stay level 1 with zero quality, and no socket-colour quality on the helmet. Quality makes the curse last longer and you eat souls later.
- [ ] **Level 21 gems.** The High Budget tier uses Tendrils of Eccentricity 21/20 (+13.6% DPS in Path of Building), Discipline 21 and Arctic Armour 21. {buy Tendrils of Eccentricity 21: {"type":{"option":"Lightning Tendrils","discriminator":"alt_x"},"filters":{"misc_filters":{"filters":{"gem_level":{"min":21}}}}}}
- [ ] **Annihilation** for mapping, in place of Focused Channelling (guide). It does nothing on bosses. {buy: Annihilation Support}
### Wasted mods to replace when you upgrade
- [ ] Watcher's Eye "fire damage while affected by Anger": you have no Anger. MASTER T's version has lightning pen with Wrath, about +15% DPS. {buy Watcher's Eye, Wrath pen: {"name":"Watcher's Eye","type":"Prismatic Jewel","stats":[{"type":"and","filters":[{"id":"explicit.stat_1077131949"}]}]}}
- [ ] Woe Buckle "elemental damage with attack skills": you only cast spells.
- [ ] Loath Star "damage with wands"
- [ ] Luminous Splinter "cold damage over time multiplier"
- [ ] "Stun and block recovery" on 4 pieces: it doesn't stop stuns, it only makes them shorter.

## Passes (don't touch)

- 4 flasks, so one slot is empty for Balbala.
- All flasks have "Reused at the end of this flask's effect".
- Coruscating Elixir and The Wise Oak.
- Sapphire and Topaz have 30%+ duration; one of them has the extra elemental res.
- Chest implicit "flasks gain a charge every 3 seconds"; belt 39% flask charges.
- Eternal Youth (keeps Righteous Fire on when the Elixir sets you to 1 life).
- Corrupted Blood immunity; Purity of Elements makes you immune to freeze, shock and ignite.
- Attack block 75%, spell block 78% (Duskdawn caps attack block).
- Helmet: 7% reservation efficiency and mana cost efficiency.
- Gloves: lightning exposure.
- Marylene's with Divine Judgement; Light of Meaning.
- Cluster jewels: Overshock + Storm Drinker; Arcane Adept + Essence Rush.
- Raise Spectre 21; Convocation and Automation 20%.
- Unset mana ring matches the guide; chaos res 65%.

## Things to know (how the game works here)

- **The Wise Oak** looks at your res **before the cap**. Ties count for both sides, so all three equal = 6% less damage from all three AND 8% pen on all three. Only **single-element** res breaks a tie: "all res", Purity, and the "additional elemental res" flask mod don't. Your Topaz/Sapphire/Ruby flasks balance each other on their own.
- **Pen only matters for lightning.** Roiling Tempest means you deal only lightning damage. So Duskdawn's extra chaos damage and the boots' "physical as lightning" do nothing for you.
- **Never take Elemental Equilibrium.** Curses like Conductivity or Elemental Weakness don't work on enemies either: the Coiling Whisper ring stops your hexes affecting them.
- **Soul Eater:** each soul gives 5% attack and cast speed, up to 45. They drain 1 every half second once you stop eating.
- **Spirit of Fortune doesn't move.** Convocation (on Automation) pulls it back to you. Keep it near you, or you lose its lucky lightning damage and 18% more lightning damage (roughly 1.5x your damage).
- **Weapon swap off Duskdawn turns off** Purity (ailment immunity + res), Discipline (ES), and the Watcher's Eye ES line. Its sockets carry them.
- **Rare staff later:** you lose Duskdawn's 28% attack block, its crit multi per block, 18% extra chaos (nothing for you anyway), and 128% spell damage. Replica Reckless Defence's downside (easier to freeze, shock and ignite) costs nothing while Purity is on.
- **Path of Building settings matter a lot.** Your 72.9M uses the guide's settings: 45 souls, low life, Arcane Surge, flasks on, Spirit of Fortune picked. If you set up your own PoB, copy those.
