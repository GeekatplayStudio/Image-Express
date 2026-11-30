import {
    autoBiggest,
    autoMost,
    buildCutPaths,
    computeLayout,
    cutGridEdges,
    fitSticker,
    gridMarkSegments,
    stickerIndexFor,
} from '../domain/stickerSheetLayout';
import { buildCutSvg } from '../domain/stickerSheetRender';
import { describeLayout } from '../domain/stickerSheetSummary';
import {
    convertUnit,
    defaultStickerSheetSettings,
    settingsToLayoutParams,
    type StickerLayoutParams,
} from '../domain/stickerSheetTypes';

/** Letter at 100 PPI keeps the arithmetic readable: 850 × 1100 px. */
const base: StickerLayoutParams = {
    pageW: 850, pageH: 1100, cols: 2, rows: 2, marginPx: 25, gapPx: 0,
    autoRotate: true, noEnlarge: false, uniform: false, groupIdentical: false,
    cutLines: false, cutShape: 'grid', cutMarks: true, cutMarkPx: 15, cutOffsetPx: 10, cutWidthPx: 2,
};

describe('sticker sheet layout', () => {
    it('fits a sticker into its cell and rotates only for a real gain', () => {
        expect(fitSticker(100, 50, 200, 400, true)).toEqual({ scale: 4, rotate: true });
        expect(fitSticker(100, 50, 200, 400, false)).toEqual({ scale: 2, rotate: false });
        // A square gains nothing from rotation, so it must not flip.
        expect(fitSticker(100, 100, 200, 400, true).rotate).toBe(false);
    });

    it('lays cells out inside the margins and reports coverage', () => {
        const L = computeLayout(base, [{ w: 100, h: 100 }]);
        expect(L.ok).toBe(true);
        expect(L.cellW).toBe(400);
        expect(L.cellH).toBe(525);
        expect(L.plans[0]).toEqual({ scale: 4, rotate: false });
        expect(L.colX).toEqual([225, 625]);
        expect(L.rowY).toEqual([287.5, 812.5]);
        expect(L.usedPct).toBeCloseTo((4 * 400 * 400) / (850 * 1100) * 100, 6);
    });

    it('honours "do not enlarge" and "same scale for all"', () => {
        const stickers = [{ w: 100, h: 100 }, { w: 800, h: 800 }];
        const capped = computeLayout({ ...base, noEnlarge: true }, stickers);
        expect(capped.plans.map((plan) => plan.scale)).toEqual([1, 0.5]);
        const uniform = computeLayout({ ...base, uniform: true }, stickers);
        expect(uniform.plans.map((plan) => plan.scale)).toEqual([0.5, 0.5]);
    });

    it('orders multiple stickers by cycling or by grouping copies', () => {
        const cycle = [0, 1, 2, 3, 4, 5].map((i) => stickerIndexFor(i, 3, 6, false));
        const group = [0, 1, 2, 3, 4, 5].map((i) => stickerIndexFor(i, 3, 6, true));
        expect(cycle).toEqual([0, 1, 2, 0, 1, 2]);
        expect(group).toEqual([0, 0, 1, 1, 2, 2]);
    });

    it('rejects impossible setups with a translatable reason', () => {
        expect(computeLayout({ ...base, cols: 0 }, [{ w: 10, h: 10 }]).error).toBe('stickerSheet.error.grid');
        expect(computeLayout({ ...base, marginPx: 500 }, [{ w: 10, h: 10 }]).error).toBe('stickerSheet.error.noRoom');
        expect(computeLayout({ ...base, pageW: 9000, pageH: 9000 }, [{ w: 10, h: 10 }]).error).toBe('stickerSheet.error.tooLarge');
        expect(computeLayout(base, []).error).toBe('stickerSheet.error.empty');
        expect(computeLayout({ ...base, cutLines: true, cutOffsetPx: 400 }, [{ w: 10, h: 10 }]).error).toBe('stickerSheet.error.cutTooBig');
    });
});

describe('sticker sheet cut lines', () => {
    const cut = { ...base, cutLines: true };

    it('hugs tiles to the sticker in grid mode and shares edges when the gap is 0', () => {
        const L = computeLayout(cut, [{ w: 100, h: 100 }]);
        expect(L.tight).toBe(true);
        // Cell 400 wide, inset 10 + 1 → sticker 378; tile = sticker + 2 × spacing.
        expect(L.sizes[0][0]).toBe(378);
        expect(L.tileW).toBe(398);
        const edges = cutGridEdges(L);
        expect(edges.xs).toHaveLength(3); // left, shared middle, right
        expect(edges.ys).toHaveLength(3);
        // The block is centred on the page.
        expect(edges.xs[0] + edges.xs[2]).toBeCloseTo(850, 6);
    });

    it('doubles the cuts when stickers are separated by a gap', () => {
        const L = computeLayout({ ...cut, gapPx: 20 }, [{ w: 100, h: 100 }]);
        expect(cutGridEdges(L).xs).toHaveLength(4);
    });

    it('draws L / T / + marks plus start ticks in the margin', () => {
        const L = computeLayout(cut, [{ w: 100, h: 100 }]);
        const marks = gridMarkSegments(L, cut);
        // 3 × 3 crossings: outer columns contribute one horizontal arm, the shared one two.
        // 3 ys × (1 + 2 + 1) = 12 arms, plus 2 start ticks per horizontal cut.
        expect(marks.h).toHaveLength(12 + 6);
        expect(marks.v).toHaveLength(12 + 6);
        const full = buildCutPaths(L, { ...cut, cutMarks: false }, 1);
        expect(full.solid).toBe(false);
        expect(full.paths).toHaveLength(6);
        expect(full.paths[0].points).toEqual([0, expect.any(Number), 850, expect.any(Number)]);
    });

    it('boxes each sticker at the cut spacing and places contours per cell', () => {
        const box = { ...cut, cutShape: 'box' as const, cutMarks: false };
        const L = computeLayout(box, [{ w: 100, h: 50 }]);
        const { paths } = buildCutPaths(L, box, 1);
        expect(paths).toHaveLength(4);
        expect(paths.every((path) => path.closed && path.points.length === 8)).toBe(true);
        const [w, h] = L.sizes[0];
        expect(paths[0].points[0]).toBeCloseTo(L.colX[0] - w / 2 - 10, 6);
        expect(paths[0].points[1]).toBeCloseTo(L.rowY[0] - h / 2 - 10, 6);

        const contour = { ...cut, cutShape: 'contour' as const };
        const LC = computeLayout(contour, [{ w: 100, h: 50 }]);
        expect(LC.plans[0].rotate).toBe(true);
        const traced = buildCutPaths(LC, contour, 1, [[[10, 0, 0, 5, -10, 0]]]);
        // Rotated 90° clockwise: (x, y) → (-y, x) around the cell centre.
        expect(traced.paths[0].points.slice(0, 4)).toEqual([LC.colX[0], LC.rowY[0] + 10, LC.colX[0] - 5, LC.rowY[0]]);
    });

    it('emits a physically sized SVG with dashed strokes', () => {
        const lines = { ...cut, cutMarks: false };
        const L = computeLayout(lines, [{ w: 100, h: 100 }]);
        const svg = buildCutSvg(L, lines, { background: 'white', cutColor: '#ff00ff', cutStyle: 'dashed' }, 1, [], 100, 'A <test>');
        expect(svg).toContain('width="8.5in" height="11in" viewBox="0 0 850 1100"');
        expect(svg).toContain('stroke="#ff00ff"');
        expect(svg).toContain('stroke-dasharray="8 4"');
        expect(svg).toContain('<title>A &#60;test&#62;</title>');
        expect(svg.match(/<path /g)).toHaveLength(6);
    });
});

describe('sticker sheet auto grids', () => {
    it('picks the grid that makes stickers biggest for the wanted copies', () => {
        const best = autoBiggest(base, [{ w: 100, h: 100 }], 12);
        expect(best).toMatchObject({ cols: 3, rows: 4 });
    });

    it('packs the most stickers at their current size', () => {
        const best = autoMost(base, [{ w: 100, h: 100 }]);
        // 800 × 1050 usable → 8 × 10 stickers of 100 px.
        expect(best).toMatchObject({ cols: 8, rows: 10, cells: 80 });
        expect(autoMost(base, [{ w: 2000, h: 2000 }])).toBeNull();
    });
});

describe('sticker sheet settings', () => {
    it('converts dialog units to page pixels', () => {
        const settings = { ...defaultStickerSheetSettings('stickers', 1), unit: 'mm' as const, margin: 25.4, gap: 0, cutOffset: 2.54, markLength: 5.08 };
        const p = settingsToLayoutParams(settings);
        expect(p.pageW).toBe(2550);
        expect(p.pageH).toBe(3300);
        expect(p.marginPx).toBeCloseTo(300, 6);
        expect(p.cutOffsetPx).toBeCloseTo(30, 6);
        expect(p.cutWidthPx).toBeCloseTo(0.75 / 72 * 300, 6);
        expect(convertUnit(0.25, 'in', 'mm', 300)).toBe(6.35);
        expect(convertUnit(0.25, 'in', 'px', 300)).toBe(75);
        expect(convertUnit(75, 'px', 'in', 300)).toBe(0.25);
    });

    it('opens the print mode as one uncut page', () => {
        expect(defaultStickerSheetSettings('print', 1)).toMatchObject({ cols: 1, rows: 1, cutLines: false });
        expect(defaultStickerSheetSettings('stickers', 20)).toMatchObject({ cols: 3, rows: 4, copies: 20, cutLines: true });
    });

    it('summarises the layout and warns about soft enlargement', () => {
        const L = computeLayout(base, [{ w: 100, h: 100 }]);
        const sticker = { id: 's', name: 's', dataUrl: '', width: 100, height: 100, detail: 2 };
        const lines = describeLayout(L, base, [sticker], 'in', 100, 0.75);
        expect(lines[0]).toEqual({ key: 'stickerSheet.info.grid', vars: { cols: 2, rows: 2, total: 4 } });
        expect(lines[2]).toEqual({ key: 'stickerSheet.info.sticker', vars: { w: '4.00', h: '4.00', unit: 'in', pct: 400 } });
        expect(lines.map((line) => line.key)).toContain('stickerSheet.warn.soft');
        const failed = describeLayout(computeLayout({ ...base, rows: 0 }, [{ w: 1, h: 1 }]), base, [sticker], 'in', 100, 0.75);
        expect(failed).toEqual([{ key: 'stickerSheet.error.grid', warn: true }]);
    });
});
