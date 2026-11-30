# Sticker sheets and printing

Image Express can fill a sheet of paper with copies of your stickers, add cut
lines, and send the result straight to a printer — or export it as PDF, PNG, and
a vector cut file. The same dialog doubles as the app's **Print** command.

| Open it from | What you get |
|---|---|
| **Export → Sticker sheet…** | A 3 × 4 grid with cut marks, ready to tune |
| **Export → Print…** or **Ctrl/Cmd + P** | The page, once, fitted to the paper, no cut lines |
| **Fabrication → Sticker Sheet** (left rail, right-click) | Same as Export → Sticker sheet |

This is a port of the Photoshop *Sticker Sheet Grid Generator* script. Every
option the script offered is here, the layout rules are the same, and a layout
you used in Photoshop produces the same sheet in Image Express.

## What becomes a sticker

- **Objects are selected:** each selected object is its own sticker. Select one
  to repeat it; select several to mix them on the sheet. A group counts as one
  sticker.
- **Nothing is selected:** the whole artboard is the sticker.
- **Print:** always the whole artboard, exactly as designed.

Stickers are trimmed to their visible pixels, the way Photoshop measures a
layer, so "space from image to cut line" is measured from the artwork rather
than from an object's bounding box. Print mode does not trim — the page keeps
the margins you designed.

Your design is not changed. The sheet is produced on the side and goes to the
printer or to a file.

## The options

**Page.** Letter, A4, Legal, Tabloid, A3, A5, 4 × 6, 5 × 7, the current artboard
size, or any custom width and height. **PPI** sets the output resolution (300 by
default). **Swap W/H** turns the page to landscape. Background is white or
transparent.

**Grid.** Type columns and rows, or let the app choose:

- **Auto: biggest stickers** — enter how many copies you want; the grid that
  makes the smallest sticker as large as possible is chosen.
- **Auto: most stickers at current size** — packs as many as fit without
  scaling, and turns on "don't enlarge" so they stay at that size.

**Margins & spacing.** Page margin and the gap between stickers, in inches,
millimetres, or pixels. Switching units converts the values you have typed.

**Cut lines.**

| Shape | Result |
|---|---|
| **Grid** | Straight cuts across the page, for a guillotine or ruler and knife. Tiles hug the sticker and the block is centred, so every cut is the same distance from the artwork. With a gap of 0 neighbouring stickers share one cut. |
| **Box** | A rectangle around each sticker at the chosen spacing. |
| **Contour** | An outline that follows the sticker's shape at the chosen spacing, with interior holes ignored. |

Grid and Box can be drawn as **corner and crossing marks** (L at corners, T on
edges, + at crossings, plus start ticks in the margin) or as **full lines**.
Marks are always solid; full lines and contours can be dashed, dotted, or solid.
Set the line width in points and pick a grey, black, or magenta — magenta is the
usual registration colour for print-and-cut plotters.

A **negative spacing** pulls the cut line inside the artwork, so the image bleeds
past the cut.

**Options.** Auto-rotate stickers 90° when that makes them bigger; never enlarge
past 100 %; use one scale for all stickers so they keep their relative sizes;
and order mixed stickers by cycling (1, 2, 3, 1, 2, 3…) or grouping copies
(1, 1, 2, 2, 3, 3…).

Paper, spacing, and cut-line settings are remembered on the device for the next
job, separately for Sticker sheet and Print. The grid is not, because it depends
on the stickers picked each time.

## Outputs

| Button | What it produces |
|---|---|
| **Print** | Opens the system print dialog with the sheet at its exact physical size. |
| **PDF** | One page at the true paper size. The artwork is a raster layer; the cut lines are real vector strokes on top. |
| **PNG** | The full sheet at page size × PPI. |
| **Cut lines (SVG)** | The cut lines only, sized in inches with a pixel `viewBox`, for a cutter or plotter to lay over the printed sheet. |

### Printing at true size

The sheet is built for the paper size you chose. In the print dialog:

1. choose the **same paper size**,
2. set margins to **None**,
3. set scale to **100 %** (not "Fit to page").

Most desktop printers cannot print to the very edge of the paper. Keep the page
margin at 0.25 in (6 mm) or more unless your printer supports borderless
printing, or the outer cut marks may be clipped.

## The live preview and its warnings

The preview is the real sheet drawn by the same code that produces the output,
only smaller. Under it, the summary reports the grid, cell size, sticker size
and scale, page coverage, and cut-line settings, and warns when:

- a gap above 0 will give two cuts per gap in Grid mode;
- stickers differ in size, so Grid spacing is exact only for the largest (Box
  gives exact spacing on every sticker);
- a sticker is enlarged beyond the pixels captured for it and may print soft;
- more stickers were selected than the grid has cells.

## How it works

Everything runs locally in the browser; nothing is uploaded.

| Module | Role |
|---|---|
| `src/components/Editor/stickerSheetCapture.ts` | Renders each selected object (or the artboard) to a transparent PNG above 1:1 and trims it to its visible pixels. |
| `src/features/fabrication/stickerSheet/domain/stickerSheetLayout.ts` | The layout math ported from the script: fit and rotate rule, tight tiling for grid cuts, mark construction, cut paths, and the two Auto searches. Pure functions. |
| `…/domain/stickerContour.ts` | Contour outlines from a signed distance field, extracted with marching squares, so the line is smooth and sits at an exact distance from the artwork. |
| `…/domain/stickerSheetRender.ts` | Draws stickers and cut lines to a canvas and builds the cut SVG. The preview and every output use it. |
| `…/application/stickerSheetOutput.ts` | Print, PDF (jsPDF, vector cut lines), PNG, and SVG. |
| `…/ui/StickerSheetModal.tsx` | The dialog: controls, live preview, summary. |
| `src/lib/print/printImagePages.ts` | The app-wide print service. |

### The print service

`printImagePages(pages, { title })` prints page images at an exact physical size
through the system print dialog. It lays the pages out in a hidden same-origin
iframe with a per-job `@page { size; margin: 0 }` rule and calls `print()` on
that frame, so the editor chrome never needs print CSS and never reaches the
paper. It is not tied to stickers: anything that can render a page to an image
can print through it.

Ctrl/Cmd + P is intercepted in the editor (`usePrintShortcut`) because the
browser's own print would print the application window instead of the design.

## Limits

- The largest sheet is 48 megapixels: A3 at 400 PPI fits, A3 at 600 PPI does
  not. Lower the PPI for larger paper.
- Artwork is printed in the browser's RGB. There is no CMYK conversion or ICC
  profile; let the printer driver manage colour.
- One sheet per job. For several identical sheets, set the copy count in the
  print dialog.
- The print dialog is the operating system's. Printer choice, paper tray, and
  borderless mode are set there, not in the app.
