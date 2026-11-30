import { useEffect } from 'react';

/**
 * Ctrl/Cmd+P opens the app's print dialog instead of the browser's, which would
 * print the editor chrome rather than the page being designed.
 */
export function usePrintShortcut(openPrint: (kind: 'print') => void | Promise<void>) {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'p') return;
            event.preventDefault();
            if (!event.repeat) void openPrint('print');
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [openPrint]);
}
