/**
 * Khai báo kiểu dữ liệu dùng chung cho bộ component lập kế hoạch tập luyện tuần.
 * - Đầu vào: Các interface từ `types/workout`.
 * - Đầu ra: Các kiểu hỗ trợ hiển thị lịch/kế hoạch.
 */
import type { WorkoutRoutine } from '../../../../types/workout';

export type TranslateFn = (path: string, params?: Record<string, string | number>) => string;

export interface WorkoutDayOption {
    rDay: WorkoutRoutine['schedule'][number];
    idx: number;
}

export interface PlanWithWorkouts {
    routine: WorkoutRoutine;
    workoutDays: WorkoutDayOption[];
}

export interface PlanPillTarget {
    dayOfWeek: number;
    nextWeekOffset?: number;
}
