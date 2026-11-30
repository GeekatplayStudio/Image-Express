/**
 * App-wide print service.
 *
 * Prints one or more page images at an exact physical size through the system
 * print dialog — in the browser and in the Electron desktop shell alike, since
 * both honour `window.print()` on a frame.
 *
 * The pages are laid out in a hidden, same-origin iframe rather than in the app
 * document: the app shell (canvas, panels, modals) never has to be hidden with
 * print CSS, and `@page { size }` can be set per job without touching global
 * styles. Each page image fills its sheet edge to edge; the printer's own
 * unprintable margin is the only thing that can clip it.
 */

export type PrintPage = {
    /** Image URL — blob:, data: or same-origin. */
    src: string;
    widthIn: number;
    heightIn: number;
};

export type PrintOptions = {
    /** Shown in the print dialog and used as the default "Save as PDF" file name. */
    title?: string;
};

const FRAME_ID = 'image-express-print-frame';
/** Some engines never fire `afterprint` for frames; do not leak the iframe forever. */
const CLEANUP_FALLBACK_MS = 10 * 60 * 1000;

function pageCss(page: PrintPage): string {
    const size = `${page.widthIn}in ${page.heightIn}in`;
    return [
        `@page { size: ${size}; margin: 0; }`,
        'html, body { margin: 0; padding: 0; background: #fff; }',
        '* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
        `.page { width: ${page.widthIn}in; height: ${page.heightIn}in; overflow: hidden; break-after: page; page-break-after: always; }`,
        '.page:last-child { break-after: auto; page-break-after: auto; }',
        '.page img { display: block; width: 100%; height: 100%; }',
    ].join('\n');
}

function waitForImage(image: HTMLImageElement): Promise<void> {
    if (image.complete && image.naturalWidth > 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('A page image could not be loaded for printing.'));
    });
}

/**
 * Open the system print dialog for the given pages. Resolves once the dialog
 * has been dismissed (printed or cancelled) where `print()` blocks, and
 * otherwise as soon as the dialog has been requested.
 */
export async function printImagePages(pages: PrintPage[], options: PrintOptions = {}): Promise<void> {
    if (typeof window === 'undefined' || pages.length === 0) return;

    document.getElementById(FRAME_ID)?.remove();
    const frame = document.createElement('iframe');
    frame.id = FRAME_ID;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // Off-screen rather than display:none — a non-rendered frame prints blank in some engines.
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(frame);

    const frameWindow = frame.contentWindow;
    const frameDocument = frame.contentDocument;
    if (!frameWindow || !frameDocument) {
        frame.remove();
        throw new Error('Printing is not available in this window.');
    }

    frameDocument.title = options.title || document.title;
    const style = frameDocument.createElement('style');
    style.textContent = pageCss(pages[0]);
    frameDocument.head.appendChild(style);

    const images = pages.map((page) => {
        const sheet = frameDocument.createElement('div');
        sheet.className = 'page';
        const image = frameDocument.createElement('img');
        image.alt = '';
        image.src = page.src;
        sheet.appendChild(image);
        frameDocument.body.appendChild(sheet);
        return image;
    });

    try {
        await Promise.all(images.map(waitForImage));
        // Decoding up front avoids a blank first page when the dialog renders immediately.
        await Promise.all(images.map((image) => image.decode?.().catch(() => undefined)));
    } catch (error) {
        frame.remove();
        throw error;
    }

    // Let the print pipeline release the frame before it is removed.
    const cleanup = () => window.setTimeout(() => frame.remove(), 500);
    const fallback = window.setTimeout(cleanup, CLEANUP_FALLBACK_MS);
    frameWindow.addEventListener('afterprint', () => {
        window.clearTimeout(fallback);
        cleanup();
    }, { once: true });
    // The frame is deliberately not focused: printing a frame does not need it, and taking
    // focus would leave the app's keyboard shortcuts dead until the frame is removed.
    // Blocks until the dialog closes in Chromium; returns at once elsewhere. Either way the
    // caller is released here and the frame outlives the call until `afterprint`.
    frameWindow.print();
}
