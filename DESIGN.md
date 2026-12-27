---
colors:
  bg: "#0c1016"
  side: "#10141b"
  panel: "#151b23"
  raised: "#202832"
  input: "#0d1219"
  line: "#28313c"
  line-2: "#394655"
  text: "#f1f1ef"
  text-2: "#c9d0da"
  muted: "#9aa7b8"
  gold: "#ebbf79"
  gold-poe2: "#ff9c85"
  green: "#83d7ae"
  red: "#ff9786"
  blue: "#79b4ff"
typography:
  page: { fontFamily: "Fontin SmallCaps", fontSize: "25px", fontWeight: 600, lineHeight: 1.2 }
  number: { fontFamily: "Fontin SmallCaps UI", fontSize: "20px", fontWeight: 600, lineHeight: 1.2 }
  card: { fontFamily: "Fontin SmallCaps", fontSize: "16px", fontWeight: 600, lineHeight: 1.3 }
  strong: { fontFamily: "Fontin SmallCaps UI", fontSize: "14px", fontWeight: 600, lineHeight: 1.4 }
  body: { fontFamily: "Fontin SmallCaps UI", fontSize: "13px", fontWeight: 400, lineHeight: 1.5 }
  small: { fontFamily: "Fontin SmallCaps UI", fontSize: "12px", fontWeight: 400, lineHeight: 1.4 }
rounded: { sm: "4px", md: "6px", lg: "10px", pill: "999px" }
spacing: { s1: "4px", s2: "8px", s3: "12px", s4: "16px", s5: "24px", s6: "32px" }
components:
  button-primary: { textColor: "#211609", rounded: "{rounded.md}", typography: "{typography.strong}" }
  card: { backgroundColor: "{colors.panel}", rounded: "{rounded.lg}", padding: "16px" }
---

# Lodestone: design rules

Written 25 Dec 2026, when GROBBS said "let's write the design rules". **Read this before building or changing any screen.**
What the product is for is in `PRODUCT.md`; this is how it looks and feels. When he corrects a look, add the rule here with
the date and his words.

A line marked *(his)* is something he asked for or picked. The rest is the agreed direction, drawn from the app as it is.

**Every page and window went over to this on 25 Dec 2026** ("a full pass done of all the UI UX stuff"). Keep it that way: after any
change to shared styles, run `tools/shoot_pages.cjs`, which photographs all of them and lists text that is cut off or overlaps, and look
at the pictures. `node tools/design_check.mjs` counts what strays from the scales, `tools/design_snap.py` moves it back.

## Overview

**The idea: a well-lit workbench at night.** Dark, quiet, and everything useful within reach. The game brings the drama; the app
is where you look for five seconds, decide, and go back.

- **Glance first.** The answer (a price, keep or sell, what to do next) is the biggest thing on the screen. The reasons sit below it.
- **It looks like it belongs next to Path of Exile, without pretending to be it.** Real item art, in-game rarity
  colours and the game's lettering. The controls stay plain and modern.
- **Dense is fine, crowded isn't.** Lots of rows are welcome. Lots of competing sizes, boxes and colours aren't.
- **Big changes of look start as pictures he picks from.** *(his)*

## Colors

Use the variables, never a new hex. `--gold` turns coral by itself in PoE 2, so anything that must differ per game uses it.

| For | Variable |
| --- | --- |
| Window, side menu | `--bg`, `--side` |
| Cards, then anything sitting on a card | `--panel`, `--raised` |
| Fields you type in | `--input` |
| Lines between things, stronger outline | `--line`, `--line-2` |
| Main words, normal reading, quiet notes | `--text`, `--text-2`, `--muted` |
| You are here, prices, the one main action | `--gold`, `--gold-bg` |
| Good or up, bad or down, links | `--green`, `--red`, `--blue` |

- **Gold is a pointer, not paint.** It marks where you are, what it costs, and the one thing to press. If a screen has gold
  in five places, it points nowhere.
- **`--muted` is the dimmest text allowed.** He asked for brighter greys on 23 Dec. Don't fade it further with opacity. *(his)*
- **Item names use the game's own rarity colours**: normal, magic, rare, unique, currency, gem. *(his)*
- **Colour never carries the meaning alone.** Red and green come with a word, sign or arrow.
- **Exceptions:** the docked trade site keeps the official site's own colours, "the darker tone". *(his)* Filter label previews
  show the filter's real colours.

## Typography

Six sizes, no halves:

| Variable | Size | For |
| --- | --- | --- |
| `--fs-page` | 25px | The page title (`--ec-display`). One per page |
| `--fs-xl` | 20px | The answer: the price, the verdict |
| `--fs-lg` | 16px | Card headings and item names (`--game-font`) |
| `--fs-md` | 14px | Row titles, buttons, tabs |
| `--fs-sm` | 13px | Normal reading |
| `--fs-xs` | 12px | Notes, labels, small print |

- **Nothing under 12px.** *(his, 23 Dec, said about the trade page; used everywhere from now on)*
- **Two weights:** 400 for reading, 600 for headings, names and answers.
- **The default lettering is the game's own, Fontin SmallCaps, everywhere,** like the trade site. He picked it from pictures on
  17 Dec. *(his)*
- **Small capitals are slow to read in long stretches,** so keep explanations to a line or two and put the rest in a tip.
- **Never set a font by name.** Use `--ui-font`, `--ec-display` or `--game-font`: Settings › Looks › Font offers four, and every screen
  must hold up in all of them.
- **Numbers that line up in a column** get `font-variant-numeric: tabular-nums`.
- **Longer explanations stop at about 70 characters a line.**

## Layout

- **Gaps come from the scale:** 4, 8, 12, 16, 24, 32 (`--s-1` to `--s-6`). Small inside a group, big between groups. That
  difference is what shows which things belong together.
- **A page longer than about two screens, or with more than four sections, uses the side list.** *(his)*
- **Lines and space before boxes.** Rows in a list get a line or a gap between them, not a card each.
- **In a price window the sellers' prices come right under the answer,** before stats, gear and extras, and no number is shown twice. *(his, 27 Dec: "too long now with all the
  stuff we've added. I have to often scroll down to see the prices of items")*
- **Keep his place.** Going away and coming back, or data refreshing, never moves the scroll or shuffles what he was reading. *(his)*
- **Nothing jumps when it arrives.** Prices and pictures get their space reserved.
- **Windows over the game stay small** and never cover what he's reading there. *(his)*

## Elevation & Depth

Depth comes from the surface colours: `--bg`, then `--panel`, then `--raised`. Only things that really float have a shadow: windows
over the game, menus, tips and dialogs. Cards on a page have a line and no shadow. No glows and no frosted glass.

## Shapes

| Variable | Size | For |
| --- | --- | --- |
| `--r-sm` | 4px | Tags, item pictures, small chips |
| `--r-md` | 6px | Buttons, fields, tips |
| `--r-lg` | 10px | Cards and windows |
| `--r-pill` | 999px | Switches, count badges |

Something rounded inside something rounded has the smaller corner.

## Motion

From Emil Kowalski's skills (`.claude/skills`). The question is never "could this move" but "how many times a day will he see it".

- **Opened with a key: no animation.** F2, Ctrl+D, F6, Ctrl+K and the rest are there at once.
- **Comes up by itself over the game: a short fade** (`pop-in`), so it doesn't startle.
- **Changing page: one 0.1s fade for the page.** Cards never arrive one after another.
- **Buttons sink a little when pressed** (`scale(.97)`). Switches slide.
- **Hover changes colour only.** Rows and pictures don't grow, lift or slide.
- **Prices don't count up, charts don't draw themselves in.** He is waiting for that number.
- **Tips wait a third of a second, then the next one is instant.** Use `HoverTip.tsx`, not `title`: tips stay on the screen. *(his)*
- **Times:** press `--t-press`, hover `--t-hover`, opening `--t-open`. Nothing over 0.25s. Curves are `--ease` and `--spring`, never `ease-in`.
- **Move with `transform` and `opacity`,** not `left`, `top`, `width` or `height`. A progress bar's width is the exception.
- **"Less motion" in Windows turns it all off.** `eclipse.css` does that for everything; don't work around it.

## Components

- **A choice that's switched on** (`button.picked`): gold outline, never solid gold.
- **Main button** (`button.primary`): gold, and **one per screen**. *(his)* Everything else is a plain button or a link.
- **Buttons say what happens:** "Buy on trade site", not "Go". The result is said in the same words.
- **Card** (`.card`): a heading and one job. **No boxes in boxes, and no text in the rounded corner** *(his, 25 Dec: "gold is too far, like in the top of the corner of the rounding, and
  there's like rounding within rounding")*: inside a card use `.card.plain`, a line or a gap. *(his)*
- **Item row:** picture, name in its rarity colour, what it's for, price, and one action, in that order.
- **Gems are pictures with their names,** not "a wall of text". *(his)*
- **"What do I put in?" is one view, all open:** a gem to a line, whose it is under the skill's name, sockets that open later marked. Never only behind row arrows. *(his, 26 Dec: "needs to be easy")*
- **League mechanics use their own icons** (`MechArt`). *(his)*
- **Rolls on trade listings always show their range.** *(his, 25 Dec)*
- **Trade links use Instant Buyout.** *(his)*
- **Docked websites look exactly like the real website.** *(his)*
- **A name never shares one narrow line with everything else.** In a list with columns: small slot or kind on top, name under it, facts
  on the right. *(his, 25 Dec: the gear list ran into the next column)*
- **Every list has four states:** loading, empty (says what to do next), error (says what went wrong and what still works), full.
- **Every control has hover, pressed, keyboard focus and switched-off looks.** The focus ring stays.

## Words

- **Plain words everywhere.** *(his)* The game's own terms are fine; ours aren't. No "sync", "parse", "payload", "cache".
- **A wishlist row with its trade tab open is lit** (26 Dec: "if we have a tab open, we should know that we already have a tab open for that item"): soft for any open tab, stronger for the one you're on.
- **The short version is on the page, the long one in a tip.**
- **Say what's uncertain.** "About 8 div, from 3 listings" beats "8 div".

## Do's and Don'ts

**Do**
- Start from an existing page that does something similar, and reuse its classes.
- Check it at the smallest window size, in PoE 1 and PoE 2, and with the longest item name.
- Run `break-ui` on a new screen, `review-animations` on new motion, and `node tools/design_check.mjs` before and after.

**Don't**
- Add a text size, corner, grey or shadow that isn't here. If one is really needed, change this file first.
- Put a coloured stripe down the side of a card. The gold bar is for the menu.
- Use gradient text, emoji as icons, or an all-capitals label above every heading.
- Interrupt play: no window over the game takes the keyboard unless he opened it.
