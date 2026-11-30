/**
 * Contour cut lines — an outline that follows the sticker's shape at a fixed
 * distance from its visible pixels.
 *
 * The Photoshop script did this with "load transparency → expand selection →
 * fill holes → make work path". The same result here comes from a signed
 * distance field: the outline is the iso-line `distance = offset`, extracted
 * with marching squares, so it is smooth to sub-pixel precision instead of
 * following pixel stair-steps. A negative offset pulls the line inside the
 * artwork (bleed), exactly as in the script.
 */

import { simplifyClosedPath } from '@/lib/cricut/cricutTrace';
import { euclideanDistance } from '@/features/fabrication/stamp/domain/stampDistanceTransform';

const FAR = 1e12;
/** Longest side of the working mask. Ample for a cut line; keeps tracing instant. */
const MAX_MASK_SIDE = 560;
const ALPHA_THRESHOLD = 32;

/** Signed distance in pixels from the mask edge: negative inside, positive outside. */
function signedDistance(inside: Uint8Array, width: number, height: number): Float64Array {
    const toInside = new Float64Array(inside.length);
    const toOutside = new Float64Array(inside.length);
    for (let i = 0; i < inside.length; i += 1) {
        toInside[i] = inside[i] ? 0 : FAR;
        toOutside[i] = inside[i] ? FAR : 0;
    }
    const dIn = euclideanDistance(toInside, width, height);
    const dOut = euclideanDistance(toOutside, width, height);
    const field = new Float64Array(inside.length);
    // Half a pixel each way puts the zero crossing on the pixel boundary.
    for (let i = 0; i < inside.length; i += 1) field[i] = inside[i] ? 0.5 - dOut[i] : dIn[i] - 0.5;
    return field;
}

/** Pull enclosed holes into the shape so only the outer edge is outlined. */
function fillHoles(field: Float64Array, width: number, height: number, level: number) {
    const outside = new Uint8Array(field.length);
    const stack: number[] = [];
    const visit = (index: number) => {
        if (outside[index] || field[index] <= level) return;
        outside[index] = 1;
        stack.push(index);
    };
    for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
    for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
    while (stack.length > 0) {
        const index = stack.pop() as number;
        const x = index % width;
        if (x > 0) visit(index - 1);
        if (x + 1 < width) visit(index + 1);
        if (index >= width) visit(index - width);
        if (index + width < field.length) visit(index + width);
    }
    for (let i = 0; i < field.length; i += 1) {
        if (!outside[i] && field[i] > level) field[i] = level - 1;
    }
}

/**
 * Marching squares over a scalar field sampled at pixel centres. Returns closed
 * loops as flat [x0, y0, x1, y1, …] arrays in sample coordinates. The field's
 * border must be outside the level set, which the caller guarantees by padding.
 */
function isoLoops(field: Float64Array, width: number, height: number, level: number): number[][] {
    // Each crossing lives on a grid edge: even ids are horizontal edges, odd are vertical.
    const crossing = new Map<number, [number, number]>();
    const links = new Map<number, number[]>();
    const link = (a: number, b: number) => {
        (links.get(a) ?? links.set(a, []).get(a) as number[]).push(b);
        (links.get(b) ?? links.set(b, []).get(b) as number[]).push(a);
    };
    const lerp = (a: number, b: number) => (a === b ? 0.5 : Math.min(1, Math.max(0, (level - a) / (b - a))));

    for (let y = 0; y + 1 < height; y += 1) {
        for (let x = 0; x + 1 < width; x += 1) {
            const i = y * width + x;
            const tl = field[i];
            const tr = field[i + 1];
            const bl = field[i + width];
            const br = field[i + width + 1];
            const code = (tl <= level ? 8 : 0) | (tr <= level ? 4 : 0) | (br <= level ? 2 : 0) | (bl <= level ? 1 : 0);
            if (code === 0 || code === 15) continue;

            const top = 2 * i;
            const left = 2 * i + 1;
            const bottom = 2 * (i + width);
            const right = 2 * (i + 1) + 1;
            if (!crossing.has(top) && (tl <= level) !== (tr <= level)) crossing.set(top, [x + lerp(tl, tr), y]);
            if (!crossing.has(bottom) && (bl <= level) !== (br <= level)) crossing.set(bottom, [x + lerp(bl, br), y + 1]);
            if (!crossing.has(left) && (tl <= level) !== (bl <= level)) crossing.set(left, [x, y + lerp(tl, bl)]);
            if (!crossing.has(right) && (tr <= level) !== (br <= level)) crossing.set(right, [x + 1, y + lerp(tr, br)]);

            switch (code) {
                case 1: case 14: link(left, bottom); break;
                case 2: case 13: link(bottom, right); break;
                case 3: case 12: link(left, right); break;
                case 4: case 11: link(top, right); break;
                case 6: case 9: link(top, bottom); break;
                case 7: case 8: link(top, left); break;
                // Saddles: keep the two inside corners separate so loops never self-touch.
                case 5: link(top, right); link(left, bottom); break;
                case 10: link(top, left); link(bottom, right); break;
                default: break;
            }
        }
    }

    const loops: number[][] = [];
    const visited = new Set<number>();
    for (const start of links.keys()) {
        if (visited.has(start)) continue;
        const loop: number[] = [];
        let previous = -1;
        let current = start;
        while (!visited.has(current)) {
            visited.add(current);
            const point = crossing.get(current);
            if (point) loop.push(point[0], point[1]);
            const neighbours = links.get(current) ?? [];
            const next = neighbours.find((id) => id !== previous && !visited.has(id));
            if (next === undefined) break;
            previous = current;
            current = next;
        }
        if (loop.length >= 6) loops.push(loop);
    }
    return loops;
}

/**
 * Outline of a binary mask, offset outward (positive) or inward (negative) by
 * `offset` pixels, with holes filled. Pure — the DOM wrapper below feeds it.
 * The mask must be padded by more than `offset` pixels of empty border.
 */
export function offsetContourFromMask(
    inside: Uint8Array,
    width: number,
    height: number,
    offset: number,
    simplifyTolerance = 0.3,
): number[][] {
    if (width < 2 || height < 2 || inside.length !== width * height || !inside.includes(1)) return [];
    const field = signedDistance(inside, width, height);
    fillHoles(field, width, height, offset);
    return isoLoops(field, width, height, offset)
        .map((loop) => {
            const points = [];
            for (let i = 0; i < loop.length; i += 2) points.push({ x: loop[i], y: loop[i + 1] });
            return simplifyClosedPath(points, simplifyTolerance).flatMap((point) => [point.x, point.y]);
        })
        .filter((loop) => loop.length >= 6);
}

/**
 * Trace the contour of a sticker image at its final on-page size.
 * Returns polygons centred on the sticker, in page pixels, for the unrotated sticker.
 */
export function traceStickerContour(
    image: CanvasImageSource,
    finalWidth: number,
    finalHeight: number,
    offsetPx: number,
): number[][] {
    const grow = Math.max(offsetPx, 0);
    const k = Math.min(1, MAX_MASK_SIDE / (Math.max(finalWidth, finalHeight) + 2 * grow));
    const pad = Math.ceil(grow * k) + 3;
    const innerW = Math.max(1, Math.round(finalWidth * k));
    const innerH = Math.max(1, Math.round(finalHeight * k));
    const width = innerW + 2 * pad;
    const height = innerH + 2 * pad;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return [];
    context.drawImage(image, pad, pad, innerW, innerH);
    const data = context.getImageData(0, 0, width, height).data;
    const inside = new Uint8Array(width * height);
    for (let i = 0; i < inside.length; i += 1) inside[i] = data[i * 4 + 3] >= ALPHA_THRESHOLD ? 1 : 0;

    // Sample (i, j) is the centre of mask pixel (i, j), hence the half-pixel shift.
    const sx = finalWidth / innerW;
    const sy = finalHeight / innerH;
    return offsetContourFromMask(inside, width, height, offsetPx * k).map((loop) => {
        const out = new Array<number>(loop.length);
        for (let i = 0; i < loop.length; i += 2) {
            out[i] = (loop[i] + 0.5 - pad) * sx - finalWidth / 2;
            out[i + 1] = (loop[i + 1] + 0.5 - pad) * sy - finalHeight / 2;
        }
        return out;
    });
}
