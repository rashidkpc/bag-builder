# Development

Bag Builder is a static React + TypeScript + Vite app. User-facing instructions live in
the app; this file covers local development, deployment, architecture and pattern
generation.

## Running

```bash
npm install
npm run dev       # binds 0.0.0.0; prints localhost + LAN/tailnet URLs
npm run build     # type-check + production build
npm test          # unit + render smoke tests
```

The dev server listens on all interfaces (`0.0.0.0`) and prints every non-internal IPv4
address it can be reached on (for example `http://192.168.88.27:5173/`), so it is
reachable from a phone or another machine on the same network.

## Deploying

The app is a static Vite build. A push to `main` runs the GitHub Actions workflow in
`.github/workflows/deploy.yml`, builds with the `/bag-builder/` base path and publishes
`dist` to GitHub Pages:

https://rashidkpc.github.io/bag-builder/

Run `npm run build:pages` locally to reproduce the Pages build. Project data and the
source photo stay in the browser (localStorage/IndexedDB), and PDF export happens
client-side; there is no backend.

## Architecture

React 19 + TypeScript + Vite, Zustand for state, and `idb-keyval` for the image blob
(localStorage holds the rest). Geometry lives in `src/geometry` and is unit-tested.

```text
src/
  geometry/   polygon + panel math (pixel-space and mm)
  lib/        image loading, persistence, formatting
  store/      project state
  components/ TraceStage (colours), Bag body editor / hardware controls, PatternPage,
              AssemblyPage
```

## Geometry and model

The bag is a constant-thickness prism. The drawn polygon is the cross-section (the side
panels); the lateral surface unrolls into the gusset. Volume is derived from the side
profile and thickness (`1 L = 1,000,000 mm³`).

For a frame bag the lateral surface is a padded perimeter strip (outer strip + foam +
inner strip). The photo-side panel is split by the zipper feature, parallel to the
topmost edge at a user-adjustable inset (default 25.4 mm). The fabric seam lines sit at
the edges of the visible zipper, one visible-width apart, so the upper strip, zipper and
lower panel assemble back to the original panel outline. The tape stops a fabric tab
short of each end (15 mm finished by default); the tab is cut 35 mm × the tape width to
include 10 mm seam allowance at each short end, while the preview shows the visible
width.

For a top tube bag the side panels stay whole. The perimeter is split into a zipper arc
and a bottom arc. The zipper arc is twice the bag width (two half-width zip-panel strips)
and the bottom arc is one full-width bottom panel. The two arcs are joined at the ends of
the zipper run. The zipper sits at the middle of the zip panel; its ends are caught in
those transverse seams.

Zipper preview width is `tape width - 2 × 10 mm`, so a 33.3 mm tape shows as 13.3 mm
after the standard seam allowance. Straight edges only, in this version.

## Pattern generation

Pattern documents are built from `src/pattern/buildPattern.ts` for frame bags and
`src/pattern/buildTopTubePattern.ts` for top tube bags.

- Each piece has a finished seam outline and a cut outline with the 10 mm seam allowance.
- Pattern cards show the cut outline, dashed seam line, shaded seam allowance, notches,
  matching IDs, a scale bar and overall cut width/height.
- Hardware positions are short dashed marks at the attachment points on both side
  panels, pointing toward the bag centre and one seam allowance long. IDs are
  feature-specific (`V1`, `L1`, `Z1`, `G1`, `S1`, `H1`); corner notches use `C1`, `C2`
  and are drawn as V-shaped cuts so they are not confused with lace-tab marks.
- Far-side pieces are mirror-reversed horizontally so they can be cut with the fabric
  right side up. The **Mirror splits to far side** toggle repeats outline-to-outline
  split seams on the far-side panel while keeping the zipper on the camera side.
- The perimeter strip piece is cut twice: once for the outer strip and once for the
  inner lining. The bill of materials lists the 3.2 mm foam padding, cut 10 mm narrower
  than the bag depth so it sits 5 mm clear of each long edge.
- The frame bag strip includes 50 mm of excess beyond the seam allowance at each end,
  marked with cross-hatching. The hydration-port join adds a 10 mm overlap.
- Zipper end tabs are cut pieces, one pattern cut twice. Each tab is 35 mm × the tape
  width including seam allowance, with a finished size of 15 mm × the tape width. The
  long edges are flush with the tape; only the short ends get seam allowance.
- The assembly tutorial is generated from the current bag and pattern data, so optional
  steps disappear when the bag has no garage, splits or hardware.

## PDF and SVG export

Choose **A4**, **US Letter**, **A1** or **A0** beside the mirror toggle and click
**Download PDF**. Pages are laid out at 100% actual size with a 10 mm printer-safe
margin. A4 and Letter pages are tiled automatically; each piece chooses portrait or
landscape, whichever needs fewer pages, and large pieces are split with a 10 mm overlap.
A0 and A1 export on landscape sheets, pack pieces into each sheet as efficiently as
possible and keep each sheet to a single fabric colour. Oversized pieces such as the
perimeter strip are still tiled across sheets. Oversized pieces split into parts include
a 10 mm overlap band, marked with cross-hatching and an **OVERLAP** label. Tiled pages
include overlap guides, page/tile labels and corner alignment marks. Solid lines are cut
lines and dashed lines are seam lines.

SVG export has optional annotations for piece IDs, notch and hardware labels and seam
lines, plus a rotation-optimization option for projector-friendly layouts. Rotation
optimization does not preserve grain or weave direction.

## Persistence

Projects, colours and dimensions are saved in the browser. The source photo is stored as
a blob in IndexedDB; the rest lives in localStorage. The sidebar's **Export backup** and
**Import backup** links save and restore the full design as JSON, including the reference
line, outline, features, colours, dimensions and source photo.

## Related apps and projection

[Pattern Projector](https://www.patternprojector.com/) is a separate app for projector
calibration and pattern projection. Bag Builder's A0/A1 export options are mainly intended
for projector use rather than home printing. Source is at
[Pattern-Projector/pattern-projector](https://github.com/Pattern-Projector/pattern-projector);
the offline Android fork is at
[rashidkpc/pattern-projector-apk](https://github.com/rashidkpc/pattern-projector-apk).

## Roadmap

- Pattern sheet nesting and SVG export refinements.
- Optional variable thickness per edge and curved edges.
- Optional perspective rectification for non-perpendicular photos.
