/**
 * Sticker sheet / print layout — shared types and option tables.
 *
 * All layout math runs in page pixels (page inches × PPI), the same convention
 * the original Photoshop "Sticker Sheet Grid Generator" script used, so a
 * layout computed here matches what that script would have produced.
 */

/** One sticker to repeat across the sheet, captured from the canvas. */
export type StickerSource = {
    id: string;
    name: string;
    /** PNG with transparency. May be captured above 1:1 for sharper enlargement. */
    dataUrl: string;
    /** Size on the canvas, in canvas pixels. This is the sticker's "100%" size. */
    width: number;
    height: number;
    /** Captured pixels per canvas pixel (>= 1). Enlarging past this prints soft. */
    detail: number;
};

export type StickerSheetMode = 'stickers' | 'print';

export type StickerSize = { w: number; h: number };

export type CutShape = 'grid' | 'box' | 'contour';
export type CutDraw = 'marks' | 'lines';
export type CutStyle = 'dashed' | 'dotted' | 'solid';
export type StickerUnit = 'in' | 'mm' | 'px';
export type StickerOrder = 'cycle' | 'group';
export type SheetBackground = 'white' | 'transparent';

/** Everything the layout math needs, already converted to page pixels. */
export type StickerLayoutParams = {
    pageW: number;
    pageH: number;
    cols: number;
    rows: number;
    marginPx: number;
    gapPx: number;
    autoRotate: boolean;
    noEnlarge: boolean;
    uniform: boolean;
    groupIdentical: boolean;
    cutLines: boolean;
    cutShape: CutShape;
    cutMarks: boolean;
    cutMarkPx: number;
    cutOffsetPx: number;
    cutWidthPx: number;
};

export type StickerPlan = { scale: number; rotate: boolean };

export type StickerLayout = {
    ok: boolean;
    /** i18n key describing why the layout is invalid. Empty when ok. */
    error: string;
    pageW: number;
    pageH: number;
    cols: number;
    rows: number;
    marginPx: number;
    gapPx: number;
    cellW: number;
    cellH: number;
    total: number;
    inset: number;
    /** Final on-page [width, height] of each sticker. */
    sizes: Array<[number, number]>;
    plans: StickerPlan[];
    /** Centre of every column / row. */
    colX: number[];
    rowY: number[];
    /** Grid cut mode: tiles hug the sticker and the block is centred on the page. */
    tight: boolean;
    tileW: number;
    tileH: number;
    mixedSizes: boolean;
    minScale: number;
    maxScale: number;
    usedPct: number;
};

/** Horizontal segments are [x1, x2, y]; vertical segments are [y1, y2, x]. */
export type CutSegments = { h: Array<[number, number, number]>; v: Array<[number, number, number]> };

/** A polyline in page pixels, flattened as x0, y0, x1, y1, … */
export type CutPath = { points: number[]; closed: boolean };

/** The dialog state. Lengths are in `unit`; line width is always in points. */
export type StickerSheetSettings = {
    pagePreset: string;
    pageWidthIn: number;
    pageHeightIn: number;
    ppi: number;
    background: SheetBackground;
    cols: number;
    rows: number;
    copies: number;
    unit: StickerUnit;
    margin: number;
    gap: number;
    cutLines: boolean;
    cutShape: CutShape;
    cutDraw: CutDraw;
    markLength: number;
    cutOffset: number;
    cutWidthPt: number;
    cutColor: string;
    cutStyle: CutStyle;
    autoRotate: boolean;
    noEnlarge: boolean;
    uniform: boolean;
    order: StickerOrder;
};

export type PagePreset = { id: string; name: string; w: number; h: number };

export const PAGE_PRESETS: PagePreset[] = [
    { id: 'letter', name: 'Letter (8.5 × 11 in)', w: 8.5, h: 11 },
    { id: 'a4', name: 'A4 (210 × 297 mm)', w: 8.27, h: 11.69 },
    { id: 'legal', name: 'Legal (8.5 × 14 in)', w: 8.5, h: 14 },
    { id: 'tabloid', name: 'Tabloid (11 × 17 in)', w: 11, h: 17 },
    { id: 'a3', name: 'A3 (297 × 420 mm)', w: 11.69, h: 16.54 },
    { id: 'a5', name: 'A5 (148 × 210 mm)', w: 5.83, h: 8.27 },
    { id: '4x6', name: '4 × 6 in', w: 4, h: 6 },
    { id: '5x7', name: '5 × 7 in', w: 5, h: 7 },
];
export const PAGE_PRESET_ARTBOARD = 'artboard';
export const PAGE_PRESET_CUSTOM = 'custom';

export const CUT_COLORS: Array<{ id: string; labelKey: string; value: string }> = [
    { id: 'light', labelKey: 'stickerSheet.color.light', value: '#cdcdcd' },
    { id: 'medium', labelKey: 'stickerSheet.color.medium', value: '#aaaaaa' },
    { id: 'dark', labelKey: 'stickerSheet.color.dark', value: '#828282' },
    { id: 'black', labelKey: 'stickerSheet.color.black', value: '#000000' },
    { id: 'magenta', labelKey: 'stickerSheet.color.magenta', value: '#ff00ff' },
];

/** Dash pattern values are multiples of the line width. */
export const CUT_STYLES: Record<CutStyle, { dash: number[]; round: boolean }> = {
    dashed: { dash: [4, 2], round: false },
    dotted: { dash: [0, 2], round: true },
    solid: { dash: [], round: false },
};

/** Largest sheet we will rasterise. A3 at 400 PPI fits; A3 at 600 PPI does not. */
export const MAX_SHEET_PIXELS = 48_000_000;

export function defaultStickerSheetSettings(mode: StickerSheetMode, stickerCount: number): StickerSheetSettings {
    const print = mode === 'print';
    return {
        pagePreset: 'letter',
        pageWidthIn: 8.5,
        pageHeightIn: 11,
        ppi: 300,
        background: 'white',
        cols: print ? 1 : 3,
        rows: print ? 1 : 4,
        copies: print ? 1 : Math.max(stickerCount, 12),
        unit: 'in',
        margin: 0.25,
        gap: 0.125,
        cutLines: !print,
        cutShape: 'grid',
        cutDraw: 'marks',
        markLength: 0.15,
        cutOffset: 0.0625,
        cutWidthPt: 0.75,
        cutColor: '#cdcdcd',
        cutStyle: 'dashed',
        autoRotate: true,
        noEnlarge: false,
        uniform: false,
        order: 'cycle',
    };
}

const UNIT_PER_INCH: Record<Exclude<StickerUnit, 'px'>, number> = { in: 1, mm: 25.4 };

/** Convert a length in the dialog's unit to page pixels. */
export function unitToPx(value: number, unit: StickerUnit, ppi: number): number {
    return unit === 'px' ? value : (value / UNIT_PER_INCH[unit]) * ppi;
}

/** Convert a length between dialog units, rounded the way a person would type it. */
export function convertUnit(value: number, from: StickerUnit, to: StickerUnit, ppi: number): number {
    if (from === to || !Number.isFinite(value)) return value;
    const px = unitToPx(value, from, ppi);
    if (to === 'px') return Math.round(px);
    const out = (px / ppi) * UNIT_PER_INCH[to];
    const digits = to === 'in' ? 1000 : 100;
    return Math.round(out * digits) / digits;
}

/** Turn dialog settings into the pixel parameters the layout math consumes. */
export function settingsToLayoutParams(settings: StickerSheetSettings): StickerLayoutParams {
    const { ppi, unit } = settings;
    const valid = ppi > 0;
    return {
        pageW: valid ? Math.round(settings.pageWidthIn * ppi) : Number.NaN,
        pageH: valid ? Math.round(settings.pageHeightIn * ppi) : Number.NaN,
        cols: Math.trunc(settings.cols),
        rows: Math.trunc(settings.rows),
        marginPx: unitToPx(settings.margin, unit, ppi),
        gapPx: unitToPx(settings.gap, unit, ppi),
        autoRotate: settings.autoRotate,
        noEnlarge: settings.noEnlarge,
        uniform: settings.uniform,
        groupIdentical: settings.order === 'group',
        cutLines: settings.cutLines,
        cutShape: settings.cutShape,
        cutMarks: settings.cutDraw === 'marks',
        cutMarkPx: unitToPx(settings.markLength, unit, ppi),
        cutOffsetPx: unitToPx(settings.cutOffset, unit, ppi),
        cutWidthPx: (settings.cutWidthPt / 72) * ppi,
    };
}
