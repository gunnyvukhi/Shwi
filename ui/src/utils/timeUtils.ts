/**
 * ============================================================================
 * Tiện ích định dạng thời gian, giờ trong ngày & đồng hồ đếm
 * ============================================================================
 *
 * File này làm gì:
 * - Chuyển đổi qua lại giữa thời lượng dạng chữ (`'1h30m'`), tổng số phút, tổng số giây
 *   và chuỗi đồng hồ hiển thị trên giao diện (thời gian tập, thời gian ngủ, giờ ăn).
 *
 * Đầu vào (Input):
 * - Chuỗi thời lượng (VD: `'1h30m'`, `'45m'`, `'2h'`), tổng số phút (`number`),
 *   tổng số giây (`number`), hoặc chuỗi giờ thô từ API (`'HH:MM:SS'`).
 *
 * Đầu ra (Output):
 * - Tổng số phút (`number`), chuỗi thời lượng gọn (`'1h15m'`, `'45m'`),
 *   đồng hồ đếm (`'MM:SS'` hoặc `'HH:MM:SS'`), hoặc chuỗi giờ hiện tại / giờ rút gọn `'HH:MM'`.
 *
 * Các hàm chính:
 * - `parseTimeToMinutes`: Chuyển chuỗi thời gian (VD: `'1h30m'`) thành tổng số phút.
 * - `formatMinutesToHhMm`: Định dạng số phút thành chuỗi `'XhYm'` hoặc `'Ym'`.
 * - `formatDurationClock`: Định dạng số giây thành đồng hồ `'MM:SS'` hoặc `'HH:MM:SS'`.
 * - `getCurrentTimeHHMM`: Lấy giờ hiện tại dạng `'HH:MM'`.
 * - `formatTimeShort`: Cắt chuỗi giờ từ API (VD: `'07:30:00'`) về `'HH:MM'`.
 * ============================================================================
 */

/**
 * Chuyển đổi chuỗi thời gian (ví dụ: `'1h30m'`, `'45m'`, `'2h'`) thành tổng số phút.
 * - Input: `timeStr` (chuỗi thời lượng cần chuyển đổi).
 * - Output: Tổng số phút dạng số (trả về 0 nếu chuỗi rỗng hoặc không đọc được).
 */
export const parseTimeToMinutes = (timeStr: string): number => {
    if (!timeStr) return 0;
    let totalMinutes = 0;
    const hoursMatch = timeStr.match(/(\d+)\s*h/i);
    const minsMatch = timeStr.match(/(\d+)\s*m/i);

    if (hoursMatch) totalMinutes += parseInt(hoursMatch[1], 10) * 60;
    if (minsMatch) totalMinutes += parseInt(minsMatch[1], 10);
    if (!hoursMatch && !minsMatch) {
        const num = parseFloat(timeStr);
        if (!isNaN(num)) totalMinutes = num;
    }
    return totalMinutes;
};

/**
 * Định dạng số phút thành chuỗi thời lượng gọn dạng `'--h--m'` hoặc `'--m'` (nếu dưới 1 giờ).
 * Ví dụ: 15 -> `'15m'`, 75 -> `'1h15m'`, 0 -> `'0m'`.
 * - Input: `mins` (tổng số phút).
 * - Output: Chuỗi thời lượng đã định dạng (`'0m'` nếu nhỏ hơn hoặc bằng 0).
 */
export const formatMinutesToHhMm = (mins: number): string => {
    if (!mins || mins <= 0) return '0m';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    return `${h}h${m}m`;
};

/**
 * Định dạng tổng số giây thành chuỗi đồng hồ đếm `MM:SS` hoặc `HH:MM:SS`.
 * - Input: `totalSeconds` (tổng số giây).
 * - Output: Chuỗi đồng hồ `HH:MM:SS` (nếu từ 1 giờ trở lên) hoặc `MM:SS`.
 */
export function formatDurationClock(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Lấy thời gian hiện tại theo giờ máy dưới dạng `HH:MM`.
 * - Input: Không có.
 * - Output: Chuỗi giờ phút `HH:MM`.
 */
export function getCurrentTimeHHMM(): string {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Cắt ngắn chuỗi giờ (ví dụ `HH:MM:SS`) về dạng `HH:MM`.
 * - Input: `rawTime` (chuỗi giờ thô, tùy chọn).
 * - Output: Chuỗi `HH:MM`, hoặc `''` nếu đầu vào rỗng.
 */
export function formatTimeShort(rawTime?: string): string {
    if (!rawTime) return '';
    return rawTime.slice(0, 5);
}
