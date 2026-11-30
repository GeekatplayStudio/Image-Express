import CricutExportModal from '@/components/Editor/CricutExportModal';
import EmbroideryExportModal from '@/components/Editor/EmbroideryExportModal';
import type { StickerSheetRequest } from '@/components/Editor/stickerSheetCapture';
import StickerSheetModal from '@/features/fabrication/stickerSheet/ui/StickerSheetModal';

export type FabricationExportKind = 'embroidery' | 'cricut' | 'stickers' | 'print';

export type FabricationExportState =
    | { kind: 'embroidery' | 'cricut'; sourceDataUrl: string }
    | ({ kind: 'stickers' | 'print' } & StickerSheetRequest)
    | null;

export default function EditorFabricationExportModals({
    exportState,
    designName,
    onClose,
}: {
    exportState: FabricationExportState;
    designName: string;
    onClose: () => void;
}) {
    if (!exportState) return null;
    if ('stickers' in exportState) {
        return (
            <StickerSheetModal
                mode={exportState.kind}
                stickers={exportState.stickers}
                artboard={exportState.artboard}
                designName={designName}
                onClose={onClose}
            />
        );
    }
    return exportState.kind === 'cricut' ? (
        <CricutExportModal sourceDataUrl={exportState.sourceDataUrl} designName={designName} onClose={onClose} />
    ) : (
        <EmbroideryExportModal sourceDataUrl={exportState.sourceDataUrl} designName={designName} onClose={onClose} />
    );
}
