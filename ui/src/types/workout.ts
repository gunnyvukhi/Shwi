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

export interface ApiWorkoutPlan {
    id: number;
    userId: string;
    name: string;
    priority: number;
    length: number;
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
    workoutDate: string | null;
    workoutName: string;
    durationMinutes: number;
    note?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    details?: ApiWorkoutLogDetail[];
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
    details: WorkoutPlanDetailInput[];
}

export interface WorkoutLogDetailPayload {
    planDetailExId?: number | null;
    exerciseId: number;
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
    dayOfWeek: number; // 0-based index (Day 1 = 0, Day 2 = 1, ...)
    dayName: string; // 'Day 1', 'Day 2', ...
    title: string; // 'Push Day', 'Chest & Triceps', 'Rest Day'
    dayType?: WorkoutDayType;
    targetMuscleGroups: MuscleKey[];
    exercises: RoutineExercise[];
    isRestDay: boolean;
    estimatedDuration: number; // minutes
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
    isDefault?: boolean;
    createdAt?: string;
}

export interface PlanCycleProgress {
    routineId: string;
    currentDayIndex: number; // 0-based index into routine.schedule (0 = Day 1)
    cycleCount: number; // 1-based cycle counter, increments each time Day N wraps to Day 1
    anchorDate: string; // YYYY-MM-DD local date corresponding to currentDayIndex
    completedDaysInCycle: number[]; // 0-based day indices completed in the current cycle
    skippedDaysInCycle?: number[]; // 0-based day indices temporarily skipped as rest in the current cycle
    lastCompletedDate?: string; // YYYY-MM-DD of most recent completed workout
}

export interface ActualDayOverride {
    dayOfWeek: number;
    title?: string;
    dayType?: WorkoutDayType;
    isRestDay?: boolean;
    durationMinutes?: number;
    targetMuscleGroups?: MuscleKey[];
    exercises?: RoutineExercise[];
}

export interface WeeklyScheduleDay {
    planDetailId?: number;
    dayOrder?: number;
    date: string; // YYYY-MM-DD
    dayOfWeek: number; // 0: Mon ... 6: Sun
    dayLabel: string; // T2, T3, ... or Mon, Tue, ...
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
    intensity: number; // 1: Low, 2: Medium, 3: High
    strength: number; // 1: Poor/Weak, 2: Good, 3: Very Good
    size: number; // 1: Small, 2: Medium, 3: Large
    recoveryStatus: 'ready' | 'recovering' | 'fatigued';
    weeklySets: number;
    isWeakPoint: boolean;
    weaknessScore: number; // 0 - 100, higher means weaker / needs more focus
    weaknessReasonVi: string;
    weaknessReasonEn: string;
    recommendationVi: string;
    recommendationEn: string;
    recommendedExerciseIds: string[];
}

export interface QuickWorkoutLogPayload {
    workoutName: string;
    durationMinutes: number;
    dayOfWeek?: number;
    date?: string;
    workoutDate?: string;
    muscleGroups?: MuscleKey[];
    notes?: string;
    planId?: number | string | null;
    planDetailId?: number | null;
    details?: WorkoutLogDetailPayload[];
}

