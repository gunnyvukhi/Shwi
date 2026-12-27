/**
 * Hook tự động đóng menu/popover khi click ra ngoài hoặc nhấn phím Escape (kèm khôi phục focus).
 * - Đầu vào: Trạng thái mở `isOpen`, callback `onClose`, ref khung chứa và ref nút kích hoạt.
 * - Đầu ra: Không trả về; tự gắn và dọn dẹp sự kiện `mousedown` / `keydown`.
 */
import { useEffect, type RefObject } from 'react';

export function useDismissiblePopover(
    isOpen: boolean,
    onClose: () => void,
    containerRef: RefObject<HTMLDivElement | null>,
    triggerRef: RefObject<HTMLButtonElement | null>
): void {
    useEffect(() => {
        if (!isOpen) return;

        const handlePointerDown = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
                triggerRef.current?.focus();
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen, onClose, containerRef, triggerRef]);
}
