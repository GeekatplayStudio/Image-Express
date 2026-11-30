'use client';

import { useEffect, useRef } from 'react';

import { drawStickerSheet, type SheetAppearance, type SheetAssets } from '../domain/stickerSheetRender';
import type { StickerLayout, StickerLayoutParams } from '../domain/stickerSheetTypes';

/** Longest preview side in CSS pixels; the canvas is then fitted to its box by CSS. */
const PREVIEW_SIDE = 720;

type Props = {
    layout: StickerLayout;
    params: StickerLayoutParams;
    appearance: SheetAppearance;
    assets: SheetAssets | null;
    label: string;
};

/** Live preview: the real sheet, drawn by the same renderer the outputs use, just smaller. */
export default function StickerSheetPreview({ layout, params, appearance, assets, label }: Props) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const validPage = layout.pageW > 0 && layout.pageH > 0;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !validPage) return;
        const density = Math.min(2, window.devicePixelRatio || 1);
        const scale = (PREVIEW_SIDE * density) / Math.max(layout.pageW, layout.pageH);
        canvas.width = Math.max(1, Math.round(layout.pageW * scale));
        canvas.height = Math.max(1, Math.round(layout.pageH * scale));
        const context = canvas.getContext('2d');
        if (!context) return;
        if (!assets) {
            context.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        drawStickerSheet(context, layout, params, appearance, assets, {
            scale,
            stickers: true,
            cutLines: true,
            minLinePx: density,
        });
    }, [appearance, assets, layout, params, validPage]);

    return (
        <div className="flex h-full w-full items-center justify-center">
            {validPage && (
                <canvas
                    ref={canvasRef}
                    role="img"
                    aria-label={label}
                    className="max-h-full max-w-full bg-white shadow-lg ring-1 ring-black/10"
                    style={{ aspectRatio: `${layout.pageW} / ${layout.pageH}` }}
                />
            )}
        </div>
    );
}
