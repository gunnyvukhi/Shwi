const resetCallbacks = new Set<() => void>();

const USER_SCOPED_SESSION_KEYS = [
  'shwi_workout_store_v1',
  'shwi_nutrition_store_v1',
  'shwi_ui_prefs_v1',
];

const USER_SCOPED_LOCAL_KEYS = [
  'shwi_active_workout_session_v1',
  'shwi_offline_mutation_queue_v1',
  'shwi_cross_tab_event_v1',
];

/**
 * Đăng ký hàm dọn dẹp state của một store khi người dùng đăng xuất hoặc đổi tài khoản.
 * - Input: `fn` (callback đặt lại state về rỗng).
 * - Output: Không trả về.
 */
export function registerStoreReset(fn: () => void): void {
  resetCallbacks.add(fn);
}

/**
 * Thực thi toàn bộ callback đặt lại store và xóa sạch các khóa dữ liệu cá nhân trong `sessionStorage`/`localStorage`.
 * - Input: Không có.
 * - Output: Không trả về.
 */
export function runAllStoreResets(): void {
  for (const fn of resetCallbacks) {
    try {
      fn();
    } catch {
      // Bỏ qua lỗi từ từng store riêng lẻ để các store còn lại vẫn được dọn sạch
    }
  }

  if (typeof window !== 'undefined') {
    try {
      for (const key of USER_SCOPED_SESSION_KEYS) {
        sessionStorage.removeItem(key);
      }
      for (const key of USER_SCOPED_LOCAL_KEYS) {
        localStorage.removeItem(key);
      }
    } catch {
      // Bỏ qua lỗi truy cập storage của trình duyệt
    }
  }
}
