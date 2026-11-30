/**
 * Draws a sticker sheet — stickers and cut lines — onto a 2D canvas, and
 * builds the cut-line-only SVG. The preview and every output (print, PDF, PNG)
 * go through `drawStickerSheet`, so what the preview shows is what prints.
 */

import { buildCutPaths, stickerIndexFor, type StickerContours } from './stickerSheetLayout';
import {
    CUT_STYLES,
    type CutPath,
    type CutStyle,
    type SheetBackground,
    type StickerLayout,
    type StickerLayoutParams,
} from './stickerSheetTypes';

export type SheetAppearance = { background: SheetBackground; cutColor: string; cutStyle: CutStyle };

export type SheetAssets = {
    /** One decoded image per sticker, in sticker order. */
    images: CanvasImageSource[];
    /** Natural (canvas-pixel) size of each sticker. */
    sizes: Array<{ w: number; h: number }>;
    contours: StickerContours;
};

export type DrawOptions = {
    /** Output pixels per page pixel. 1 for full-resolution output, < 1 for the preview. */
    scale: number;
    stickers: boolean;
    cutLines: boolean;
    /** Keep hairlines visible in a small preview: minimum stroke in output pixels. */
    minLinePx?: number;
};

export function dashFor(style: CutStyle, solid: boolean, lineWidth: number): number[] {
    return solid ? [] : CUT_STYLES[style].dash.map((part) => part * lineWidth);
}

function strokeCutPaths(
    context: CanvasRenderingContext2D,
    paths: CutPath[],
    lineWidth: number,
    appearance: SheetAppearance,
    solid: boolean,
) {
    const round = !solid && CUT_STYLES[appearance.cutStyle].round;
    context.save();
    context.strokeStyle = appearance.cutColor;
    context.lineWidth = lineWidth;
    context.lineCap = round ? 'round' : 'butt';
    context.lineJoin = round ? 'round' : 'miter';
    context.setLineDash(dashFor(appearance.cutStyle, solid, lineWidth));
    for (const path of paths) {
        context.beginPath();
        context.moveTo(path.points[0], path.points[1]);
        for (let i = 2; i < path.points.length; i += 2) context.lineTo(path.points[i], path.points[i + 1]);
        if (path.closed) context.closePath();
        context.stroke();
    }
    context.restore();
}

export function drawStickerSheet(
    context: CanvasRenderingContext2D,
    L: StickerLayout,
    p: StickerLayoutParams,
    appearance: SheetAppearance,
    assets: SheetAssets,
    options: DrawOptions,
) {
    const k = options.scale;
    context.save();
    context.setTransform(k, 0, 0, k, 0, 0);
    context.clearRect(0, 0, L.pageW, L.pageH);
    if (options.stickers && appearance.background === 'white') {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, L.pageW, L.pageH);
    }
    if (!L.ok) {
        context.restore();
        return;
    }

    if (options.stickers) {
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        for (let idx = 0; idx < L.total; idx += 1) {
            const si = stickerIndexFor(idx, assets.images.length, L.total, p.groupIdentical);
            const image = assets.images[si];
            if (!image) continue;
            const plan = L.plans[si];
            const w = assets.sizes[si].w * plan.scale;
            const h = assets.sizes[si].h * plan.scale;
            context.save();
            context.translate(L.colX[idx % L.cols], L.rowY[Math.floor(idx / L.cols)]);
            if (plan.rotate) context.rotate(Math.PI / 2);
            context.drawImage(image, -w / 2, -h / 2, w, h);
            context.restore();
        }
    }

    if (options.cutLines && p.cutLines) {
        const { paths, solid } = buildCutPaths(L, p, assets.images.length, assets.contours);
        const lineWidth = Math.max(p.cutWidthPx, (options.minLinePx ?? 0) / k);
        strokeCutPaths(context, paths, lineWidth, appearance, solid);
    }
    context.restore();
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function pathData(path: CutPath): string {
    let d = `M${round2(path.points[0])} ${round2(path.points[1])}`;
    for (let i = 2; i < path.points.length; i += 2) d += `L${round2(path.points[i])} ${round2(path.points[i + 1])}`;
    return path.closed ? `${d}Z` : d;
}

const escapeXml = (value: string) => value.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * Cut lines only, as a physically-sized SVG (width/height in inches, viewBox in
 * page pixels) so a cutter or plotter imports it 1:1 over the printed sheet.
 */
export function buildCutSvg(
    L: StickerLayout,
    p: StickerLayoutParams,
    appearance: SheetAppearance,
    stickerCount: number,
    contours: StickerContours,
    ppi: number,
    title: string,
): string {
    const { paths, solid } = buildCutPaths(L, p, stickerCount, contours);
    const round = !solid && CUT_STYLES[appearance.cutStyle].round;
    const dash = dashFor(appearance.cutStyle, solid, p.cutWidthPx).map(round2);
    const attributes = [
        'fill="none"',
        `stroke="${appearance.cutColor}"`,
        `stroke-width="${round2(p.cutWidthPx)}"`,
        `stroke-linecap="${round ? 'round' : 'butt'}"`,
        `stroke-linejoin="${round ? 'round' : 'miter'}"`,
        dash.length > 0 ? `stroke-dasharray="${dash.join(' ')}"` : '',
    ].filter(Boolean).join(' ');
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<svg xmlns="http://www.w3.org/2000/svg" width="${round2(L.pageW / ppi)}in" height="${round2(L.pageH / ppi)}in" viewBox="0 0 ${L.pageW} ${L.pageH}">`,
        `<title>${escapeXml(title)}</title>`,
        `<g id="cut-lines" data-operation="cut" ${attributes}>`,
        ...paths.map((path) => `<path d="${pathData(path)}"/>`),
        '</g>',
        '</svg>',
    ].join('\n');
}
