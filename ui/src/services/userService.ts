
import type { DailyNutritionSummary, WeeklyNutritionPoint } from '../types/nutrition';
import type { User } from '../types/user';
import type { ApiWorkoutLog, ApiWorkoutPlan, ApiWorkoutScheduleResponse } from '../types/workout';
import { AUTH_API, buildAuthHeaders, createHttpError, parseJsonSafe, USER_API } from './apiClient';

export interface ProfileUpdatePayload {
  name?: string;
  bio?: string;
  phone?: string;
  gender?: number | string | null;
  yob?: number | null;
  fitnessGoal?: number | string | null;
  targetWeight?: number | null;
  targetSteps?: number | null;
  currentWeight?: number | null;
  weight?: number | null;
  height?: number | null;
  bodyFat?: number | null;
  muscleMass?: number | null;
  targetCalories?: number | null;
  targetProtein?: number | null;
  targetCarbs?: number | null;
  targetFat?: number | null;
  resetNutritionTargets?: boolean;
  rhr?: number | null;
}

export interface CompletedWorkoutsPage {
  workoutLogs: ApiWorkoutLog[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextOffset: number | null;
}

export interface BootstrapResponse {
  today: string;
  user: User;
  workoutSchedule: ApiWorkoutScheduleResponse;
  workoutPlans: {
    activePlanId: number | null;
    plans: ApiWorkoutPlan[];
  };
  completedWorkouts: CompletedWorkoutsPage;
  nutrition: {
    summary: DailyNutritionSummary;
    weeklyHistory: WeeklyNutritionPoint[];
  };
}

export interface BodyConditionItem {
  id?: number;
  userId?: string;
  weight: number;
  height?: number | null;
  bmi?: number | null;
  bodyFat?: number | null;
  muscleMass?: number | null;
  date?: string | null;
  loggedAt?: string | null;
  createdAt?: string | null;
}

export const userService = {

  /**
   * Tải gộp toàn bộ dữ liệu khởi tạo (hồ sơ, movement, lịch tập tuần, kế hoạch, lịch sử buổi tập và dinh dưỡng) trong 1 request.
   */
  async getBootstrap(params: {
    today: string;
    startDate: string;
    endDate: string;
    nutritionDays?: number;
    completedLimit?: number;
  }): Promise<BootstrapResponse> {
    const query = new URLSearchParams({
      today: params.today,
      startDate: params.startDate,
      endDate: params.endDate,
      nutritionDays: String(params.nutritionDays ?? 7),
      completedLimit: String(params.completedLimit ?? 50),
    });
    const res = await fetch(`${USER_API}/bootstrap?${query.toString()}`, {
      method: 'GET',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to bootstrap user data'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return data as unknown as BootstrapResponse;
  },

  /**
   * Lấy thông tin đầy đủ của người dùng đang đăng nhập dựa trên token hiện tại.
   */
  async getMe(): Promise<User> {
    const res = await fetch(`${USER_API}/me`, {
      method: 'GET',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to authenticate token'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return data as unknown as User;
  },

  /**
   * Cập nhật thông tin hồ sơ cá nhân của người dùng lên API.
   */
  async updateProfile(payload: ProfileUpdatePayload): Promise<User> {
    const res = await fetch(`${USER_API}/profile`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to update profile'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return (data.fullUser as User | undefined) ?? (await this.getMe());
  },

  /**
   * Tải ảnh đại diện hoặc ảnh bìa trực tiếp lên Cloudinary qua API.
   */
  async uploadMedia(file: File, type: 'avatar' | 'wallpaper'): Promise<{ url: string; user: User }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);

    const res = await fetch(`${USER_API}/upload-media`, {
      method: 'POST',
      headers: buildAuthHeaders(false),
      body: formData
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to upload media'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      url: String(data.url || ''),
      user: (data.fullUser as User | undefined) ?? (await this.getMe()),
    };
  },

  /**
   * Xóa ảnh đại diện hoặc ảnh bìa hiện tại của người dùng trên Cloudinary và DB.
   */
  async deleteMedia(type: 'avatar' | 'wallpaper'): Promise<User> {
    const res = await fetch(`${USER_API}/media/${type}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to delete media'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return (data.fullUser as User | undefined) ?? (await this.getMe());
  },

  /**
   * Đổi mật khẩu đăng nhập của người dùng hiện tại và trả về token mới nếu máy chủ cấp lại.
   */
  async changePassword(payload: { currentPassword: string; newPassword: string }): Promise<{ message: string; token?: string }> {
    const res = await fetch(`${AUTH_API}/change-password`, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to update password'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return {
      message: String(data.message || 'Password updated'),
      token: typeof data.token === 'string' ? data.token : undefined,
    };
  },

  /**
   * Lấy một trang danh sách các buổi tập đã hoàn thành kèm metadata phân trang.
   */
  async getCompletedWorkoutsPage(limit = 50, offset = 0): Promise<CompletedWorkoutsPage> {
    const query = new URLSearchParams({
      status: 'COMPLETED',
      limit: String(limit),
      offset: String(offset),
    });
    const res = await fetch(`${USER_API}/workout?${query.toString()}`, {
      method: 'GET',
      headers: buildAuthHeaders(),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to fetch completed workouts'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    const workoutLogs = Array.isArray(data.workoutLogs) ? (data.workoutLogs as ApiWorkoutLog[]) : [];
    const total = typeof data.total === 'number' ? data.total : offset + workoutLogs.length;
    const hasMore = typeof data.hasMore === 'boolean' ? data.hasMore : false;
    const nextOffset =
      typeof data.nextOffset === 'number' ? data.nextOffset : hasMore ? offset + workoutLogs.length : null;
    return {
      workoutLogs,
      total,
      limit: typeof data.limit === 'number' ? data.limit : limit,
      offset: typeof data.offset === 'number' ? data.offset : offset,
      hasMore,
      nextOffset,
    };
  },

  /**
   * Gửi chỉ số cơ thể mới (cân nặng, chiều cao, mỡ, cơ, mục tiêu cân nặng) lên API.
   */
  async updateBodyCondition(payload: {
    weight?: number;
    height?: number;
    bodyFat?: number;
    muscleMass?: number;
    date?: string;
    targetWeight?: number;
  }): Promise<BodyConditionItem> {
    const res = await fetch(`${USER_API}/body-condition`, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to log body condition'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return data.bodyCondition as BodyConditionItem;
  },

  /**
   * Cập nhật mục tiêu luyện tập cá nhân (cân nặng, số bước, mục tiêu thể hình).
   */
  async updateTarget(payload: {
    targetWeight?: number;
    targetSteps?: number;
    fitnessGoal?: number;
  }): Promise<string> {
    const res = await fetch(`${USER_API}/profile/target`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw createHttpError(
        String(data.error || 'Failed to update target'),
        res.status,
        typeof data.code === 'string' ? data.code : undefined
      );
    }
    return String(data.message || 'Target updated');
  }
};
