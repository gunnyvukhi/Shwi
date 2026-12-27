/**
 * ============================================================================
 * Tiện ích làm tròn số & chuyển đổi dữ liệu số cho ô nhập liệu (Form)
 * ============================================================================
 *
 * File này làm gì:
 * - Làm tròn số thập phân và chuyển đổi qua lại giữa giá trị số/mã cố định trong code
 *   với chuỗi text dùng cho các ô `<input>` và `<select>` trên form.
 *
 * Đầu vào (Input):
 * - Giá trị số (`number | null | undefined`), chuỗi nhập từ ô input (`string`),
 *   hoặc mã cố định 3 trạng thái (`0 | 1 | 2`).
 *
 * Đầu ra (Output):
 * - Số đã làm tròn 1 chữ số thập phân (`number`).
 * - Chuỗi hiển thị trong input (`''` nếu trống/không hợp lệ), số đã đọc (`number | null | NaN`),
 *   hoặc chuỗi `'0' | '1' | '2'` dùng cho thẻ `<select>`.
 *
 * Các hàm chính:
 * - `round1`: Làm tròn số đến 1 chữ số thập phân.
 * - `numToInputString`: Chuyển số thành chuỗi cho ô input (trả `''` nếu thiếu/không hợp lệ).
 * - `parseOptionalNumber`: Đọc chuỗi nhập tùy chọn (`null` nếu rỗng, `NaN` nếu sai định dạng).
 * - `enumCodeToFormString`: Chuẩn hóa mã cố định (0, 1, 2) thành `'0' | '1' | '2'`.
 * - `goalCodeToFormString`: Tên gọi khác chuẩn hóa mã mục tiêu thể hình cho form.
 * - `genderCodeToFormString`: Tên gọi khác chuẩn hóa mã giới tính cho form.
 * ============================================================================
 */

/**
 * Làm tròn một số đến 1 chữ số thập phân.
 * - Input: `val` (giá trị số cần làm tròn).
 * - Output: Số đã làm tròn 1 chữ số thập phân.
 */
export const round1 = (val: number): number => Math.round(val * 10) / 10;

/**
 * Chuyển giá trị số hữu hạn thành chuỗi cho ô nhập liệu, trả về `''` nếu thiếu hoặc không hợp lệ.
 * - Input: `val` (số, `null` hoặc `undefined`).
 * - Output: Chuỗi số tương ứng hoặc `''`.
 */
export function numToInputString(val: number | null | undefined): string {
    if (val === null || val === undefined || !Number.isFinite(val)) return '';
    return String(val);
}

/**
 * Đọc chuỗi số không bắt buộc từ ô nhập liệu trên form.
 * - Input: `raw` (chuỗi văn bản người dùng nhập).
 * - Output: `null` nếu để trống, số hữu hạn nếu hợp lệ, hoặc `NaN` nếu không phải số.
 */
export function parseOptionalNumber(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/**
 * Chuẩn hóa mã cố định 3 trạng thái (0, 1, 2) thành chuỗi giá trị cho thẻ chọn trên form.
 * - Input: `code` (mã số `0 | 1 | 2`, `null` hoặc `undefined`).
 * - Output: Chuỗi `'0'`, `'1'` hoặc `'2'` (mặc định `'0'`).
 */
export function enumCodeToFormString(code: number | null | undefined): string {
    if (code === 1) return '1';
    if (code === 2) return '2';
    return '0';
}

export const goalCodeToFormString = enumCodeToFormString;
export const genderCodeToFormString = enumCodeToFormString;
