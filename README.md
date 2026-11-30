# Frame Bag Generator

Turn a side-on photo of a bicycle into real-world dimensions for a custom frame bag.

Upload a photo, trace the bag's side profile, and calibrate from one measured edge.
The bag body editor reports **bag volume (L)**. Area, perimeter and seam-length totals are
intentionally not shown.

The photo-side panel is split by a zipper line that you add from the hardware controls. It
starts 1 in (25.4 mm) below the top edge, parallel to it. Open its editor to drag the
line up or down, type a new inset, or change the zipper's tape width. The tape stops
short of each panel edge, leaving a small fabric tab at each end (15 mm by default, same
width as the tape). A standard 10 mm (about 3/8 in) seam allowance is hidden on each
side, so a #8 YKK Vislon (33.3 mm) previews at about 13.3 mm wide. The zipper is on the
camera-facing side — photograph the other side of the bike to calculate it there.

The sidebar panel opens as the **Bag body** editor after a photo is uploaded. The guided
trace, measurement and Done steps live inside that editor, so there is no separate
onboarding section. Outline points can only be added, inserted, moved or deleted while the
editor is open. Once there are enough points, supply the **Dimensions** section (reference
edge, measured length and bag thickness), then click **Confirm measurements**. The
section collapses to a summary and the editor's **Done** button becomes available. Done
stays disabled until the measurements are confirmed. The body editor also lists each segment's
length in mm (or pixels before calibration) plus its absolute angle and its signed turn
from the previous line. After Done, the panel switches to the hardware controls. The
**Bag body** appears as the first item in the feature list, just like any other feature;
use its pencil button to reopen its editor when you need to change dimensions or the
outline.

Additional **features** can be added from the hardware controls. Every bag needs a
**zipper** and a **hydration port**; velcro and lace-on tabs are the attachment
mechanisms, and the pattern screen warns when neither is present:

- **Zipper** — add it from the hardware controls; it starts 1 in below the topmost edge and
  stays parallel. Open its editor to drag the line up or down, type the inset, set the
  tape width, or set the fabric tab at each end. The preview subtracts the standard 10 mm
  seam allowance on each side; the line is locked at other times.
- **Zipper garage** — click two points on the bag outline; the line between them is
  the panel's free edge. Its editor reports the free-edge length and its absolute angle to
  horizontal; the feature row shows the same angle.
- **Split piece** — click two points on the edge of one piece (the outer outline or an
  internal seam such as the zipper line); the line cuts that piece into two pattern
  pieces. It cannot cross the zipper or another seam when drawn. Its editor reports the
  split length and its absolute angle to horizontal; the feature row shows the same angle.
  The smaller side takes a new colour by default. If a zipper is added or moved later across an existing split,
  the split survives and is subdivided at the zipper; every resulting piece can be
  coloured separately on the bag preview.
- **Velcro strap** — click one point on the outline to place a strap sewn onto the
  body panel at the marked edge. Width is configurable **per strap**
  (default **2 in / 50.8 mm**). The exposed length is **150 mm**, enough to wrap a
  tube of at least 34.9 mm diameter with overlap; trim it to the final length.
- **Lace-on tabs** — select an edge; it gets evenly spaced **1 in (25.4 mm)** webbing
  tabs by default, with the width configurable per feature. Spacing targets
  **75 mm centre-to-centre** with **1/2 in** clear at each end, and the actual
  count/spacing is fitted to the edge. Each tab is cut **50 mm long**, folded in half
  to a **25 mm loop**; the **10 mm seam allowance** leaves a **15 mm loop** for the
  lace. The BOM lists the total webbing as 50 mm per tab. Edges that already have
  velcro or another lace-on can't be used.
- **Hydration port** — click one point on the outline where the two ends of the perimeter
  strip meet. Only one is allowed. The pattern adds **10 mm** to the strip so the ends
  overlap at that join; the port is marked on the strip and side panels. The strip ends
  stay open during strip construction and are joined while sewing the zipper-side seam.

The zipper, velcro, lace-on and hydration port use real dimensions, so they need the
outline calibrated and the measurements confirmed first. Features are drawn on the bag
preview in the photo and are saved with the project.

The sidebar panel switches between the **Bag body** editor and the hardware controls. When
you add a feature, the editor stays open so you can fine-tune it; use the pencil button in the list
to reopen an editor later. The bag body editor covers the outline, guided steps and
dimensions (dimensions can only be changed there); feature editors hold the item's
controls — zipper inset and width, velcro width, and a move/re-place action. Use the × in
the list to remove a feature.

In the on-bike preview, click any piece — the side panel, upper strip, zipper, a split
piece, or another feature — to open a colour picker for it. For lace-on tabs, the lace
cord and the webbing tabs can be coloured separately: click the lace or a tab to choose
which one the colour picker edits. Click an empty part of the photo or press Escape to
dismiss the picker. Colours are saved with the project.

## Pattern pieces

Use **Get the Pattern** in the sidebar to open a separate page with the flat, sewable
pieces. Each piece card shows:

- the cut outline, dashed seam line and shaded 10 mm seam allowance
- notches and matching IDs, and a scale bar
- overall cut width and height in the piece drawing
- placement and feature-mark tables for the hardware and seam junctions

Velcro straps, lace-on tabs and the zipper are not cut pattern pieces. The zipper's
fabric end tabs are cut pieces: one **Zipper end fabric** pattern, cut twice. Each tab is
**35 mm × the tape width** including seam allowance, with a finished size of
**15 mm × the tape width**. The long edges are cut flush with the tape (no seam allowance
there); only the two short ends get seam allowance. Sew the tab and tape with good sides
together, turn the tab right side out and topstitch. They and the purchased items
are listed in the bill of materials. Hardware positions are shown as short dashed marks
at the attachment points on both side panels, pointing toward the bag centre and one seam
allowance long, identified by feature-specific IDs (`V1`, `L1`, `Z1`, `G1`, `S1`, `H1`).
Corner notches use `C1`, `C2`, and so on, and are drawn as V-shaped cuts so they are not
confused with lace-tab marks. The legend explains the mark colours; the piece card's
placement table carries the full width/tab details.
Velcro straps and lace tabs are fitted to **both** side panels, and the BOM quantities
include both sides. Lace spacing is stated **centre-to-centre**.

The strip carries matching marks on both long edges for corner notches, split ends,
zipper ends, garage endpoints, velcro and lace placements. Far-side pieces are
mirror-reversed horizontally so they can be cut with the fabric right side up. The
**Mirror splits to far side** toggle repeats outline-to-outline split seams on the
far-side panel while keeping the zipper on the camera side.

The perimeter strip is padded. The pattern includes one **perimeter strip** piece cut
**twice**: once for the outer strip and once for the inner. The inner strip can be a
different fabric; it acts as a lining. The bill of materials lists the **3.2 mm foam
padding**. The padding is cut **10 mm narrower than the bag depth**, so it sits 5 mm
clear of each long edge. The inner and outer strips must be continuous pieces, but the
padding may be several pieces. Sew the strips good sides together across one short end,
fold them apart so the bad sides face, then glue the padding between them and stitch
around the assembly with a smaller seam allowance. Leave the strip about **50 mm longer**
than the pattern; any unpadded tail is fine and is mostly trimmed at the hydration-port
join. Leave the other short end open for that join. After the bag is turned, trim the
excess seam allowance even and bind the inner panel seams with **edge binding**; the BOM
allows roughly twice the bag perimeter plus an overlap.

The Pattern page also links to an illustrated **Assembly tutorial**. It lists the
steps in sewing order, shows which pieces and hardware belong to each step, and
uses the same generated pattern data.

### PDF export

Choose **A4**, **US Letter**, **A1** or **A0** beside the mirror toggle and click
**Download PDF**. Pages are laid out at **100% actual size** with a **10 mm
printer-safe margin**. A4 and Letter pages are tiled automatically; each piece chooses
portrait or landscape, whichever needs fewer pages, and large pieces are split with a
**10 mm overlap**. A0 and A1 export on landscape sheets, pack the pieces into each sheet
as efficiently as possible and keep each sheet to a single fabric colour. Oversized
pieces such as the perimeter strip are still tiled across sheets. Tiled pages include
overlap guides, page/tile labels and corner alignment marks. Print with page scaling
switched off and check the scale bar on each page before cutting. Solid lines are cut
lines and dashed lines are seam lines.

## Assembly tutorial

Open **Assembly tutorial** in the top-right of the Pattern screen. The guide is built from
the current bag, so optional steps disappear when the bag has no garage, splits or
hardware. Each step shows the pieces and materials involved, the feature marks
(`V#`, `L#`, `H#`), written instructions and a piece/layer diagram. The opening
test-fit/cut and side-join steps stay greyscale; where a distinct new piece is added,
such as the garage, it is highlighted red. Hardware and marks keep their feature
colours.

The order is: test-fit the non-zipper side, cut the fabric pieces, sew and topstitch the
splits, assemble the zipper, install the zipper, add the garage, mark the hardware and strip checkpoints, attach the
velcro straps and lace tabs, build the padded strip with its short ends open, join the
zipper side and close the strip at the hydration port, join the far side to the assembled
camera side, turn the bag
right side out and test-fit it, then turn it back inside out to bind both inner panel
seams with edge binding.

For the test fit, trim the far-side paper pieces along the dashed seam line to remove the
**10 mm seam allowance**; the fabric pieces are still cut on the solid line with seam
allowance. If the perimeter strip will not fit your fabric in one piece, cut and sew
several sections and leave the strip about **50 mm longer** than the pattern so you have
room to trim the hydration-port overlap.

At the hydration-port join, start and finish at the port and leave the top-tube section
for last when possible. Trim the finishing end to about 20 mm: fold 10 mm under and
overlap the starting end by 10 mm. This puts the overlap at the head tube and helps keep
water out of the bag.

Assemble the zipper first: install the pull, close the zipper with the pull around
the middle and prepare the two **35 mm × tape-width** end tabs. Sew each tab to the tape
with good sides together, turn it right side out and topstitch. Then install the zipper,
topstitch both sides and compare the camera side with the far-side pattern.

For the zipper garage, turn under the free edge, sew the garage to the panel with a
smaller seam allowance and leave the free edge unsewn; the perimeter seam catches it
later.

For velcro, turn the hook side toward the frame and close it onto the loop side. That
keeps the rough hook side turned inward rather than exposed; any exposed loop side is
harmless to clothing.

## Running

```bash
npm install
npm run dev       # binds 0.0.0.0; prints localhost + LAN/tailnet URLs
npm run build     # type-check + production build
npm test          # unit + render smoke tests
```

The dev server listens on all interfaces (`0.0.0.0`) and, on startup, prints every
non-internal IPv4 address it can be reached on (e.g. `http://192.168.88.27:5173/`),
so it is reachable from your phone or another machine on the same network.

## Deploying

The app is a static Vite build. A push to `main` runs the GitHub Actions workflow in
`.github/workflows/deploy.yml`, builds with the `/bag-builder/` base path and publishes
`dist` to GitHub Pages:

https://rashidkpc.github.io/bag-builder/

Run `npm run build:pages` locally to reproduce the Pages build. Project data and the
photo stay in the browser (localStorage/IndexedDB), and PDF export happens client-side;
there is no backend.

## Workflow

1. **Upload** a photo shot square-on to the frame, from a few metres back, with the
   whole front triangle visible. (No perspective correction — the app assumes a
   near-orthographic, perpendicular shot.)
2. **Trace and size the body.** After the photo loads, the **Bag body** editor is open by
   default. Its guided block tracks the **three-point minimum** as you click. Once there
   are enough points, fill the **Dimensions** section: choose the reference edge, enter the
   clear *underside of the top tube* length in mm, and set the bag thickness (depth across
   the bike). Then click **Confirm measurements**. The section collapses to a summary and
   the editor's **Done** button becomes available; Done stays disabled until then. Click
   empty space to add a point; click an existing line to insert a point *into that line*.
   Drag a point to move it, right-click to delete. Points can only be added while the body
   editor is open; reopen it with the Bag body pencil. Dimensions can only be changed in
   the Bag body editor.
   Undo/redo with the canvas buttons or Ctrl/⌘+Z (Shift to redo). Undo covers every
   document edit — outline, calibration, thickness, features, widths and colours — and
   rapid edits to one control are grouped into a single step, as is each drag. Pan with
   space or middle-drag, zoom with the wheel.
3. **Add the required zipper and hydration port** from the hardware controls, then any
   optional features — a zipper
   garage (click two outline points), a split piece (click two points on one piece's
   edge or seam; the line cannot cross a seam), a velcro strap (click one point; width
   editable per strap), or lace-on tabs (select an edge). Escape cancels. The panel
   becomes the editor for that item, so you can adjust it immediately; click it on the
   bag preview to set its colour, and reopen any item later with its pencil button.
4. The **bag body editor** shows **bag volume** once the reference length and thickness
   are set. After confirming the measurements, **Get the Pattern** in the sidebar
   becomes available.
5. Open **Get the Pattern** to inspect the flat pieces, dimensions, notches, seam
   allowances and bill of materials. Choose A4 or US Letter and download the print-ready
   PDF; large pieces are tiled with overlap guides for taping.
6. Open **Assembly tutorial** in the top-right of the Pattern screen for the illustrated
   sewing order, piece/hardware lists and seam details.
7. Use the **Design / Simulate** toggle at the bottom-right of the photo pane:
   Design is the editable translucent overlay; Simulate renders the bag opaque with a
   bump-lit canvas-weave surface, rounded corners and a soft sewn-edge shadow. Click any
   piece or feature to open its colour picker in either mode.

## Model

Constant-thickness prism. The drawn polygon is the cross-section (the side panels);
the lateral surface unrolls into a padded perimeter strip (outer strip + foam + inner
strip). Volume is derived from the side profile and thickness (`1 L = 1,000,000 mm³`). The photo-side panel is split by the
zipper feature, parallel to the topmost edge at a user-adjustable inset (default
25.4 mm). The tape stops a fabric tab short of each end (15 mm finished by default); the
tab is cut 35 mm × the tape width to include 10 mm seam allowance at each short end,
while the preview shows the visible width. Zipper preview width is
`tape width - 2 × 10 mm`, so a 33.3 mm tape shows as 13.3 mm after the standard seam
allowance. Straight edges only, in this version.

## Tech

React 19 + TypeScript + Vite, Zustand for state, `idb-keyval` for the image blob
(localStorage holds the rest). Geometry lives in `src/geometry` and is unit-tested.

```
src/
  geometry/   polygon + panel math (pixel-space and mm)
  lib/        image loading, persistence, formatting
  store/      project state
  components/ TraceStage (colours), Bag body editor / hardware controls, PatternPage,
              AssemblyPage
```

## Roadmap

- Pattern sheet nesting and 1:1 SVG export.
- Optional variable thickness per edge and curved edges.
- Optional perspective rectification for non-perpendicular photos.
