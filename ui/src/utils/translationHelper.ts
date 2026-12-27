/**
 * ============================================================================
 * Bộ tra cứu bản dịch đa ngôn ngữ (i18n) & chèn tham số động
 * ============================================================================
 *
 * File này làm gì:
 * - Tra cứu chuỗi văn bản theo mã ngôn ngữ và khóa dạng đường dẫn chấm (dot-path).
 * - Tự động thay thế các biến giữ chỗ dạng `{tenBien}` bằng giá trị thực tế.
 *
 * Đầu vào (Input):
 * - `lang`: Mã ngôn ngữ hiện tại (`'vi' | 'en'`).
 * - `path`: Đường dẫn khóa dịch dạng chấm (VD: `'workout.restSeconds'`).
 * - `params`: Object tham số tùy chọn để chèn vào chuỗi dịch (VD: `{ val: 90 }`).
 *
 * Đầu ra (Output):
 * - Chuỗi văn bản đã được dịch và điền giá trị tham số (nếu thiếu bản dịch ở ngôn ngữ
 *   hiện tại sẽ tự động lấy bản tiếng Anh; nếu vẫn không có sẽ trả về chính `path`).
 *
 * Các hàm chính:
 * - `translateHelper`: Thực hiện tra cứu khóa dịch đa ngôn ngữ và chèn giá trị vào biến giữ chỗ `{param}`.
 * ============================================================================
 */

import { translations, type Language } from '../i18n/translations';

/**
 * Tra cứu khóa dịch dạng đường dẫn chấm theo ngôn ngữ `lang` (mặc định dùng tiếng Anh nếu thiếu)
 * và thay thế các biến giữ chỗ `{param}`.
 * - Input: `lang` (mã ngôn ngữ), `path` (đường dẫn khóa dịch), `params` (tham số thay thế tùy chọn).
 * - Output: Chuỗi văn bản đã dịch (hoặc trả về chính `path` nếu không tìm thấy bản dịch).
 */
export const translateHelper = (
    lang: Language,
    path: string,
    params?: Record<string, string | number>
): string => {
    const keys = path.split('.');
    let current: unknown = translations[lang] || translations['en'];

    for (const key of keys) {
        if (current && typeof current === 'object' && key in current) {
            current = (current as Record<string, unknown>)[key];
        } else {
            let fallback: unknown = translations['en'];
            for (const k of keys) {
                if (fallback && typeof fallback === 'object' && k in fallback) {
                    fallback = (fallback as Record<string, unknown>)[k];
                } else {
                    return path;
                }
            }
            current = fallback;
            break;
        }
    }

    if (typeof current !== 'string') {
        return path;
    }

    let result = current;
    if (params) {
        Object.entries(params).forEach(([paramKey, paramVal]) => {
            result = result.split(`{${paramKey}}`).join(String(paramVal));
        });
    }

    return result;
};
