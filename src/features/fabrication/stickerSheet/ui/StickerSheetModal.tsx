'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Grid3x3, Loader2, Printer, Scissors, X } from 'lucide-react';

import { useI18n } from '@/providers/I18nProvider';
import {
    downloadStickerCutSvg,
    downloadStickerSheetPdf,
    downloadStickerSheetPng,
    loadStickerImages,
    printStickerSheet,
    type SheetJob,
} from '../application/stickerSheetOutput';
import { loadStickerSheetSettings, saveStickerSheetSettings } from '../application/stickerSheetSettingsStore';
import { traceStickerContour } from '../domain/stickerContour';
import { autoBiggest, autoMost, computeLayout, type StickerContours } from '../domain/stickerSheetLayout';
import type { SheetAppearance, SheetAssets } from '../domain/stickerSheetRender';
import { describeLayout } from '../domain/stickerSheetSummary';
import {
    PAGE_PRESET_ARTBOARD,
    settingsToLayoutParams,
    type StickerSheetMode,
    type StickerSheetSettings,
    type StickerSource,
} from '../domain/stickerSheetTypes';
import StickerSheetControls from './StickerSheetControls';
import StickerSheetPreview from './StickerSheetPreview';

export type StickerSheetModalProps = {
    mode: StickerSheetMode;
    stickers: StickerSource[];
    artboard: { width: number; height: number };
    designName: string;
    onClose: () => void;
};

type OutputKind = 'print' | 'pdf' | 'png' | 'svg';

const OUTPUTS: Record<OutputKind, (job: SheetJob) => Promise<void>> = {
    print: printStickerSheet,
    pdf: downloadStickerSheetPdf,
    png: downloadStickerSheetPng,
    svg: downloadStickerCutSvg,
};

export default function StickerSheetModal({ mode, stickers, artboard, designName, onClose }: StickerSheetModalProps) {
    const { t } = useI18n();
    const [settings, setSettings] = useState<StickerSheetSettings>(() => {
        const stored = loadStickerSheetSettings(mode, stickers.length);
        // A remembered "Current artboard" page must follow this design's artboard, not the last one's.
        return stored.pagePreset === PAGE_PRESET_ARTBOARD && stored.ppi > 0
            ? { ...stored, pageWidthIn: artboard.width / stored.ppi, pageHeightIn: artboard.height / stored.ppi }
            : stored;
    });
    const [images, setImages] = useState<HTMLImageElement[] | null>(null);
    const [busy, setBusy] = useState<OutputKind | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const change = useCallback((patch: Partial<StickerSheetSettings>) => {
        setNotice(null);
        setSettings((current) => ({ ...current, ...patch }));
    }, []);

    useEffect(() => { saveStickerSheetSettings(mode, settings); }, [mode, settings]);

    useEffect(() => {
        let cancelled = false;
        loadStickerImages(stickers)
            .then((loaded) => { if (!cancelled) setImages(loaded); })
            .catch(() => { if (!cancelled) setNotice('stickerSheet.error.output'); });
        return () => { cancelled = true; };
    }, [stickers]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const sizes = useMemo(() => stickers.map((sticker) => ({ w: sticker.width, h: sticker.height })), [stickers]);
    const params = useMemo(() => settingsToLayoutParams(settings), [settings]);
    const layout = useMemo(() => computeLayout(params, sizes), [params, sizes]);
    const appearance = useMemo<SheetAppearance>(
        () => ({ background: settings.background, cutColor: settings.cutColor, cutStyle: settings.cutStyle }),
        [settings.background, settings.cutColor, settings.cutStyle],
    );

    // Contours depend only on each sticker's final scale and the cut offset, so key on those.
    const wantsContour = layout.ok && params.cutLines && params.cutShape === 'contour';
    const contourKey = wantsContour ? `${layout.plans.map((plan) => plan.scale.toFixed(4)).join(',')}|${params.cutOffsetPx.toFixed(2)}` : '';
    const contours = useMemo<StickerContours>(() => {
        if (!contourKey || !images) return [];
        const [scales, offset] = contourKey.split('|');
        return scales.split(',').map((scale, i) => (
            traceStickerContour(images[i], sizes[i].w * Number(scale), sizes[i].h * Number(scale), Number(offset))
        ));
    }, [contourKey, images, sizes]);

    const assets = useMemo<SheetAssets | null>(() => (images ? { images, sizes, contours } : null), [contours, images, sizes]);
    const summary = useMemo(
        () => describeLayout(layout, params, stickers, settings.unit, settings.ppi, settings.cutWidthPt),
        [layout, params, settings.cutWidthPt, settings.ppi, settings.unit, stickers],
    );

    const applyAuto = useCallback((kind: 'biggest' | 'most') => {
        if (kind === 'biggest') {
            const copies = Math.trunc(settings.copies);
            if (!(copies >= 1) || copies > 500) { setNotice('stickerSheet.error.copies'); return; }
            const best = autoBiggest(params, sizes, copies);
            if (!best) { setNotice('stickerSheet.error.autoNone'); return; }
            change({ cols: best.cols, rows: best.rows });
            return;
        }
        const best = autoMost(params, sizes);
        if (!best) { setNotice('stickerSheet.error.autoMostNone'); return; }
        // Keep stickers at their current size, as the script did.
        change({ cols: best.cols, rows: best.rows, noEnlarge: true });
    }, [change, params, settings.copies, sizes]);

    const run = useCallback(async (kind: OutputKind) => {
        if (!assets || !layout.ok || busy) return;
        setBusy(kind);
        setNotice(null);
        try {
            await OUTPUTS[kind]({ layout, params, appearance, assets, ppi: settings.ppi, designName });
        } catch (error) {
            console.error('Sticker sheet output failed:', error);
            setNotice('stickerSheet.error.output');
        } finally {
            setBusy(null);
        }
    }, [appearance, assets, busy, designName, layout, params, settings.ppi]);

    const print = mode === 'print';
    const ready = Boolean(assets) && layout.ok && !busy;
    const HeaderIcon = print ? Printer : Grid3x3;
    const secondary = 'flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm font-medium hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50';

    return (
        <div className="fixed inset-0 z-[1190] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="sticker-sheet-title">
            <div className="flex h-[min(900px,96vh)] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
                <header className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
                    <div className="flex items-center gap-3">
                        <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><HeaderIcon size={22} /></span>
                        <div>
                            <h2 id="sticker-sheet-title" className="font-semibold">{t(print ? 'stickerSheet.titlePrint' : 'stickerSheet.title')}</h2>
                            <p className="text-xs text-muted-foreground">{t(print ? 'stickerSheet.subtitlePrint' : 'stickerSheet.subtitle')}</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="rounded-full p-2 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={t('common.close')}><X size={20} /></button>
                </header>

                <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[390px_minmax(0,1fr)] lg:overflow-hidden">
                    <div className="border-b border-border/70 p-4 lg:overflow-y-auto lg:border-b-0 lg:border-r">
                        <StickerSheetControls
                            settings={settings}
                            stickerCount={stickers.length}
                            artboard={artboard}
                            onChange={change}
                            onAutoBiggest={() => applyAuto('biggest')}
                            onAutoMost={() => applyAuto('most')}
                        />
                    </div>

                    <div className="flex min-h-[560px] flex-col bg-secondary/10 lg:min-h-0">
                        <div className="relative min-h-0 flex-1 p-4">
                            <StickerSheetPreview layout={layout} params={params} appearance={appearance} assets={assets} label={t('stickerSheet.preview')} />
                            {!assets && !notice && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="animate-spin text-primary" size={30} /></div>}
                        </div>

                        <div className="border-t border-border/70 bg-card/80 px-4 py-3">
                            <ul className="mb-3 grid gap-x-6 gap-y-0.5 text-xs sm:grid-cols-2" aria-live="polite">
                                {summary.map((line) => (
                                    <li key={line.key} className={line.warn ? 'text-amber-500' : 'text-muted-foreground'}>{t(line.key, line.vars)}</li>
                                ))}
                                {notice && <li className="text-destructive">{t(notice)}</li>}
                            </ul>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="max-w-xl text-[10px] text-muted-foreground">{t('stickerSheet.printHint')}</p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => void run('svg')} disabled={!ready || !params.cutLines} className={secondary}>
                                        {busy === 'svg' ? <Loader2 size={15} className="animate-spin" /> : <Scissors size={15} />} {t('stickerSheet.downloadSvg')}
                                    </button>
                                    <button type="button" onClick={() => void run('png')} disabled={!ready} className={secondary}>
                                        {busy === 'png' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} PNG
                                    </button>
                                    <button type="button" onClick={() => void run('pdf')} disabled={!ready} className={secondary}>
                                        {busy === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />} PDF
                                    </button>
                                    <button type="button" onClick={() => void run('print')} disabled={!ready} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow disabled:cursor-not-allowed disabled:opacity-50">
                                        {busy === 'print' ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />} {t('stickerSheet.print')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
