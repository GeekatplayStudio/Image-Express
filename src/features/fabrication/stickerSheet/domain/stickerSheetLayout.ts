/**
 * Sticker sheet layout math.
 *
 * A direct port of the layout core of the Photoshop "Sticker Sheet Grid
 * Generator" script: the same fit / rotate rule, the same tight tiling for grid
 * cuts, the same L / T / + mark construction and the same two "Auto" searches.
 * Pure functions over numbers — no DOM — so every rule is unit-testable.
 */

import {
    MAX_SHEET_PIXELS,
    type CutPath,
    type CutSegments,
    type StickerLayout,
    type StickerLayoutParams,
    type StickerPlan,
    type StickerSize,
} from './stickerSheetTypes';

const NEAR = 0.5;

export function fitSticker(w: number, h: number, cellW: number, cellH: number, allowRotate: boolean): StickerPlan {
    const normal = Math.min(cellW / w, cellH / h);
    const rotated = Math.min(cellW / h, cellH / w);
    // Rotate only for a real gain, so near-square stickers do not flip on rounding noise.
    if (allowRotate && rotated > normal * 1.01) return { scale: rotated, rotate: true };
    return { scale: normal, rotate: false };
}

/** Which sticker fills cell `idx`: 1,2,3,1,2,3… or 1,1,2,2,3,3… */
export function stickerIndexFor(idx: number, count: number, total: number, grouped: boolean): number {
    return grouped ? Math.floor((idx * count) / total) : idx % count;
}

/** Marks replace full lines for Grid and Box only; a contour is always a full outline. */
export function drawsMarks(p: Pick<StickerLayoutParams, 'cutLines' | 'cutMarks' | 'cutShape'>): boolean {
    return Boolean(p.cutLines && p.cutMarks && p.cutShape !== 'contour');
}

function emptyLayout(p: StickerLayoutParams): StickerLayout {
    return {
        ok: false, error: '',
        pageW: p.pageW, pageH: p.pageH, cols: p.cols, rows: p.rows, marginPx: p.marginPx, gapPx: p.gapPx,
        cellW: 0, cellH: 0, total: 0, inset: 0, sizes: [], plans: [], colX: [], rowY: [],
        tight: false, tileW: 0, tileH: 0, mixedSizes: false, minScale: 0, maxScale: 0, usedPct: 0,
    };
}

export function computeLayout(p: StickerLayoutParams, stickers: StickerSize[]): StickerLayout {
    const L = emptyLayout(p);
    const fail = (error: string) => { L.error = error; return L; };

    if (!(p.pageW > 0) || !(p.pageH > 0)) return fail('stickerSheet.error.page');
    if (p.pageW * p.pageH > MAX_SHEET_PIXELS) return fail('stickerSheet.error.tooLarge');
    if (!Number.isFinite(p.cols) || !Number.isFinite(p.rows) || p.cols < 1 || p.rows < 1) return fail('stickerSheet.error.grid');
    if (!Number.isFinite(p.marginPx) || !Number.isFinite(p.gapPx) || p.marginPx < 0 || p.gapPx < 0) return fail('stickerSheet.error.spacing');
    if (stickers.length === 0 || stickers.some((s) => !(s.w > 0) || !(s.h > 0))) return fail('stickerSheet.error.empty');
    if (p.cutLines) {
        if (!Number.isFinite(p.cutOffsetPx)) return fail('stickerSheet.error.cutOffset');
        if (drawsMarks(p) && !(p.cutMarkPx >= 1)) return fail('stickerSheet.error.markLength');
        if (!(p.cutWidthPx > 0) || p.cutWidthPx > 250) return fail('stickerSheet.error.cutWidth');
    }

    const usableW = p.pageW - 2 * p.marginPx - p.gapPx * (p.cols - 1);
    const usableH = p.pageH - 2 * p.marginPx - p.gapPx * (p.rows - 1);
    if (usableW <= 0 || usableH <= 0) return fail('stickerSheet.error.noRoom');

    L.cellW = usableW / p.cols;
    L.cellH = usableH / p.rows;
    L.total = p.cols * p.rows;

    // Room kept free inside each cell for the cut line (spacing + half the line width).
    L.inset = p.cutLines ? Math.max(p.cutOffsetPx, 0) + p.cutWidthPx / 2 : 0;
    const fitW = L.cellW - 2 * L.inset;
    const fitH = L.cellH - 2 * L.inset;
    if (fitW <= 0 || fitH <= 0) return fail('stickerSheet.error.cutTooBig');

    const plans = stickers.map((s) => {
        const plan = fitSticker(s.w, s.h, fitW, fitH, p.autoRotate);
        if (p.noEnlarge && plan.scale > 1) plan.scale = 1;
        return plan;
    });
    const minScale = Math.min(...plans.map((plan) => plan.scale));
    if (p.uniform) plans.forEach((plan) => { plan.scale = minScale; });
    const maxScale = Math.max(...plans.map((plan) => plan.scale));

    let maxW = 0;
    let maxH = 0;
    L.sizes = stickers.map((s, i) => {
        const w = (plans[i].rotate ? s.h : s.w) * plans[i].scale;
        const h = (plans[i].rotate ? s.w : s.h) * plans[i].scale;
        maxW = Math.max(maxW, w);
        maxH = Math.max(maxH, h);
        return [w, h];
    });

    // Grid cut lines: tiles hug the sticker (sticker + spacing on all four sides) and the
    // whole block is centred, so the cut sits the same distance from the image everywhere.
    L.tight = p.cutLines && p.cutShape === 'grid';
    if (L.tight) {
        L.tileW = maxW + 2 * p.cutOffsetPx;
        L.tileH = maxH + 2 * p.cutOffsetPx;
        const blockW = p.cols * L.tileW + (p.cols - 1) * p.gapPx;
        const blockH = p.rows * L.tileH + (p.rows - 1) * p.gapPx;
        const bx = (p.pageW - blockW) / 2;
        const by = (p.pageH - blockH) / 2;
        for (let i = 0; i < p.cols; i += 1) L.colX.push(bx + i * (L.tileW + p.gapPx) + L.tileW / 2);
        for (let i = 0; i < p.rows; i += 1) L.rowY.push(by + i * (L.tileH + p.gapPx) + L.tileH / 2);
        L.mixedSizes = L.sizes.some(([w, h]) => maxW - w > 1 || maxH - h > 1);
    } else {
        for (let i = 0; i < p.cols; i += 1) L.colX.push(p.marginPx + i * (L.cellW + p.gapPx) + L.cellW / 2);
        for (let i = 0; i < p.rows; i += 1) L.rowY.push(p.marginPx + i * (L.cellH + p.gapPx) + L.cellH / 2);
    }

    let used = 0;
    for (let idx = 0; idx < L.total; idx += 1) {
        const si = stickerIndexFor(idx, stickers.length, L.total, p.groupIdentical);
        used += stickers[si].w * stickers[si].h * plans[si].scale * plans[si].scale;
    }

    L.plans = plans;
    L.minScale = minScale;
    L.maxScale = maxScale;
    L.usedPct = (used / (p.pageW * p.pageH)) * 100;
    L.ok = true;
    return L;
}

// ---------------------------------------------------------------------------
// Cut geometry
// ---------------------------------------------------------------------------

function pushUnique(list: number[], value: number) {
    if (!list.some((existing) => Math.abs(existing - value) < NEAR)) list.push(value);
}

const hasNear = (list: number[], value: number) => list.some((existing) => Math.abs(existing - value) < NEAR);

/** X / Y positions of the straight cuts in Grid mode. Edges are shared when the gap is 0. */
export function cutGridEdges(L: StickerLayout): { xs: number[]; ys: number[] } {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const x of L.colX) { pushUnique(xs, x - L.tileW / 2); pushUnique(xs, x + L.tileW / 2); }
    for (const y of L.rowY) { pushUnique(ys, y - L.tileH / 2); pushUnique(ys, y + L.tileH / 2); }
    return { xs, ys };
}

export function gridFullSegments(L: StickerLayout): CutSegments {
    const edges = cutGridEdges(L);
    return {
        h: edges.ys.map((y) => [0, L.pageW, y]),
        v: edges.xs.map((x) => [0, L.pageH, x]),
    };
}

function addSegment(list: Array<[number, number, number]>, a: number, b: number, c: number, lo: number, hi: number) {
    const start = Math.max(a, lo);
    const end = Math.min(b, hi);
    if (end - start >= 2) list.push([start, end, c]);
}

/** L at outer corners, T on edges, + at inner crossings, plus start ticks in the page margin. */
export function gridMarkSegments(L: StickerLayout, p: StickerLayoutParams): CutSegments {
    const edges = cutGridEdges(L);
    const arm = p.cutMarkPx;
    const hw = p.cutWidthPx / 2;
    const armH = Math.min(arm, L.tileW / 2);
    const armV = Math.min(arm, L.tileH / 2);
    const colL = L.colX.map((x) => x - L.tileW / 2);
    const colR = L.colX.map((x) => x + L.tileW / 2);
    const rowT = L.rowY.map((y) => y - L.tileH / 2);
    const rowB = L.rowY.map((y) => y + L.tileH / 2);
    const h: CutSegments['h'] = [];
    const v: CutSegments['v'] = [];

    for (const x of edges.xs) {
        const isLeft = hasNear(colL, x);
        const isRight = hasNear(colR, x);
        for (const y of edges.ys) {
            if (isLeft) h.push([x - hw, x + armH, y]);
            if (isRight) h.push([x - armH, x + hw, y]);
            if (hasNear(rowT, y)) v.push([y - hw, y + armV, x]);
            if (hasNear(rowB, y)) v.push([y - armV, y + hw, x]);
        }
    }

    // Start ticks just outside the sticker block, in line with each cut.
    const top = rowT[0];
    const bottom = rowB[rowB.length - 1];
    const left = colL[0];
    const right = colR[colR.length - 1];
    const standoff = Math.max(arm / 2, hw * 2);
    for (const x of edges.xs) {
        addSegment(v, top - standoff - arm, top - standoff, x, 0, L.pageH);
        addSegment(v, bottom + standoff, bottom + standoff + arm, x, 0, L.pageH);
    }
    for (const y of edges.ys) {
        addSegment(h, left - standoff - arm, left - standoff, y, 0, L.pageW);
        addSegment(h, right + standoff, right + standoff + arm, y, 0, L.pageW);
    }
    return { h, v };
}

/** Four L-shaped corners of a box. */
export function boxMarkSegments(x1: number, y1: number, x2: number, y2: number, arm: number, hw: number): CutSegments {
    const armH = Math.min(arm, (x2 - x1) / 2);
    const armV = Math.min(arm, (y2 - y1) / 2);
    return {
        h: [[x1 - hw, x1 + armH, y1], [x2 - armH, x2 + hw, y1], [x1 - hw, x1 + armH, y2], [x2 - armH, x2 + hw, y2]],
        v: [[y1 - hw, y1 + armV, x1], [y2 - armV, y2 + hw, x1], [y1 - hw, y1 + armV, x2], [y2 - armV, y2 + hw, x2]],
    };
}

function segmentsToPaths(segments: CutSegments): CutPath[] {
    return [
        ...segments.h.map(([x1, x2, y]) => ({ points: [x1, y, x2, y], closed: false })),
        ...segments.v.map(([y1, y2, x]) => ({ points: [x, y1, x, y2], closed: false })),
    ];
}

/** Sticker contours, centred on the sticker and already at its final on-page scale. */
export type StickerContours = Array<number[][] | null>;

/**
 * Every cut line on the sheet as polylines in page pixels.
 * `solid` is true when the lines must be drawn solid regardless of the chosen style
 * (corner marks are always solid, exactly like the Photoshop script).
 */
export function buildCutPaths(
    L: StickerLayout,
    p: StickerLayoutParams,
    stickerCount: number,
    contours: StickerContours = [],
): { paths: CutPath[]; solid: boolean } {
    if (!L.ok || !p.cutLines) return { paths: [], solid: true };
    const marks = drawsMarks(p);

    if (p.cutShape === 'grid') {
        return { paths: segmentsToPaths(marks ? gridMarkSegments(L, p) : gridFullSegments(L)), solid: marks };
    }

    const paths: CutPath[] = [];
    for (let idx = 0; idx < L.total; idx += 1) {
        const cx = L.colX[idx % L.cols];
        const cy = L.rowY[Math.floor(idx / L.cols)];
        const si = stickerIndexFor(idx, stickerCount, L.total, p.groupIdentical);

        if (p.cutShape === 'contour') {
            const rotate = L.plans[si].rotate;
            for (const polygon of contours[si] ?? []) {
                const points: number[] = [];
                for (let i = 0; i < polygon.length; i += 2) {
                    // 90° clockwise, matching how the renderer turns a rotated sticker.
                    points.push(cx + (rotate ? -polygon[i + 1] : polygon[i]), cy + (rotate ? polygon[i] : polygon[i + 1]));
                }
                paths.push({ points, closed: true });
            }
            continue;
        }

        const [w, h] = L.sizes[si];
        const x1 = cx - w / 2 - p.cutOffsetPx;
        const y1 = cy - h / 2 - p.cutOffsetPx;
        const x2 = cx + w / 2 + p.cutOffsetPx;
        const y2 = cy + h / 2 + p.cutOffsetPx;
        if (x2 - x1 < 1 || y2 - y1 < 1) continue;
        if (marks) paths.push(...segmentsToPaths(boxMarkSegments(x1, y1, x2, y2, p.cutMarkPx, p.cutWidthPx / 2)));
        else paths.push({ points: [x1, y1, x2, y1, x2, y2, x1, y2], closed: true });
    }
    return { paths, solid: marks };
}

// ---------------------------------------------------------------------------
// Auto grid
// ---------------------------------------------------------------------------

export type AutoGrid = { cols: number; rows: number; cells: number; score: number };

/** Grid with at least `copies` cells that makes the smallest sticker as big as possible. */
export function autoBiggest(p: StickerLayoutParams, stickers: StickerSize[], copies: number): AutoGrid | null {
    let best: AutoGrid | null = null;
    for (let cols = 1; cols <= copies; cols += 1) {
        const rows = Math.ceil(copies / cols);
        const L = computeLayout({ ...p, cols, rows }, stickers);
        if (!L.ok) continue;
        const cells = cols * rows;
        const score = L.minScale;
        if (!best || score > best.score * 1.005 || (score >= best.score * 0.995 && cells < best.cells)) {
            best = { cols, rows, cells, score };
        }
    }
    return best;
}

/** Grid with the most cells where every sticker still fits at 100% (its current size). */
export function autoMost(p: StickerLayoutParams, stickers: StickerSize[]): AutoGrid | null {
    const q = { ...p, noEnlarge: false, uniform: false };
    let best: AutoGrid | null = null;
    for (let cols = 1; cols <= 300; cols += 1) {
        const first = computeLayout({ ...q, cols, rows: 1 }, stickers);
        if (!first.ok || first.minScale < 0.999) break; // more columns only makes cells narrower
        let lastRows = 1;
        let lastScore = first.minScale;
        for (let rows = 2; rows <= 300; rows += 1) {
            const L = computeLayout({ ...q, cols, rows }, stickers);
            if (!L.ok || L.minScale < 0.999) break;
            lastRows = rows;
            lastScore = L.minScale;
        }
        const cells = cols * lastRows;
        if (!best || cells > best.cells || (cells === best.cells && lastScore > best.score)) {
            best = { cols, rows: lastRows, cells, score: lastScore };
        }
    }
    return best;
}
