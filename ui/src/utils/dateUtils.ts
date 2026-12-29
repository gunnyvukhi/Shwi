/**
 * ============================================================================
 * Tiện ích định dạng ngày tháng & tính toán lịch tuần
 * ============================================================================
 *
 * File này làm gì:
 * - Định dạng đối tượng `Date` hoặc chuỗi ngày ISO (`YYYY-MM-DD`) thành các kiểu hiển thị thân thiện.
 * - Tính toán ngày thứ Hai đầu tuần, cộng/trừ ngày, xác định thứ trong tuần (0 = Thứ 2 .. 6 = CN)
 *   và tính khoảng cách số ngày giữa hai mốc ngày.
 *
 * Đầu vào (Input):
 * - Đối tượng `Date`, chuỗi ngày chuẩn `'YYYY-MM-DD'` hoặc timestamp ISO.
 * - Số tuần lệch (`weekOffset`), số ngày cộng/trừ (`deltaDays`), chỉ số thứ trong tuần (`0..6`),
 *   và mã ngôn ngữ hiển thị (`locale`, VD: `'vi-VN'`, `'en-US'`).
 *
 * Đầu ra (Output):
 * - Chuỗi ngày `'YYYY-MM-DD'`, chuỗi hiển thị (`'DD/MM/YYYY'`, `'DD/MM'`, `'Dec 2026'`, `'Dec 14, 2026'`).
 * - Đối tượng `Date` của ngày thứ Hai đầu tuần, chỉ số thứ (`0..6`), năm hiện tại, hoặc số ngày chênh lệch.
 *
 * Các hàm chính:
 * - `formatDateIso`: Chuyển `Date` sang chuỗi cục bộ `'YYYY-MM-DD'`.
 * - `getTodayIso`: Trả về ngày hôm nay dạng `'YYYY-MM-DD'`.
 * - `getCurrentYear`: Trả về năm hiện tại (4 chữ số).
 * - `getTodayWeekdaySlot`: Trả về vị trí thứ hôm nay (0 = Thứ 2 .. 6 = CN).
 * - `getMondayOfWeek`: Tìm `Date` lúc 00:00 của ngày thứ Hai thuộc tuần lệch `offsetWeeks`.
 * - `diffCalendarDays`: Tính số ngày chênh lệch (`toIso - fromIso`) theo ngày lịch UTC.
 * - `getDateForWeekSlot`: Lấy chuỗi `'YYYY-MM-DD'` cho ô thứ `dayOfWeek` trong tuần lệch `weekOffset`.
 * - `getWeekMondayIsoForDate`: Lấy ngày thứ Hai `'YYYY-MM-DD'` của tuần chứa `dateIso`.
 * - `shiftDateStr`: Dịch chuyển chuỗi ngày `'YYYY-MM-DD'` thêm/bớt `deltaDays` ngày.
 * - `formatDateDisplay`: Định dạng `'YYYY-MM-DD'` thành `'DD/MM/YYYY'`.
 * - `formatShortDayMonth`: Định dạng `'YYYY-MM-DD'` thành `'DD/MM'`.
 * - `formatShortDay`: Trả về tên thứ rút gọn theo ngôn ngữ và ngày `'DD/MM'`.
 * - `formatJoinedDate`: Định dạng ngày tham gia (tháng rút gọn + năm, VD: `'Dec 2026'`).
 * - `formatShortDate`: Định dạng ngày ngắn gọn theo `locale` (VD: `'Dec 14, 2026'`).
 * ============================================================================
 */

export const WEEKDAY_KEYS = [
    'calendar.weekdayMon',
    'calendar.weekdayTue',
    'calendar.weekdayWed',
    'calendar.weekdayThu',
    'calendar.weekdayFri',
    'calendar.weekdaySat',
    'calendar.weekdaySun'
] as const;

/**
 * Chuyển đối tượng `Date` thành chuỗi ngày theo giờ máy dạng `YYYY-MM-DD`.
 * - Input: `date` (đối tượng `Date`).
 * - Output: Chuỗi ngày `YYYY-MM-DD`.
 */
export function formatDateIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * Lấy ngày hôm nay theo giờ máy dưới dạng `YYYY-MM-DD`.
 * - Input: Không có.
 * - Output: Chuỗi ngày hôm nay `YYYY-MM-DD`.
 */
export function getTodayIso(): string {
    return formatDateIso(new Date());
}

/**
 * Lấy năm hiện tại theo lịch máy (4 chữ số).
 * - Input: Không có.
 * - Output: Số năm hiện tại (ví dụ: 2026).
 */
export function getCurrentYear(): number {
    return new Date().getFullYear();
}

/**
 * Lấy chỉ số thứ trong tuần của hôm nay tính từ 0 (0 = Thứ 2 ... 6 = Chủ nhật).
 * - Input: Không có.
 * - Output: Số nguyên từ 0 đến 6.
 */
export function getTodayWeekdaySlot(): number {
    return (new Date().getDay() + 6) % 7;
}

/**
 * Lấy đối tượng `Date` lúc 00:00 của ngày Thứ Hai thuộc tuần lệch so với tuần này
 * (0 = tuần hiện tại, -1 = tuần trước, +1 = tuần sau).
 * - Input: `offsetWeeks` (số tuần lệch, mặc định 0).
 * - Output: Đối tượng `Date` của ngày Thứ Hai đầu tuần lúc 00:00 giờ máy.
 */
export function getMondayOfWeek(offsetWeeks: number = 0): Date {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - (day === 0 ? 6 : day - 1) + offsetWeeks * 7;
    const monday = new Date(d.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday;
}

/**
 * Tính số ngày chênh lệch (`toIso - fromIso`) theo ngày lịch UTC.
 * - Input: `fromIso` (ngày bắt đầu `YYYY-MM-DD`), `toIso` (ngày kết thúc `YYYY-MM-DD`).
 * - Output: Số ngày chênh lệch dạng số nguyên (trả về 0 nếu chuỗi ngày không hợp lệ).
 */
export function diffCalendarDays(fromIso: string, toIso: string): number {
    const parseUtc = (iso: string): number | null => {
        const parts = iso.split('-').map(Number);
        if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
        return Date.UTC(parts[0], parts[1] - 1, parts[2]);
    };
    const a = parseUtc(fromIso);
    const b = parseUtc(toIso);
    if (a === null || b === null) return 0;
    return Math.floor((b - a) / 86_400_000);
}

/**
 * Lấy chuỗi ngày `YYYY-MM-DD` của một thứ trong tuần thuộc tuần lệch `weekOffset`.
 * - Input: `weekOffset` (số tuần lệch so với tuần này), `dayOfWeek` (vị trí thứ từ 0 đến 6).
 * - Output: Chuỗi ngày `YYYY-MM-DD`.
 */
export function getDateForWeekSlot(weekOffset: number, dayOfWeek: number): string {
    const monday = getMondayOfWeek(weekOffset);
    const slot = new Date(monday);
    slot.setDate(monday.getDate() + dayOfWeek);
    return formatDateIso(slot);
}

/**
 * Lấy chuỗi ngày Thứ Hai (`YYYY-MM-DD`) của tuần chứa ngày `dateIso`.
 * - Input: `dateIso` (chuỗi ngày `YYYY-MM-DD`).
 * - Output: Chuỗi ngày Thứ Hai `YYYY-MM-DD`, hoặc `null` nếu đầu vào không hợp lệ.
 */
export function getWeekMondayIsoForDate(dateIso: string): string | null {
    const parts = dateIso.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = dt.getDay();
    const diff = dt.getDate() - (day === 0 ? 6 : day - 1);
    const monday = new Date(dt.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return formatDateIso(monday);
}

/**
 * Dịch chuyển chuỗi ngày `YYYY-MM-DD` thêm hoặc bớt `deltaDays` ngày.
 * - Input: `dateStr` (chuỗi ngày `YYYY-MM-DD`), `deltaDays` (số ngày cộng/trừ).
 * - Output: Chuỗi ngày mới dạng `YYYY-MM-DD` (nếu `dateStr` sai định dạng sẽ tính từ hôm nay).
 */
export function shiftDateStr(dateStr: string, deltaDays: number): string {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
        ? new Date(`${dateStr}T00:00:00`)
        : new Date();
    const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    base.setDate(base.getDate() + deltaDays);
    return formatDateIso(base);
}

/**
 * Định dạng chuỗi ngày `YYYY-MM-DD` sang `DD/MM/YYYY` để hiển thị.
 * - Input: `dateStr` (chuỗi ngày `YYYY-MM-DD`).
 * - Output: Chuỗi `DD/MM/YYYY` (hoặc giữ nguyên `dateStr` nếu không đúng định dạng).
 */
export function formatDateDisplay(dateStr: string): string {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
}

/**
 * Định dạng chuỗi ngày `YYYY-MM-DD` sang dạng gọn `DD/MM`.
 * - Input: `isoDate` (chuỗi ngày `YYYY-MM-DD`, tùy chọn).
 * - Output: Chuỗi `DD/MM` (hoặc `''` nếu trống, giữ nguyên nếu sai định dạng).
 */
export function formatShortDayMonth(isoDate?: string): string {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
}

/**
 * Chuyển chuỗi `YYYY-MM-DD` thành tên thứ rút gọn theo ngôn ngữ và ngày `DD/MM`.
 * - Input: `dateStr` (chuỗi ngày `YYYY-MM-DD`), `locale` (mã ngôn ngữ, ví dụ `'vi-VN'`, `'en-US'`).
 * - Output: Đối tượng gồm `{ shortDay, displayDate }`.
 */
export function formatShortDay(
    dateStr: string,
    locale: string
): { shortDay: string; displayDate: string } {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { shortDay: dateStr, displayDate: dateStr };
    }
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) {
        return { shortDay: dateStr, displayDate: dateStr };
    }
    const shortDay = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d);
    const displayDate = new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: '2-digit'
    }).format(d);
    return { shortDay, displayDate };
}

/**
 * Định dạng mốc thời gian ISO thành tháng rút gọn + năm theo ngôn ngữ (ví dụ: "Dec 2026").
 * - Input: `iso` (chuỗi thời gian ISO hoặc `null`/`undefined`), `locale` (mã ngôn ngữ hiển thị).
 * - Output: Chuỗi tháng + năm đã định dạng, hoặc `null` nếu không hợp lệ.
 */
export function formatJoinedDate(iso: string | null | undefined, locale: string): string | null {
    if (!iso) return null;
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(parsed);
}

/**
 * Định dạng ngày hoặc mốc thời gian ISO thành ngày ngắn gọn theo ngôn ngữ (ví dụ: "Dec 14, 2026").
 * - Input: `iso` (chuỗi ngày/thời gian ISO hoặc `null`/`undefined`), `locale` (mã ngôn ngữ hiển thị).
 * - Output: Chuỗi ngày đã định dạng, `'--'` nếu rỗng, hoặc giữ nguyên `iso` nếu không đọc được.
 */
export function formatShortDate(iso: string | null | undefined, locale: string): string {
    if (!iso) return '--';
    const normalized = iso.length === 10 ? `${iso}T00:00:00` : iso;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) return iso;
    return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    }).format(parsed);
}
