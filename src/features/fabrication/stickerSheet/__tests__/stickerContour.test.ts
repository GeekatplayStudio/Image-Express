import { offsetContourFromMask } from '../domain/stickerContour';

function disc(size: number, radius: number, hole = 0): Uint8Array {
    const mask = new Uint8Array(size * size);
    const centre = (size - 1) / 2;
    for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
            const distance = Math.hypot(x - centre, y - centre);
            mask[y * size + x] = distance <= radius && distance >= hole ? 1 : 0;
        }
    }
    return mask;
}

function radii(loop: number[], centre: number): { min: number; max: number } {
    let min = Infinity;
    let max = 0;
    for (let i = 0; i < loop.length; i += 2) {
        const distance = Math.hypot(loop[i] - centre, loop[i + 1] - centre);
        min = Math.min(min, distance);
        max = Math.max(max, distance);
    }
    return { min, max };
}

describe('sticker contour', () => {
    const size = 121;
    const centre = (size - 1) / 2;

    it('traces one closed outline at the mask edge', () => {
        const loops = offsetContourFromMask(disc(size, 30), size, size, 0);
        expect(loops).toHaveLength(1);
        const { min, max } = radii(loops[0], centre);
        expect(min).toBeGreaterThan(29.3);
        expect(max).toBeLessThan(31.2);
    });

    it('offsets outward for spacing and inward for bleed', () => {
        const outward = radii(offsetContourFromMask(disc(size, 30), size, size, 12)[0], centre);
        expect(outward.min).toBeGreaterThan(41.3);
        expect(outward.max).toBeLessThan(43.2);
        const inward = radii(offsetContourFromMask(disc(size, 30), size, size, -10)[0], centre);
        expect(inward.min).toBeGreaterThan(19.3);
        expect(inward.max).toBeLessThan(21.2);
    });

    it('ignores interior holes so only the outer edge is cut', () => {
        const loops = offsetContourFromMask(disc(size, 30, 12), size, size, 2);
        expect(loops).toHaveLength(1);
        expect(radii(loops[0], centre).min).toBeGreaterThan(31);
    });

    it('outlines separate islands separately and merges them once the offset bridges the gap', () => {
        const width = 120;
        const height = 60;
        const mask = new Uint8Array(width * height);
        for (let y = 20; y < 40; y += 1) {
            for (let x = 20; x < 40; x += 1) mask[y * width + x] = 1;
            for (let x = 60; x < 80; x += 1) mask[y * width + x] = 1;
        }
        expect(offsetContourFromMask(mask, width, height, 3)).toHaveLength(2);
        expect(offsetContourFromMask(mask, width, height, 12)).toHaveLength(1);
    });

    it('returns nothing for an empty mask', () => {
        expect(offsetContourFromMask(new Uint8Array(100), 10, 10, 2)).toEqual([]);
    });
});
