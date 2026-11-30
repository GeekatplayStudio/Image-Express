/**
 * The text summary under the preview: what the current settings will produce,
 * plus the warnings the Photoshop script raised. Returns i18n keys rather than
 * strings so the domain stays free of UI concerns.
 */

import { drawsMarks } from './stickerSheetLayout';
import type { StickerLayout, StickerLayoutParams, StickerSource, StickerUnit } from './stickerSheetTypes';

export type SummaryLine = { key: string; vars?: Record<string, string | number>; warn?: boolean };

const percent = (scale: number) => Math.round(scale * 100);

/** Physical length for display. Pixel users still read sizes in inches. */
export function formatLength(px: number, unit: StickerUnit, ppi: number): string {
    const inches = px / ppi;
    return unit === 'mm' ? (inches * 25.4).toFixed(1) : inches.toFixed(2);
}

export const displayUnit = (unit: StickerUnit) => (unit === 'mm' ? 'mm' : 'in');

export function describeLayout(
    L: StickerLayout,
    p: StickerLayoutParams,
    stickers: StickerSource[],
    unit: StickerUnit,
    ppi: number,
    cutWidthPt: number,
): SummaryLine[] {
    if (!L.ok) return [{ key: L.error, warn: true }];
    const len = (px: number) => formatLength(px, unit, ppi);
    const unitLabel = displayUnit(unit);
    const lines: SummaryLine[] = [
        { key: 'stickerSheet.info.grid', vars: { cols: L.cols, rows: L.rows, total: L.total } },
        { key: 'stickerSheet.info.cell', vars: { w: len(L.cellW), h: len(L.cellH), unit: unitLabel } },
    ];

    if (stickers.length === 1) {
        lines.push({
            key: L.plans[0].rotate ? 'stickerSheet.info.stickerRotated' : 'stickerSheet.info.sticker',
            vars: { w: len(L.sizes[0][0]), h: len(L.sizes[0][1]), unit: unitLabel, pct: percent(L.plans[0].scale) },
        });
    } else if (L.maxScale - L.minScale > 0.005) {
        lines.push({ key: 'stickerSheet.info.scaleRange', vars: { min: percent(L.minScale), max: percent(L.maxScale) } });
    } else {
        lines.push({ key: 'stickerSheet.info.scale', vars: { pct: percent(L.minScale) } });
    }
    lines.push({ key: 'stickerSheet.info.coverage', vars: { pct: Math.round(L.usedPct) } });

    if (p.cutLines) {
        lines.push({
            key: drawsMarks(p) ? 'stickerSheet.info.cutMarks' : 'stickerSheet.info.cut',
            vars: { offset: len(p.cutOffsetPx), unit: unitLabel, width: cutWidthPt },
        });
        if (p.cutShape === 'grid' && L.gapPx > 0.5) lines.push({ key: 'stickerSheet.warn.doubleCut', warn: true });
        if (p.cutShape === 'grid' && L.mixedSizes) lines.push({ key: 'stickerSheet.warn.mixed', warn: true });
    }

    // A sticker enlarged beyond the pixels that were captured for it will look soft.
    const soft = stickers.some((sticker, i) => L.plans[i].scale > sticker.detail * 1.001);
    if (soft) lines.push({ key: 'stickerSheet.warn.soft', warn: true });
    if (stickers.length > L.total) {
        lines.push({ key: 'stickerSheet.warn.leftOut', vars: { total: L.total, count: stickers.length }, warn: true });
    }
    return lines;
}
