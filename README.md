# GlyphMotion Studio

A browser-based typography and logo editor. Type a word, turn it into real vector outlines,
then reshape the letters with pen, anchor and Bézier tools, boolean operations, layers,
alignment and snapping. Export transparent PNG or editable SVG. Works on desktop and Android Chrome.

No build step, no server, no accounts and no paid services: open `index.html` through any static
web server (for example `python3 -m http.server`) and it runs. Paper.js 0.12.18 (MIT) and Clipper 6.4.2
(Boost licence, used for offset path / outline stroke / knife) load from jsDelivr with integrity hashes;
everything else ships with the app. Projects are saved in the browser
and can be downloaded as `.gms` files.

## Features

| Area | What works |
|---|---|
| Text | Live text in 8 OFL families with weight, size, letter spacing, line height and alignment; every glyph is the font's real outline |
| Outlines | Convert to outlines (Ctrl/⌘+Shift+O): every letter becomes an independent compound path |
| Selection | Select (V): move, 8-handle resize (Shift = proportional, Alt = from centre), rotate (Shift = 15°), Alt-drag duplicate, marquee, double-click to enter groups |
| Paths | Direct selection (A): drag anchors and Bézier handles, smooth/corner, add point (double-click curve), delete point, close path |
| Drawing | Pen (P), Rectangle (M), Ellipse (L), Polygon (Y), Star (S), Line (\\); Shift constrains, Alt draws from centre |
| Booleans | Unite, Subtract (bottom minus front), Intersect, Exclude, Divide, including live text |
| Advanced paths | Shape builder (drag to merge regions, Alt to delete), Knife, Scissors, Offset path, Outline stroke, Round corners (all or selected points, true arcs), Text on path (editable guide) |
| Shapes | Rectangle, Ellipse, Polygon, Star, Line, Pen |
| Gradients & effects | Linear and radial gradients with a stop editor and on-canvas handles; drop shadow, layer blur, 16 blend modes, opacity; all exported as real SVG gradients and filters |
| Software shell | Menu bar (File, Edit, Object, Type, Effect, View, Help), command palette (Ctrl/⌘+K), rulers with draggable guides, status bar, grouped tool flyouts |
| Mobile | Two-finger tap = undo, three-finger tap = redo, long-press tool groups, command search sheet, bottom-sheet inspector |
| Organise | Layers with nesting, hide, lock, rename; group/ungroup; arrange; flip; align and distribute; smart guides and snapping |
| Style | Fill and stroke colour, stroke width, dashes, corner style, opacity, brand swatches |
| History | Undo/redo of every action (100 steps) |
| View | Zoom/pan with wheel, Ctrl/⌘+wheel, trackpad pinch, Space-drag; on touch, two fingers pan and pinch |
| Files | Autosave, named projects in the browser, `.gms` project files, SVG import, PNG (1×/2×/4×, transparent) and SVG export, copy SVG |
| Examples | Editable RAIN (i dot becomes a cloud), EYE, FLY and hidden-number "eight" logos |

## Structure

```
index.html            app shell
css/app.css           all styling (light and dark)
js/main.js            app controller: tools, shortcuts, menus, dialogs, files, mobile sheet
js/core/editor.js     scene, selection, group scope, overlay drawing
js/core/history.js    undo/redo snapshots
js/core/fonts.js      font library, font packs + text layout with kerning
js/core/text.js       live text objects, convert to outlines
js/core/ops.js        booleans, align, distribute, group, arrange, flip, duplicate, point ops
js/core/snap.js       smart guides + ruler guides
js/core/effects.js    gradients, drop shadow / blur rendering and SVG filter export
js/core/vector.js     corner radius, offset path, outline stroke, knife, divide / shape-builder regions
js/core/input.js      mouse, touch gestures, wheel, keyboard
js/core/storage.js    autosave, projects, project files
js/core/export.js     SVG/PNG export and saving
js/tools/*.js         select, direct selection, pen, shapes, text, hand, knife, scissors, shape builder
js/ui/*.js            panel, layers, icons, menus/dialogs/toast, command registry (menu bar + palette)
js/demos/demos.js     example logos built from real outlines and booleans
fonts/*.json          font packs: real glyph outlines of SIL OFL fonts (see fonts/LICENSES.txt)
tools/build-fonts.mjs rebuilds the font packs from the font files with opentype.js
```

Each tool is a small object with `down / move / up / hover / dbl`; new tools, panels or premium
features plug in without touching the core.

## Licences

- Paper.js (runtime) and opentype.js (font-pack builder only): MIT. Clipper (runtime): Boost Software License.
- Fonts (Poppins, Inter, Montserrat, Space Grotesk, Fraunces, DM Serif Display, Bebas Neue, Pacifico):
  SIL Open Font License 1.1, see `fonts/LICENSES.txt`. Logos made with them can be used commercially.

## Going live and selling Pro (Termux)

1. `pkg install -y unzip` then unzip this folder in Termux and `cd` into it.
2. `bash deploy.sh` installs git, gh and Node, creates your licence signing key, asks for your prices,
   Binance / Easypaisa / NayaPay / SadaPay details and contact, logs you in to GitHub, creates the repo
   and turns on GitHub Pages. Your app is live at `https://<your-github-name>.github.io/glyphmotion-studio/`.
3. When someone pays and sends their email + transaction ID, check the payment in your own app, then run
   `node tools/keygen.mjs issue their@email.com` and send them the key.
4. After any change, run `bash deploy.sh` again. `bash deploy.sh --setup` changes prices or payment details.

Back up `~/.glyphmotion/license-private.pem` somewhere safe and never share or upload it: whoever holds it
can create licence keys. While `publicKeyJwk` in `js/config.js` is `null`, the app runs as a developer
preview with all Pro features unlocked.

Free: text, shapes, pen, Bézier editing, booleans, round corners, outline stroke, layers, 1×/2× PNG, SVG, 3 saved projects.
Pro: gradients, shadows/blur/blend modes, shape builder, knife, offset path, divide, text on path, 4× PNG, unlimited projects.
