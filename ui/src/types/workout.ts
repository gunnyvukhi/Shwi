export type MuscleKey =
    | 'head'
    | 'traps'
    | 'chest'
    | 'frontShoulder'
    | 'abs'
    | 'biceps'
    | 'forearms'
    | 'quads'
    | 'calves'
    | 'rearShoulder'
    | 'lowerBack'
    | 'back'
    | 'triceps'
    | 'hamstrings'
    | 'glutes';

export type ExerciseCategory = 'strength' | 'hypertrophy' | 'bodyweight' | 'cardio' | (string & {});
export type EquipmentType = 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight' | (string & {});

export interface ApiExercise {
    id: number;
    slug: string;
    name: string;
    force: string | null;
    level: string | null;
    mechanic: string | null;
    equipment: string | null;
    category: string | null;
    primaryMuscles: string[];
    secondaryMuscles: string[];
    instructions: string[];
    createdAt?: string | null;
    updatedAt?: string | null;
}

export interface ApiWorkoutPlanDetailEx {
    id: number;
    detailId: number;
    exerciseId: number;
    exerciseOrder: number;
    sets: number;
    reps: string;
    weightKg: number | null;
    restSeconds?: number;
    createdAt?: string | null;
    updatedAt?: string | null;
    exercise?: ApiExercise;
}

export interface ApiWorkoutPlanDetail {
    id: number;
    planId: number;
    dayOrder: number;
    title: string;
    dayType: WorkoutDayType;
    createdAt?: string | null;
    updatedAt?: string | null;
    exercises?: ApiWorkoutPlanDetailEx[];
}

export type WorkoutLogStatus = 'PLANNED' | 'COMPLETED' | 'REST';

export interface ApiWorkoutPlan {
    id: number;
    userId: string;
    name: string;
    priority: number;
    length: number;
    isActive?: boolean;
    activatedAt?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    details?: ApiWorkoutPlanDetail[];
}

export interface ApiWorkoutLogDetail {
    id: number;
    workoutLogId: number;
    planDetailExId: number | null;
    exerciseId: number;
    exerciseOrder: number;
    sets: number;
    reps: string;
    weightKg: number | null;
    restSeconds?: number;
    note?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    exercise?: ApiExercise;
}

export interface ApiWorkoutLog {
    id: number;
    userId: string;
    planDetailId: number | null;
    planId: number | null;
    dayOrder?: number | null;
    workoutDate: string | null;
    workoutName: string;
    durationMinutes: number;
    status?: WorkoutLogStatus;
    isCustomized?: boolean;
    note?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    details?: ApiWorkoutLogDetail[];
}

export interface ApiWorkoutScheduleResponse {
    startDate: string;
    endDate: string;
    today: string;
    activePlanId: number | null;
    activePlanActivatedAt: string | null;
    logs: ApiWorkoutLog[];
}

export interface WorkoutPlanDetailExInput {
    id?: number;
    exerciseId?: number;
    slug?: string;
    exerciseOrder: number;
    sets: number;
    reps: string;
    weightKg: number;
    restSeconds?: number;
}

export interface WorkoutPlanDetailInput {
    id?: number;
    dayOrder: number;
    title: string;
    dayType: WorkoutDayType;
    exercises: WorkoutPlanDetailExInput[];
}

export interface WorkoutPlanUpsertPayload {
    name: string;
    priority?: number;
    length: number;
    activate?: boolean;
    today?: string;
    details: WorkoutPlanDetailInput[];
}

export interface WorkoutLogDetailPayload {
    planDetailExId?: number | null;
    exerciseId?: number;
    slug?: string;
    exerciseOrder: number;
    sets: number;
    reps: string;
    weightKg: number;
    restSeconds?: number;
    note?: string;
}

export interface ExerciseItem {
    id: string;
    dbId?: number;
    slug?: string;
    name: string;
    nameVi: string;
    targetMuscle: MuscleKey;
    secondaryMuscles?: MuscleKey[];
    category: ExerciseCategory;
    equipment: EquipmentType;
    level?: string | null;
    force?: string | null;
    mechanic?: string | null;
    defaultSets: number;
    defaultReps: string;
    instructionsVi?: string;
    instructionsEn?: string;
    weakPointBenefitsVi?: string;
    weakPointBenefitsEn?: string;
}

export interface RoutineExercise {
    id: string;
    detailExId?: number;
    dbExerciseId?: number;
    slug?: string;
    exerciseOrder?: number;
    exerciseId: string;
    name: string;
    nameVi?: string;
    targetMuscle: MuscleKey;
    sets: number;
    reps: string;
    weightKg?: number;
    restSeconds?: number;
    notes?: string;
    completed?: boolean;
}

export type WorkoutDayType = 'REST' | 'WORKOUT';

export interface WorkoutRoutineDay {
    detailId?: number;
    dayOrder?: number;
    dayOfWeek: number; // Chỉ số bắt đầu từ 0 (Ngày 1 = 0, Ngày 2 = 1, ...)
    dayName: string; // Tên thứ tự ngày, ví dụ 'Day 1', 'Day 2', ...
    title: string; // Tiêu đề buổi tập, ví dụ 'Push Day', 'Chest & Triceps', 'Rest Day'
    dayType?: WorkoutDayType;
    targetMuscleGroups: MuscleKey[];
    exercises: RoutineExercise[];
    isRestDay: boolean;
    estimatedDuration: number; // Thời lượng ước tính (phút)
}

export interface WorkoutRoutine {
    id: string;
    planId?: number;
    priority?: number;
    length?: number;
    details?: ApiWorkoutPlanDetail[];
    name: string;
    description?: string;
    goal: 'hypertrophy' | 'strength' | 'fat_loss' | 'general';
    difficulty: 'beginner' | 'intermediate' | 'advanced';
    daysPerWeek: number;
    schedule: WorkoutRoutineDay[];
    isActive?: boolean;
    activatedAt?: string | null;
    isDefault?: boolean;
    createdAt?: string;
}

export interface PlanCycleProgress {
    routineId: string;
    currentDayIndex: number; // Chỉ số ngày hiện tại trong routine.schedule, bắt đầu từ 0 (0 = Ngày 1)
    cycleCount: number; // Số thứ tự chu kỳ bắt đầu từ 1, tăng thêm 1 mỗi khi quay vòng từ ngày cuối về Ngày 1
    anchorDate: string; // Ngày mốc theo giờ địa phương (YYYY-MM-DD) tương ứng với currentDayIndex
    completedDaysInCycle: number[]; // Danh sách chỉ số ngày (từ 0) đã hoàn thành trong chu kỳ hiện tại
    skippedDaysInCycle?: number[]; // Danh sách chỉ số ngày (từ 0) tạm bỏ qua thành ngày nghỉ trong chu kỳ hiện tại
    lastCompletedDate?: string; // Ngày (YYYY-MM-DD) của buổi tập hoàn thành gần nhất
}

export type CalendarDayAssignment =
    | { kind: 'REST' }
    | {
          kind: 'SESSION';
          routineDay: WorkoutRoutineDay;
          sourceRoutineId?: string;
          displayTitle?: string;
      };

export interface WeeklyScheduleDay {
    planDetailId?: number;
    dayOrder?: number;
    planDayIndex?: number;
    sourceRoutineId?: string;
    inCurrentCycle?: boolean;
    date: string; // Ngày theo định dạng YYYY-MM-DD
    dayOfWeek: number; // Thứ trong tuần (0: Thứ Hai ... 6: Chủ Nhật)
    dayLabel: string; // Nhãn thứ hiển thị (T2, T3, ... hoặc Mon, Tue, ...)
    title: string;
    dayType?: WorkoutDayType;
    isRestDay: boolean;
    skipped?: boolean;
    customized?: boolean;
    completed: boolean;
    durationMinutes: number;
    targetMuscleGroups: MuscleKey[];
    exercises: RoutineExercise[];
    logId?: number;
    loggedAt?: string;
    notes?: string;
}

export interface MuscleStatusData {
    key: MuscleKey;
    name: string;
    nameVi: string;
    intensity: number; // Mức độ tập (1: Thấp, 2: Trung bình, 3: Cao)
    strength: number; // Sức mạnh (1: Yếu, 2: Khá, 3: Rất tốt)
    size: number; // Kích thước cơ (1: Nhỏ, 2: Trung bình, 3: Lớn)
    recoveryStatus: 'ready' | 'recovering' | 'fatigued';
    weeklySets: number;
    isWeakPoint: boolean;
    weaknessScore: number; // Điểm yếu từ 0 - 100, càng cao nghĩa là nhóm cơ càng yếu và cần ưu tiên hơn
    weaknessReasonVi: string;
    weaknessReasonEn: string;
    recommendationVi: string;
    recommendationEn: string;
    recommendedExerciseIds: string[];
}

export interface SessionSetEntry {
    id: string;
    setNumber: number;
    reps: string;
    weightKg: number;
    completed: boolean;
    completedAt?: string;
}

export interface SessionExerciseItem {
    id: string;
    detailExId?: number;
    dbExerciseId?: number;
    slug?: string;
    exerciseOrder: number;
    exerciseId: string;
    name: string;
    nameVi?: string;
    targetMuscle: MuscleKey;
    restSeconds: number;
    sets: SessionSetEntry[];
}

export interface PlanDetailExDraft {
    localKey: string;
    id?: number;
    exerciseId?: number;
    slug?: string;
    fallbackExerciseId: string;
    exerciseOrder: number;
    sets: number;
    reps: string;
    weightKg: number;
    restSeconds: number;
    name: string;
    nameVi?: string;
    targetMuscle: MuscleKey;
}

export interface PlanDetailDraft {
    id?: number;
    dayOrder: number;
    title: string;
    dayType: WorkoutDayType;
    exercises: PlanDetailExDraft[];
}

export interface MuscleMetricEntry {
    key: MuscleKey;
    name: string;
    intensity: number;
    strength: number;
    size: number;
}

export interface PendingDaySavePayload {
    status: WorkoutLogStatus;
    isCustomized: boolean;
    planDetailId: number | null;
    workoutName: string;
    durationMinutes: number;
    details: WorkoutLogDetailPayload[];
}

