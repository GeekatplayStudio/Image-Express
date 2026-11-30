import { printImagePages } from '../printImagePages';

describe('printImagePages', () => {
    afterEach(() => {
        document.getElementById('image-express-print-frame')?.remove();
        jest.restoreAllMocks();
    });

    it('lays the page out at its physical size in a hidden frame and opens the print dialog', async () => {
        const print = jest.fn();
        const appendChild = document.body.appendChild.bind(document.body);
        jest.spyOn(document.body, 'appendChild').mockImplementation((node) => {
            const result = appendChild(node);
            if (node instanceof HTMLIFrameElement && node.contentWindow) {
                Object.defineProperty(node.contentWindow, 'print', { value: print, configurable: true });
                // jsdom never loads images; report the frame's own images as already decoded.
                const imagePrototype = (node.contentWindow as unknown as typeof globalThis).HTMLImageElement.prototype;
                Object.defineProperty(imagePrototype, 'complete', { get: () => true, configurable: true });
                Object.defineProperty(imagePrototype, 'naturalWidth', { get: () => 10, configurable: true });
            }
            return result;
        });

        await printImagePages([{ src: 'data:image/png;base64,AAAA', widthIn: 8.5, heightIn: 11 }], { title: 'Sheet' });

        const frame = document.getElementById('image-express-print-frame') as HTMLIFrameElement;
        expect(frame).not.toBeNull();
        const doc = frame.contentDocument as Document;
        expect(doc.title).toBe('Sheet');
        expect(doc.querySelector('style')?.textContent).toContain('@page { size: 8.5in 11in; margin: 0; }');
        expect(doc.querySelectorAll('.page img')).toHaveLength(1);
        expect(print).toHaveBeenCalledTimes(1);
    });

    it('does nothing when there are no pages', async () => {
        await printImagePages([]);
        expect(document.getElementById('image-express-print-frame')).toBeNull();
    });
});
