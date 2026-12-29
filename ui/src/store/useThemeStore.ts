import { create } from 'zustand';

interface ThemeState {
  isDarkTheme: boolean;
  toggleTheme: () => void;
  setDarkTheme: (isDark: boolean) => void;
}

const STORAGE_KEY = 'shwi_theme';

/**
 * Lấy giao diện sáng/tối mặc định từ `localStorage` khi khởi tạo ứng dụng.
 * - Input: Không có.
 * - Output: `true` nếu đang chọn chế độ tối (hoặc chưa lưu), `false` nếu chọn chế độ sáng.
 */
const getInitialTheme = (): boolean => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved !== null ? saved === 'dark' : true;
    } catch {
      return true;
    }
  }
  return true;
};

/**
 * Đồng bộ thuộc tính giao diện lên thẻ gốc `document.documentElement` để CSS áp dụng màu tương ứng.
 * - Input: `isDark` (`true` cho chế độ tối, `false` cho chế độ sáng).
 * - Output: Không trả về; cập nhật `dataset.theme` và `style.colorScheme` trên `<html>`.
 */
const syncDocumentTheme = (isDark: boolean): void => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = isDark ? 'dark' : 'light';
  root.style.colorScheme = isDark ? 'dark' : 'light';
};

const initialIsDark = getInitialTheme();
syncDocumentTheme(initialIsDark);

/**
 * Store Zustand quản lý trạng thái chế độ sáng/tối của toàn bộ giao diện.
 * - Input: Không có (khởi tạo từ giá trị đã lưu trong `localStorage`).
 * - Output: Hook Zustand cung cấp `isDarkTheme`, `toggleTheme` và `setDarkTheme`.
 */
export const useThemeStore = create<ThemeState>((set) => ({
  isDarkTheme: initialIsDark,

  /**
   * Chuyển đổi qua lại giữa chế độ tối và chế độ sáng, đồng thời lưu lại vào `localStorage`.
   * - Input: Không có.
   * - Output: Không trả về; cập nhật DOM và state `isDarkTheme`.
   */
  toggleTheme: () => {
    set((state) => {
      const next = !state.isDarkTheme;
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          localStorage.setItem(STORAGE_KEY, next ? 'dark' : 'light');
        } catch {
          // Bỏ qua lỗi lưu theme vào localStorage
        }
      }
      syncDocumentTheme(next);
      return { isDarkTheme: next };
    });
  },

  /**
   * Đặt trực tiếp chế độ tối hoặc sáng, lưu vào `localStorage` và cập nhật lên DOM.
   * - Input: `isDark` (`true` để bật chế độ tối, `false` để bật chế độ sáng).
   * - Output: Không trả về; cập nhật `localStorage`, DOM và state `isDarkTheme`.
   */
  setDarkTheme: (isDark: boolean) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
      } catch {
        // Bỏ qua lỗi lưu theme vào localStorage
      }
    }
    syncDocumentTheme(isDark);
    set({ isDarkTheme: isDark });
  },
}));

export default useThemeStore;
