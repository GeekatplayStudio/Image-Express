import { expect, test, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/**
 * Sticker sheet and print, driven through the real editor: new page → objects
 * on the canvas → Export → Sticker sheet → outputs. The first compile of the
 * editor in dev mode is slow, hence the generous timeouts.
 */
test.setTimeout(300_000);

type EditorWindow = Window & {
    __imageExpressCanvas?: {
        artboard: { left: number; top: number };
        artboardRect: { constructor: new (options: Record<string, unknown>) => unknown };
        add: (object: unknown) => void;
        getObjects: () => Array<{ selectable?: boolean; width: number }>;
        getActiveObjects: () => unknown[];
        setActiveObject: (object: unknown) => void;
        requestRenderAll: () => void;
    };
    __printed?: { css: string; width: number; height: number };
};

async function download(page: Page, name: string | RegExp): Promise<{ file: string; buffer: Buffer }> {
    const [item] = await Promise.all([
        page.waitForEvent('download') as Promise<Download>,
        page.getByRole('dialog').getByRole('button', { name, exact: true }).click(),
    ]);
    return { file: item.suggestedFilename(), buffer: await readFile((await item.path()) as string) };
}

const summary = (page: Page) => page.getByRole('dialog').locator('ul[aria-live]');
const printButton = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Print', exact: true });

async function openFromExport(page: Page, item: string) {
    await page.getByRole('button', { name: /^Export/ }).click();
    await page.getByRole('button', { name: item }).click();
    await expect(printButton(page)).toBeEnabled({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 240_000 });
    // On a cold dev server the button renders before it is hydrated; click until it answers.
    const createPage = page.getByRole('button', { name: 'Create Page' });
    await expect(async () => {
        await page.getByRole('button', { name: 'Custom Size' }).first().click({ timeout: 10_000 });
        await expect(createPage).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 200_000 });
    await createPage.click();
    await page.waitForFunction(() => Boolean((window as EditorWindow).__imageExpressCanvas?.artboardRect), null, { timeout: 240_000 });

    // Two shapes with different silhouettes, so contour and box cuts differ.
    await page.evaluate(() => {
        const canvas = (window as EditorWindow).__imageExpressCanvas!;
        const Rect = canvas.artboardRect.constructor;
        const { left, top } = canvas.artboard;
        canvas.add(new Rect({ left: left + 80, top: top + 80, width: 300, height: 180, rx: 90, ry: 90, fill: '#e11d48', originX: 'left', originY: 'top' }));
        canvas.add(new Rect({ left: left + 480, top: top + 120, width: 160, height: 160, rx: 80, ry: 80, fill: '#2563eb', originX: 'left', originY: 'top' }));
        canvas.requestRenderAll();
    });
});

test('lays the whole artboard out as one sticker when nothing is selected', async ({ page }) => {
    await openFromExport(page, 'Sticker sheet…');
    await expect(page.getByRole('heading', { name: 'Sticker sheet' })).toBeVisible();
    await expect(summary(page)).toContainText('Grid: 3 × 4 = 12 stickers');
    await expect(summary(page)).toContainText('Sticker: ');
});

test('turns each selected object into a sticker and exports true-size files', async ({ page }) => {
    await page.evaluate(() => {
        const canvas = (window as EditorWindow).__imageExpressCanvas!;
        const objects = canvas.getObjects().filter((object) => object.selectable !== false && object.width > 1);
        canvas.setActiveObject(objects[objects.length - 1]);
    });
    await page.keyboard.press('Control+a');
    await expect.poll(() => page.evaluate(() => (window as EditorWindow).__imageExpressCanvas!.getActiveObjects().length)).toBe(2);

    await openFromExport(page, 'Sticker sheet…');
    await expect(summary(page)).toContainText('Sticker scale: ');
    // Capturing must leave the user's selection as it was.
    expect(await page.evaluate(() => (window as EditorWindow).__imageExpressCanvas!.getActiveObjects().length)).toBe(2);

    const dialog = page.getByRole('dialog');
    await dialog.locator('label', { hasText: /^Shape/ }).locator('select').selectOption('contour');
    await dialog.locator('label', { hasText: /^Color/ }).locator('select').selectOption('#ff00ff');

    const png = await download(page, 'PNG');
    expect(png.file).toMatch(/-sheet-3x4\.png$/);
    expect({ width: png.buffer.readUInt32BE(16), height: png.buffer.readUInt32BE(20) }).toEqual({ width: 2550, height: 3300 });

    const pdf = await download(page, 'PDF');
    expect(pdf.buffer.toString('latin1')).toMatch(/\/MediaBox\s*\[\s*0\s+0\s+612\.?\s+792\.?\s*\]/);

    const svg = (await download(page, 'Cut lines (SVG)')).buffer.toString('utf8');
    expect(svg).toContain('width="8.5in" height="11in" viewBox="0 0 2550 3300"');
    expect(svg).toContain('stroke="#ff00ff"');
    expect(svg.match(/<path /g)).toHaveLength(12);
});

test('prints the page at its physical size and answers Ctrl+P', async ({ page }) => {
    // Headless Chromium has no print dialog; record what the print frame holds instead.
    await page.evaluate(() => {
        new MutationObserver((records) => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (!(node instanceof HTMLIFrameElement) || node.id !== 'image-express-print-frame') continue;
                    const frame = node;
                    frame.contentWindow!.print = () => {
                        const image = frame.contentDocument!.querySelector('.page img') as HTMLImageElement;
                        (window as EditorWindow).__printed = {
                            css: frame.contentDocument!.querySelector('style')!.textContent ?? '',
                            width: image.naturalWidth,
                            height: image.naturalHeight,
                        };
                    };
                }
            }
        }).observe(document.body, { childList: true });
    });

    await page.keyboard.press('Control+p');
    await expect(page.getByRole('heading', { name: 'Print' })).toBeVisible({ timeout: 30_000 });
    await expect(printButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(summary(page)).toContainText('Grid: 1 × 1');

    await printButton(page).click();
    await page.waitForFunction(() => Boolean((window as EditorWindow).__printed), null, { timeout: 60_000 });
    const printed = await page.evaluate(() => (window as EditorWindow).__printed!);
    expect(printed.css).toContain('@page { size: 8.5in 11in; margin: 0; }');
    expect({ width: printed.width, height: printed.height }).toEqual({ width: 2550, height: 3300 });

    // The print frame must not swallow the keyboard: Escape still closes the dialog.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
});
