import * as fabric from 'fabric';

import type { CanvasWithArtboard, RectBounds } from '@/components/Editor/editorView.types';
import type { StickerSheetMode, StickerSource } from '@/features/fabrication/stickerSheet/domain/stickerSheetTypes';

export type StickerSheetRequest = {
    stickers: StickerSource[];
    artboard: { width: number; height: number };
};

/** Capture above 1:1 so stickers can be enlarged on the sheet without going soft. */
const MAX_DETAIL = 8;
const MAX_CAPTURE_SIDE = 4096;
const ALPHA_VISIBLE = 8;

const detailFor = (width: number, height: number) => (
    Math.max(0.25, Math.min(MAX_DETAIL, MAX_CAPTURE_SIDE / Math.max(1, width, height)))
);

/**
 * Crop fully transparent borders, the way Photoshop measures a layer by its
 * pixels. Without it, the "space from image to cut line" would be measured
 * from an object's bounding box (text boxes and shadows pad it generously).
 */
export function trimTransparent(source: HTMLCanvasElement): HTMLCanvasElement | null {
    const context = source.getContext('2d', { willReadFrequently: true });
    if (!context || source.width === 0 || source.height === 0) return null;
    const { data } = context.getImageData(0, 0, source.width, source.height);
    let minX = source.width;
    let minY = source.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < source.height; y += 1) {
        const row = y * source.width * 4 + 3;
        for (let x = 0; x < source.width; x += 1) {
            if (data[row + x * 4] < ALPHA_VISIBLE) continue;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            maxY = y;
        }
    }
    if (maxX < 0) return null; // nothing visible
    if (minX === 0 && minY === 0 && maxX === source.width - 1 && maxY === source.height - 1) return source;
    const trimmed = document.createElement('canvas');
    trimmed.width = maxX - minX + 1;
    trimmed.height = maxY - minY + 1;
    trimmed.getContext('2d')?.drawImage(source, -minX, -minY);
    return trimmed;
}

function toSticker(element: HTMLCanvasElement, detail: number, name: string, index: number): StickerSource {
    return {
        id: `sticker-${index}`,
        name,
        dataUrl: element.toDataURL('image/png'),
        width: element.width / detail,
        height: element.height / detail,
        detail,
    };
}

async function dataUrlToCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('The page could not be captured.'));
        image.src = dataUrl;
    });
    const element = document.createElement('canvas');
    element.width = image.naturalWidth;
    element.height = image.naturalHeight;
    element.getContext('2d')?.drawImage(image, 0, 0);
    return element;
}

function captureSelection(canvas: fabric.Canvas): StickerSource[] {
    const active = canvas.getActiveObject();
    const objects = canvas.getActiveObjects().filter((object) => object.visible !== false);
    if (objects.length === 0) return [];

    // Members of a multi-selection carry selection-relative transforms; release them so each
    // one renders with its real scale and angle, then put the selection back.
    const wasMulti = active instanceof fabric.ActiveSelection;
    if (wasMulti) canvas.discardActiveObject();
    try {
        return objects.flatMap((object, index) => {
            const bounds = object.getBoundingRect();
            const detail = detailFor(bounds.width, bounds.height);
            const trimmed = trimTransparent(object.toCanvasElement({ multiplier: detail }));
            const name = (object as fabric.Object & { name?: string }).name || object.type || 'sticker';
            return trimmed ? [toSticker(trimmed, detail, name, index)] : [];
        });
    } finally {
        if (wasMulti) {
            canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }));
            canvas.requestRenderAll();
        }
    }
}

/**
 * Collect what the sticker sheet / print dialog will lay out.
 *
 * - Sticker sheet: every selected object becomes its own sticker, trimmed to its
 *   visible pixels. With nothing selected the whole artboard is the sticker.
 * - Print: always the whole artboard, untrimmed, so the page prints as designed.
 */
export async function captureStickerSources(
    canvas: fabric.Canvas,
    mode: StickerSheetMode,
    artboard: RectBounds,
    capturePage: (multiplier: number) => Promise<string>,
    designName: string,
): Promise<StickerSheetRequest> {
    const size = { width: artboard.width, height: artboard.height };
    if (mode === 'stickers') {
        const stickers = captureSelection(canvas);
        if (stickers.length > 0) return { stickers, artboard: size };
    }

    // The artboard's drop shadow is editor chrome; left on, it bleeds a grey seam into the page edge.
    const artboardRect = (canvas as CanvasWithArtboard).artboardRect;
    const shadow = artboardRect?.shadow ?? null;
    if (artboardRect) artboardRect.shadow = null;
    let page: HTMLCanvasElement;
    try {
        page = await dataUrlToCanvas(await capturePage(Math.max(1, Math.min(4, detailFor(artboard.width, artboard.height)))));
    } finally {
        if (artboardRect) {
            artboardRect.shadow = shadow;
            canvas.requestRenderAll();
        }
    }
    // The capture can come back denser than requested (retina scaling); measure it.
    const actualDetail = page.width / Math.max(1, artboard.width);
    const element = mode === 'stickers' ? trimTransparent(page) : page;
    return { stickers: element ? [toSticker(element, actualDetail, designName, 0)] : [], artboard: size };
}
