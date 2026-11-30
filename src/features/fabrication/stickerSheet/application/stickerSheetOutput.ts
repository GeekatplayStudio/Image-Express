/**
 * Sticker sheet outputs: system print, PDF, PNG and the cut-line SVG.
 * Everything is produced locally in the browser from the same render path the
 * preview uses.
 */

import { jsPDF } from 'jspdf';

import { printImagePages } from '@/lib/print/printImagePages';
import { buildCutPaths, type StickerContours } from '../domain/stickerSheetLayout';
import { buildCutSvg, dashFor, drawStickerSheet, type SheetAppearance, type SheetAssets } from '../domain/stickerSheetRender';
import { CUT_STYLES, type StickerLayout, type StickerLayoutParams, type StickerSource } from '../domain/stickerSheetTypes';

export type SheetJob = {
    layout: StickerLayout;
    params: StickerLayoutParams;
    appearance: SheetAppearance;
    assets: SheetAssets;
    ppi: number;
    designName: string;
};

const safeName = (value: string) => value.trim().replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'design';

export function loadStickerImages(stickers: StickerSource[]): Promise<HTMLImageElement[]> {
    return Promise.all(stickers.map((sticker) => new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`Could not load sticker "${sticker.name}".`));
        image.src = sticker.dataUrl;
    })));
}

/** Rasterise the sheet at full page resolution. */
export function renderSheetCanvas(job: SheetJob, layers: { stickers: boolean; cutLines: boolean }): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = job.layout.pageW;
    canvas.height = job.layout.pageH;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('A 2D canvas context is required to render the sheet.');
    drawStickerSheet(context, job.layout, job.params, job.appearance, job.assets, { scale: 1, ...layers });
    return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The sheet could not be encoded.'))), 'image/png');
    });
}

function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const sheetName = (job: SheetJob) => `${safeName(job.designName)}-sheet-${job.layout.cols}x${job.layout.rows}`;

/** Send the sheet to the system print dialog at its exact physical size. */
export async function printStickerSheet(job: SheetJob): Promise<void> {
    const blob = await canvasToBlob(renderSheetCanvas(job, { stickers: true, cutLines: true }));
    const url = URL.createObjectURL(blob);
    try {
        await printImagePages(
            [{ src: url, widthIn: job.layout.pageW / job.ppi, heightIn: job.layout.pageH / job.ppi }],
            { title: sheetName(job) },
        );
    } finally {
        // The print frame holds its own decoded copy; give slow spoolers a generous window.
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
}

export async function downloadStickerSheetPng(job: SheetJob): Promise<void> {
    downloadBlob(await canvasToBlob(renderSheetCanvas(job, { stickers: true, cutLines: true })), `${sheetName(job)}.png`);
}

/**
 * PDF at the true page size: the artwork is one raster layer, the cut lines are
 * real vector strokes on top so they stay crisp and selectable in RIP software.
 */
export function buildStickerSheetPdf(job: SheetJob): jsPDF {
    const { layout: L, params: p, appearance, ppi } = job;
    const widthIn = L.pageW / ppi;
    const heightIn = L.pageH / ppi;
    const pdf = new jsPDF({
        orientation: widthIn > heightIn ? 'landscape' : 'portrait',
        unit: 'in',
        format: [widthIn, heightIn],
        compress: true,
    });
    pdf.setProperties({ title: sheetName(job), creator: 'Image Express' });
    pdf.addImage(renderSheetCanvas(job, { stickers: true, cutLines: false }), 'PNG', 0, 0, widthIn, heightIn, undefined, 'FAST');

    const { paths, solid } = buildCutPaths(L, p, job.assets.images.length, job.assets.contours);
    if (paths.length > 0) {
        const round = !solid && CUT_STYLES[appearance.cutStyle].round;
        const lineWidth = p.cutWidthPx / ppi;
        pdf.setDrawColor(appearance.cutColor);
        pdf.setLineWidth(lineWidth);
        pdf.setLineCap(round ? 'round' : 'butt');
        pdf.setLineJoin(round ? 'round' : 'miter');
        pdf.setLineDashPattern(dashFor(appearance.cutStyle, solid, lineWidth), 0);
        for (const path of paths) {
            const deltas: number[][] = [];
            for (let i = 2; i < path.points.length; i += 2) {
                deltas.push([(path.points[i] - path.points[i - 2]) / ppi, (path.points[i + 1] - path.points[i - 1]) / ppi]);
            }
            pdf.lines(deltas, path.points[0] / ppi, path.points[1] / ppi, [1, 1], 'S', path.closed);
        }
    }
    return pdf;
}

export async function downloadStickerSheetPdf(job: SheetJob): Promise<void> {
    buildStickerSheetPdf(job).save(`${sheetName(job)}.pdf`);
}

export function buildStickerCutSvg(job: SheetJob, contours: StickerContours = job.assets.contours): string {
    return buildCutSvg(job.layout, job.params, job.appearance, job.assets.images.length, contours, job.ppi, sheetName(job));
}

export async function downloadStickerCutSvg(job: SheetJob): Promise<void> {
    downloadBlob(new Blob([buildStickerCutSvg(job)], { type: 'image/svg+xml;charset=utf-8' }), `${sheetName(job)}-cut-lines.svg`);
}
