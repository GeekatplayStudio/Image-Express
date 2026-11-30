import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { downloadStickerSheetPdf, loadStickerImages, printStickerSheet } from '../application/stickerSheetOutput';
import StickerSheetModal from '../ui/StickerSheetModal';

jest.mock('../application/stickerSheetOutput', () => ({
    loadStickerImages: jest.fn(),
    printStickerSheet: jest.fn(),
    downloadStickerSheetPdf: jest.fn(),
    downloadStickerSheetPng: jest.fn(),
    downloadStickerCutSvg: jest.fn(),
}));

// jsdom cannot rasterise; the renderer and tracer have their own geometry tests.
jest.mock('../ui/StickerSheetPreview', () => ({ __esModule: true, default: () => null }));
jest.mock('../domain/stickerContour', () => ({ traceStickerContour: () => [] }));

const mockedLoad = jest.mocked(loadStickerImages);
const mockedPrint = jest.mocked(printStickerSheet);
const mockedPdf = jest.mocked(downloadStickerSheetPdf);

const sticker = { id: 'sticker-0', name: 'Badge', dataUrl: 'data:image/png;base64,AAAA', width: 600, height: 600, detail: 4 };
const artboard = { width: 1080, height: 1080 };

describe('StickerSheetModal', () => {
    beforeEach(() => {
        window.localStorage.clear();
        mockedLoad.mockReset().mockResolvedValue([document.createElement('img')]);
        mockedPrint.mockReset().mockResolvedValue(undefined);
        mockedPdf.mockReset().mockResolvedValue(undefined);
    });

    it('opens as a 3 × 4 sticker grid with cut lines and prints the computed sheet', async () => {
        render(<StickerSheetModal mode="stickers" stickers={[sticker]} artboard={artboard} designName="Badge" onClose={jest.fn()} />);

        expect(screen.getByRole('heading', { name: 'Sticker sheet' })).toBeInTheDocument();
        expect(screen.getByText('Grid: 3 × 4 = 12 stickers')).toBeInTheDocument();
        const printButton = screen.getByRole('button', { name: 'Print' });
        await waitFor(() => expect(printButton).toBeEnabled());
        fireEvent.click(printButton);

        await waitFor(() => expect(mockedPrint).toHaveBeenCalledTimes(1));
        const job = mockedPrint.mock.calls[0][0];
        expect(job.ppi).toBe(300);
        expect(job.designName).toBe('Badge');
        expect(job.layout).toMatchObject({ ok: true, pageW: 2550, pageH: 3300, cols: 3, rows: 4, tight: true });
        expect(job.params).toMatchObject({ cutLines: true, cutShape: 'grid', cutMarks: true });
    });

    it('applies the auto grid for the wanted copies and exports a PDF', async () => {
        render(<StickerSheetModal mode="stickers" stickers={[sticker]} artboard={artboard} designName="Badge" onClose={jest.fn()} />);

        fireEvent.change(screen.getByLabelText('Copies wanted'), { target: { value: '6' } });
        fireEvent.click(screen.getByRole('button', { name: /Auto: biggest stickers/ }));
        expect(screen.getByText('Grid: 2 × 3 = 6 stickers')).toBeInTheDocument();

        const pdfButton = screen.getByRole('button', { name: 'PDF' });
        await waitFor(() => expect(pdfButton).toBeEnabled());
        fireEvent.click(pdfButton);
        await waitFor(() => expect(mockedPdf).toHaveBeenCalledTimes(1));
        expect(mockedPdf.mock.calls[0][0].layout).toMatchObject({ cols: 2, rows: 3 });
    });

    it('opens print mode as a single uncut page and reports invalid setups', async () => {
        render(<StickerSheetModal mode="print" stickers={[sticker]} artboard={artboard} designName="Poster" onClose={jest.fn()} />);

        expect(screen.getByRole('heading', { name: 'Print' })).toBeInTheDocument();
        expect(screen.getByText('Grid: 1 × 1 = 1 stickers')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Cut lines \(SVG\)/ })).toBeDisabled();

        await waitFor(() => expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled());

        // The unit suffix is part of the field's label, hence the pattern.
        fireEvent.change(screen.getByLabelText(/Page margin/), { target: { value: '9' } });
        expect(screen.getByText('Margins and gaps are larger than the page.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
    });

    it('remembers paper and cut settings for the next job but not the grid', async () => {
        const first = render(<StickerSheetModal mode="stickers" stickers={[sticker]} artboard={artboard} designName="Badge" onClose={jest.fn()} />);
        fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'contour' } });
        fireEvent.change(screen.getByLabelText('Columns'), { target: { value: '5' } });
        await waitFor(() => expect(window.localStorage.getItem('image-express.sticker-sheet.stickers.v1')).toContain('"cutShape":"contour"'));
        first.unmount();

        render(<StickerSheetModal mode="stickers" stickers={[sticker]} artboard={artboard} designName="Badge" onClose={jest.fn()} />);
        expect(screen.getByLabelText('Shape')).toHaveValue('contour');
        expect(screen.getByLabelText('Columns')).toHaveValue(3);
    });
});
