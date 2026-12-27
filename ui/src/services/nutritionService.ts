import type {
  CreateMealPayload,
  DailyNutritionSummary,
  FoodCatalogItem,
  MealLogItem,
  NutritionTargets,
  UpdateMealPayload,
  WeeklyNutritionPoint,
} from '../types/nutrition';
import { searchLocalFoods } from '../utils/nutritionEstimator';
import { buildAuthHeaders, createHttpError, parseJsonSafe, USER_API } from './apiClient';

export const nutritionService = {
  /**
   * Lấy thống kê dinh dưỡng theo ngày và lịch sử nhiều ngày gần nhất từ API.
   */
  async getDailyNutrition(
    dateStr: string,
    days = 7
  ): Promise<{ nutrition: DailyNutritionSummary; weeklyHistory: WeeklyNutritionPoint[] }> {
    const params = new URLSearchParams({ date: dateStr, days: String(days) });
    const res = await fetch(`${USER_API}/meals?${params.toString()}`, {
      method: 'GET',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to load daily nutrition'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      nutrition: data.nutrition as DailyNutritionSummary,
      weeklyHistory: Array.isArray(data.weeklyHistory)
        ? (data.weeklyHistory as WeeklyNutritionPoint[])
        : [],
    };
  },

  /**
   * Tìm kiếm món ăn từ API, tự dùng danh sách cục bộ làm giá trị dự phòng nếu lỗi mạng hoặc API thất bại.
   */
  async searchFoods(query: string, limit = 10): Promise<FoodCatalogItem[]> {
    try {
      const params = new URLSearchParams({ q: query, limit: String(limit) });
      const res = await fetch(`${USER_API}/foods?${params.toString()}`, {
        method: 'GET',
        headers: buildAuthHeaders(),
      });
      if (!res.ok) throw createHttpError('Food search failed', res.status);
      const data = await parseJsonSafe(res);
      if (Array.isArray(data.foods)) {
        return data.foods as FoodCatalogItem[];
      }
      return searchLocalFoods(query, limit);
    } catch {
      return searchLocalFoods(query, limit);
    }
  },

  /**
   * Ghi nhận một bữa ăn mới qua API.
   */
  async logMeal(payload: CreateMealPayload): Promise<{
    log: MealLogItem;
    todayNutrition: DailyNutritionSummary;
    weeklyHistory: WeeklyNutritionPoint[];
  }> {
    const res = await fetch(`${USER_API}/meals`, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to log meal'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      log: data.log as MealLogItem,
      todayNutrition: data.todayNutrition as DailyNutritionSummary,
      weeklyHistory: Array.isArray(data.weeklyHistory)
        ? (data.weeklyHistory as WeeklyNutritionPoint[])
        : [],
    };
  },

  /**
   * Cập nhật thông tin một bữa ăn đã lưu.
   */
  async updateMeal(
    mealId: number,
    payload: UpdateMealPayload
  ): Promise<{
    log: MealLogItem;
    todayNutrition: DailyNutritionSummary;
    weeklyHistory: WeeklyNutritionPoint[];
  }> {
    const res = await fetch(`${USER_API}/meals/${mealId}`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to update meal'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      log: data.log as MealLogItem,
      todayNutrition: data.todayNutrition as DailyNutritionSummary,
      weeklyHistory: Array.isArray(data.weeklyHistory)
        ? (data.weeklyHistory as WeeklyNutritionPoint[])
        : [],
    };
  },

  /**
   * Xóa một bữa ăn theo ID.
   */
  async deleteMeal(
    mealId: number
  ): Promise<{
    todayNutrition: DailyNutritionSummary;
    weeklyHistory: WeeklyNutritionPoint[];
  }> {
    const res = await fetch(`${USER_API}/meals/${mealId}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to delete meal'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      todayNutrition: data.todayNutrition as DailyNutritionSummary,
      weeklyHistory: Array.isArray(data.weeklyHistory)
        ? (data.weeklyHistory as WeeklyNutritionPoint[])
        : [],
    };
  },

  /**
   * Lưu mục tiêu calo và tỷ lệ đạm, tinh bột, chất béo (hoặc đặt lại về mặc định) lên API.
   */
  async saveMacroTargets(payload: {
    targetCalories?: number;
    targetProtein?: number;
    targetCarbs?: number;
    targetFat?: number;
    resetNutritionTargets?: boolean;
  }): Promise<{ targets: NutritionTargets }> {
    const res = await fetch(`${USER_API}/profile/target`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to save nutrition targets'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return { targets: data.targets as NutritionTargets };
  },
};
