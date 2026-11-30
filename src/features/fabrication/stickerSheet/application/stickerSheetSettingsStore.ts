/**
 * Remembers the last sticker sheet / print setup on this device, per mode, so a
 * repeat job starts from the paper, spacing and cut style used last time.
 * Grid size is not restored: it depends on the stickers picked for each job.
 */

import {
    defaultStickerSheetSettings,
    type StickerSheetMode,
    type StickerSheetSettings,
} from '../domain/stickerSheetTypes';

const storageKey = (mode: StickerSheetMode) => `image-express.sticker-sheet.${mode}.v1`;

const PER_JOB: Array<keyof StickerSheetSettings> = ['cols', 'rows', 'copies'];

export function loadStickerSheetSettings(mode: StickerSheetMode, stickerCount: number): StickerSheetSettings {
    const defaults = defaultStickerSheetSettings(mode, stickerCount);
    if (typeof window === 'undefined') return defaults;
    try {
        const stored = JSON.parse(window.localStorage.getItem(storageKey(mode)) ?? 'null') as Record<string, unknown> | null;
        if (!stored || typeof stored !== 'object') return defaults;
        const merged: Record<string, unknown> = { ...defaults };
        for (const key of Object.keys(defaults) as Array<keyof StickerSheetSettings>) {
            // Only accept values of the type the defaults declare; ignore anything else.
            if (!PER_JOB.includes(key) && typeof stored[key] === typeof defaults[key]) merged[key] = stored[key];
        }
        return merged as StickerSheetSettings;
    } catch {
        return defaults;
    }
}

export function saveStickerSheetSettings(mode: StickerSheetMode, settings: StickerSheetSettings) {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(storageKey(mode), JSON.stringify(settings));
    } catch {
        // Storage can be full or disabled; the dialog still works without persistence.
    }
}
