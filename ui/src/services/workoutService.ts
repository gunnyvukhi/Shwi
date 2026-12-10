import type {
    ActualDayOverride,
    ApiExercise,
    ApiWorkoutLog,
    ApiWorkoutLogDetail,
    ApiWorkoutPlan,
    ExerciseItem,
    MuscleKey,
    MuscleStatusData,
    PlanCycleProgress,
    QuickWorkoutLogPayload,
    RoutineExercise,
    WeeklyScheduleDay,
    WorkoutDayType,
    WorkoutLogDetailPayload,
    WorkoutPlanDetailInput,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine,
    WorkoutRoutineDay
} from '../types/workout';
import MusclesData from '../components/ui/other/FullBodyMuscles/MusclesData';
import { EXERCISES_LIBRARY } from '../data/exercisesData';

const API_BASE = `${import.meta.env.VITE_API_URL || ''}/user`;

export const DEFAULT_REST_SECONDS = 90;

export function formatDurationClock(totalSeconds: number): string {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function normalizeRestSecondsValue(val: unknown): number {
    if (val === null || val === undefined || val === '') return DEFAULT_REST_SECONDS;
    const parsed = Math.round(Number(val));
    if (Number.isNaN(parsed)) return DEFAULT_REST_SECONDS;
    return Math.min(600, Math.max(0, parsed));
}

const STORAGE_KEYS = {
    ACTIVE_SCHEDULE: 'shwi_workout_weekly_schedule_v3',
    ACTUAL_OVERRIDES: 'shwi_workout_actual_overrides_v1',
    WORKOUT_LOGS_CACHE: 'shwi_workout_logs_cache_v1',
    CUSTOM_ROUTINES: 'shwi_workout_custom_routines_v2',
    ACTIVE_ROUTINE_ID: 'shwi_workout_active_routine_id_v2',
    CYCLE_PROGRESS: 'shwi_workout_cycle_progress_v1',
    MUSCLE_STATUS: 'shwi_workout_muscle_status_v2',
    EXERCISE_CATALOG: 'shwi_exercise_catalog_v1'
};

const REMOVED_DEFAULT_ROUTINE_IDS = new Set([
    'routine-ppl',
    'routine-upper-lower',
    'routine-fullbody'
]);

let exerciseCatalogCache: ExerciseItem[] | null = null;
let workoutLogsCache: ApiWorkoutLog[] | null = null;

interface RoutineActualOverrides {
    cycleCount: number;
    days: Record<number, ActualDayOverride>;
}

function loadActualOverridesMap(): Record<string, RoutineActualOverrides> {
    const parsed = safeParseJson<Record<string, RoutineActualOverrides> | null>(
        localStorage.getItem(STORAGE_KEYS.ACTUAL_OVERRIDES),
        null
    );
    return parsed && typeof parsed === 'object' ? parsed : {};
}

function saveActualOverridesMap(map: Record<string, RoutineActualOverrides>): void {
    localStorage.setItem(STORAGE_KEYS.ACTUAL_OVERRIDES, JSON.stringify(map));
}

function getActualOverridesForCycle(
    routineId: string | null | undefined,
    cycleCount: number
): Record<number, ActualDayOverride> {
    if (!routineId) return {};
    const map = loadActualOverridesMap();
    const entry = map[routineId];
    if (!entry || entry.cycleCount !== cycleCount) {
        return {};
    }
    return entry.days || {};
}

function setActualDayOverride(
    routineId: string,
    cycleCount: number,
    dayOfWeek: number,
    override: ActualDayOverride
): void {
    const map = loadActualOverridesMap();
    const existing = map[routineId];
    const currentDays =
        existing && existing.cycleCount === cycleCount ? { ...existing.days } : {};
    currentDays[dayOfWeek] = JSON.parse(JSON.stringify(override));
    map[routineId] = {
        cycleCount,
        days: currentDays
    };
    saveActualOverridesMap(map);
}

function deleteActualDayOverride(routineId: string, dayOfWeek: number): void {
    const map = loadActualOverridesMap();
    const existing = map[routineId];
    if (!existing || !existing.days || !(dayOfWeek in existing.days)) return;
    const nextDays = { ...existing.days };
    delete nextDays[dayOfWeek];
    map[routineId] = {
        ...existing,
        days: nextDays
    };
    saveActualOverridesMap(map);
}

function clearActualOverridesForRoutine(routineId: string): void {
    const map = loadActualOverridesMap();
    if (map[routineId]) {
        delete map[routineId];
        saveActualOverridesMap(map);
    }
}

const CURATED_EXERCISE_BY_ID = new Map<string, ExerciseItem>(
    EXERCISES_LIBRARY.map((item) => [item.id, item])
);
const CURATED_EXERCISE_BY_NAME = new Map<string, ExerciseItem>(
    EXERCISES_LIBRARY.map((item) => [item.name.trim().toLowerCase(), item])
);

const VALID_MUSCLE_KEYS = new Set<MuscleKey>([
    'head',
    'traps',
    'chest',
    'frontShoulder',
    'abs',
    'biceps',
    'forearms',
    'quads',
    'calves',
    'rearShoulder',
    'lowerBack',
    'back',
    'triceps',
    'hamstrings',
    'glutes'
]);

export function mapFreeExerciseMuscleToMuscleKey(
    muscle: string,
    nameOrSlug: string = ''
): MuscleKey {
    const normalized = (muscle || '').trim().toLowerCase();
    if (!normalized) return 'chest';
    if (VALID_MUSCLE_KEYS.has(normalized as MuscleKey)) {
        return normalized as MuscleKey;
    }

    switch (normalized) {
        case 'abdominals':
            return 'abs';
        case 'abductors':
        case 'adductors':
        case 'glutes':
            return 'glutes';
        case 'biceps':
            return 'biceps';
        case 'calves':
            return 'calves';
        case 'chest':
            return 'chest';
        case 'forearms':
            return 'forearms';
        case 'hamstrings':
            return 'hamstrings';
        case 'lats':
        case 'middle back':
            return 'back';
        case 'lower back':
            return 'lowerBack';
        case 'quadriceps':
            return 'quads';
        case 'shoulders': {
            const hint = nameOrSlug.toLowerCase();
            if (/rear|reverse|face pull|bent[\s_-]?over/.test(hint)) {
                return 'rearShoulder';
            }
            return 'frontShoulder';
        }
        case 'traps':
        case 'neck':
            return 'traps';
        case 'triceps':
            return 'triceps';
        default:
            return 'chest';
    }
}

export function mapApiExerciseToExerciseItem(ex: ApiExercise): ExerciseItem {
    const hint = `${ex.name || ''} ${ex.slug || ''}`;
    const primary = mapFreeExerciseMuscleToMuscleKey(ex.primaryMuscles?.[0] || '', hint);
    const secondary = Array.from(
        new Set(
            (ex.secondaryMuscles || [])
                .map((m) => mapFreeExerciseMuscleToMuscleKey(m, hint))
                .filter((m) => m !== primary)
        )
    );
    const curated =
        CURATED_EXERCISE_BY_ID.get(ex.slug) ||
        CURATED_EXERCISE_BY_NAME.get((ex.name || '').trim().toLowerCase());

    return {
        id: ex.slug,
        dbId: ex.id,
        slug: ex.slug,
        name: ex.name,
        nameVi: curated?.nameVi || ex.name,
        targetMuscle: primary,
        secondaryMuscles: secondary,
        category: ex.category || curated?.category || 'strength',
        equipment: ex.equipment || curated?.equipment || 'bodyweight',
        level: ex.level,
        force: ex.force,
        mechanic: ex.mechanic,
        defaultSets: 4,
        defaultReps: '10',
        instructionsEn: Array.isArray(ex.instructions) ? ex.instructions.join('\n') : undefined,
        instructionsVi: curated?.instructionsVi,
        weakPointBenefitsEn: curated?.weakPointBenefitsEn,
        weakPointBenefitsVi: curated?.weakPointBenefitsVi
    };
}

function getCachedExerciseCatalog(): ExerciseItem[] {
    if (exerciseCatalogCache && exerciseCatalogCache.length > 0) {
        return exerciseCatalogCache;
    }
    const stored = safeParseJson<ExerciseItem[] | null>(
        localStorage.getItem(STORAGE_KEYS.EXERCISE_CATALOG),
        null
    );
    if (Array.isArray(stored) && stored.length > 0) {
        exerciseCatalogCache = stored;
        return stored;
    }
    return EXERCISES_LIBRARY;
}

function resolveCatalogExercise(
    ref: { dbExerciseId?: number; exerciseId?: string | number; slug?: string; name?: string },
    catalog: ExerciseItem[]
): ExerciseItem | undefined {
    if (typeof ref.dbExerciseId === 'number') {
        const byDbId = catalog.find((item) => item.dbId === ref.dbExerciseId);
        if (byDbId) return byDbId;
    }
    if (typeof ref.exerciseId === 'number') {
        const byNumericId = catalog.find((item) => item.dbId === ref.exerciseId);
        if (byNumericId) return byNumericId;
    }
    const slugKey = (ref.slug || (typeof ref.exerciseId === 'string' ? ref.exerciseId : '')).trim();
    if (slugKey) {
        const bySlug = catalog.find((item) => item.slug === slugKey || item.id === slugKey);
        if (bySlug) return bySlug;
    }
    const nameKey = (ref.name || '').trim().toLowerCase();
    if (nameKey) {
        return catalog.find(
            (item) =>
                item.name.trim().toLowerCase() === nameKey ||
                item.nameVi.trim().toLowerCase() === nameKey
        );
    }
    return undefined;
}

export function mapApiPlanToRoutine(
    plan: ApiWorkoutPlan,
    catalog: ExerciseItem[] = getCachedExerciseCatalog()
): WorkoutRoutine {
    const rawDetails = [...(plan.details || [])].sort((a, b) => a.dayOrder - b.dayOrder);

    const schedule: WorkoutRoutineDay[] =
        rawDetails.length > 0
            ? rawDetails.map((detail, idx) => {
                  const isRestDay = detail.dayType === 'REST';
                  const sortedExercises = [...(detail.exercises || [])].sort(
                      (a, b) => a.exerciseOrder - b.exerciseOrder
                  );
                  const exercises: RoutineExercise[] = isRestDay
                      ? []
                      : sortedExercises.map((exEntry, exIdx) => {
                            const apiEx = exEntry.exercise;
                            const mappedItem = apiEx
                                ? mapApiExerciseToExerciseItem(apiEx)
                                : resolveCatalogExercise(
                                      { dbExerciseId: exEntry.exerciseId },
                                      catalog
                                  );
                            return {
                                id: `plan-ex-${exEntry.id || `${detail.id}-${exIdx}`}`,
                                detailExId: exEntry.id,
                                dbExerciseId: exEntry.exerciseId,
                                slug: mappedItem?.slug || apiEx?.slug,
                                exerciseOrder: exEntry.exerciseOrder,
                                exerciseId: mappedItem?.id || apiEx?.slug || String(exEntry.exerciseId),
                                name: mappedItem?.name || apiEx?.name || `Exercise #${exEntry.exerciseId}`,
                                nameVi: mappedItem?.nameVi || apiEx?.name,
                                targetMuscle: mappedItem?.targetMuscle || 'chest',
                                sets: exEntry.sets,
                                reps: exEntry.reps,
                                weightKg: exEntry.weightKg ?? 0,
                                restSeconds: normalizeRestSecondsValue(exEntry.restSeconds)
                            };
                        });

                  const targetMuscleGroups = Array.from(
                      new Set(exercises.map((ex) => ex.targetMuscle))
                  );

                  return {
                      detailId: detail.id,
                      dayOrder: detail.dayOrder,
                      dayOfWeek: idx,
                      dayName: `Day ${idx + 1}`,
                      title: detail.title || '',
                      dayType: isRestDay ? 'REST' : 'WORKOUT',
                      targetMuscleGroups,
                      exercises,
                      isRestDay,
                      estimatedDuration: isRestDay ? 0 : Math.max(45, exercises.length * 15)
                  };
              })
            : Array.from({ length: Math.max(1, plan.length || 1) }, (_, idx) => ({
                  dayOrder: idx + 1,
                  dayOfWeek: idx,
                  dayName: `Day ${idx + 1}`,
                  title: '',
                  dayType: 'WORKOUT' as WorkoutDayType,
                  targetMuscleGroups: [],
                  exercises: [],
                  isRestDay: false,
                  estimatedDuration: 45
              }));

    return {
        id: String(plan.id),
        planId: plan.id,
        priority: plan.priority,
        length: plan.length || schedule.length,
        details: rawDetails,
        name: plan.name,
        goal: 'hypertrophy',
        difficulty: 'intermediate',
        daysPerWeek: schedule.filter((d) => !d.isRestDay).length,
        schedule,
        isDefault: false,
        createdAt: plan.createdAt || new Date().toISOString()
    };
}

export function buildPlanUpsertPayload(input: {
    name: string;
    priority?: number;
    details: WorkoutPlanDetailInput[];
}): WorkoutPlanUpsertPayload {
    const normalizedDetails: WorkoutPlanDetailInput[] = input.details.map((day, idx) => {
        const dayType: WorkoutDayType = day.dayType === 'REST' ? 'REST' : 'WORKOUT';
        const cleanTitle = (day.title || '').trim();
        const exercises =
            dayType === 'REST'
                ? []
                : (day.exercises || []).map((ex, exIdx) => ({
                      ...(ex.id !== undefined ? { id: ex.id } : {}),
                      ...(ex.exerciseId !== undefined ? { exerciseId: ex.exerciseId } : {}),
                      ...(ex.slug ? { slug: ex.slug } : {}),
                      exerciseOrder: ex.exerciseOrder > 0 ? ex.exerciseOrder : exIdx + 1,
                      sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                      reps: String(ex.reps || '10').trim() || '10',
                      weightKg: Math.max(0, Number(ex.weightKg) || 0),
                      restSeconds: normalizeRestSecondsValue(ex.restSeconds)
                  }));

        return {
            ...(day.id !== undefined ? { id: day.id } : {}),
            dayOrder: idx + 1,
            title: cleanTitle,
            dayType,
            exercises
        };
    });

    return {
        name: input.name.trim(),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        length: Math.max(1, normalizedDetails.length),
        details: normalizedDetails
    };
}

export function routineToUpsertPayload(
    routine: WorkoutRoutine,
    catalog: ExerciseItem[] = getCachedExerciseCatalog()
): WorkoutPlanUpsertPayload {
    const schedule = [...(routine.schedule || [])].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    const details: WorkoutPlanDetailInput[] = schedule.map((day, idx) => {
        const dayType = inferDayType(day.title, day.isRestDay, day.dayType);
        const exercises =
            dayType === 'REST'
                ? []
                : (day.exercises || []).map((ex, exIdx) => {
                      const matched = resolveCatalogExercise(
                          {
                              dbExerciseId: ex.dbExerciseId,
                              exerciseId: ex.exerciseId,
                              slug: ex.slug,
                              name: ex.name
                          },
                          catalog
                      );
                      const resolvedDbId = ex.dbExerciseId ?? matched?.dbId;
                      const resolvedSlug = ex.slug || matched?.slug;
                      return {
                          ...(ex.detailExId !== undefined ? { id: ex.detailExId } : {}),
                          ...(resolvedDbId !== undefined ? { exerciseId: resolvedDbId } : {}),
                          ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                          exerciseOrder: ex.exerciseOrder ?? exIdx + 1,
                          sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                          reps: String(ex.reps || '10').trim() || '10',
                          weightKg: Math.max(0, Number(ex.weightKg) || 0),
                          restSeconds: normalizeRestSecondsValue(ex.restSeconds)
                      };
                  });

        return {
            ...(day.detailId !== undefined ? { id: day.detailId } : {}),
            dayOrder: day.dayOrder ?? idx + 1,
            title: (day.title || '').trim(),
            dayType,
            exercises
        };
    });

    return buildPlanUpsertPayload({
        name: routine.name,
        priority: routine.priority,
        details
    });
}

function buildLocalRoutineFromPayload(
    payload: WorkoutPlanUpsertPayload,
    catalog: ExerciseItem[],
    existingRoutine?: WorkoutRoutine
): WorkoutRoutine {
    const localId = existingRoutine?.id || `routine-custom-${Date.now()}`;
    const schedule: WorkoutRoutineDay[] = payload.details.map((detail, idx) => {
        const isRestDay = detail.dayType === 'REST';
        const exercises: RoutineExercise[] = isRestDay
            ? []
            : detail.exercises.map((ex, exIdx) => {
                  const matched = resolveCatalogExercise(
                      { dbExerciseId: ex.exerciseId, slug: ex.slug },
                      catalog
                  );
                  return {
                      id: `plan-ex-${Date.now()}-${idx}-${exIdx}`,
                      detailExId: ex.id,
                      dbExerciseId: ex.exerciseId ?? matched?.dbId,
                      slug: ex.slug || matched?.slug,
                      exerciseOrder: ex.exerciseOrder,
                      exerciseId: matched?.id || ex.slug || String(ex.exerciseId || exIdx + 1),
                      name: matched?.name || ex.slug || `Exercise ${exIdx + 1}`,
                      nameVi: matched?.nameVi || matched?.name,
                      targetMuscle: matched?.targetMuscle || 'chest',
                      sets: ex.sets,
                      reps: ex.reps,
                      weightKg: ex.weightKg,
                      restSeconds: normalizeRestSecondsValue(ex.restSeconds)
                  };
              });

        return {
            detailId: detail.id,
            dayOrder: detail.dayOrder,
            dayOfWeek: idx,
            dayName: `Day ${idx + 1}`,
            title: detail.title,
            dayType: detail.dayType,
            targetMuscleGroups: Array.from(new Set(exercises.map((e) => e.targetMuscle))),
            exercises,
            isRestDay,
            estimatedDuration: isRestDay ? 0 : Math.max(45, exercises.length * 15)
        };
    });

    return {
        id: localId,
        planId: existingRoutine?.planId,
        priority: payload.priority ?? existingRoutine?.priority ?? 1,
        length: payload.length,
        name: payload.name,
        goal: existingRoutine?.goal || 'hypertrophy',
        difficulty: existingRoutine?.difficulty || 'intermediate',
        daysPerWeek: schedule.filter((d) => !d.isRestDay).length,
        schedule,
        isDefault: false,
        createdAt: existingRoutine?.createdAt || new Date().toISOString()
    };
}

async function fetchBackendJson<T>(path: string, init: RequestInit = {}): Promise<T | null> {
    const token = localStorage.getItem('shwi_auth_token');
    if (!token) return null;

    const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(init.headers || {})
        }
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
    if (!raw) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch (e) {
        console.error('Failed to parse workout storage JSON', e);
        return fallback;
    }
}

// Helper: Lấy ngày Thứ Hai của tuần ứng với offset (0 là tuần hiện tại, -1 là tuần trước, +1 là tuần sau)
export function getMondayOfWeek(offsetWeeks: number = 0): Date {
    const d = new Date();
    const day = d.getDay();
    // Chuyển Chủ Nhật (0) thành 7, Thứ Hai là 1
    const diff = d.getDate() - (day === 0 ? 6 : day - 1) + offsetWeeks * 7;
    const monday = new Date(d.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday;
}

export function formatDateIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getTodayIso(): string {
    return formatDateIso(new Date());
}

function diffCalendarDays(fromIso: string, toIso: string): number {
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

function addDaysToIso(baseIso: string, offsetDays: number): string {
    const parts = baseIso.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
        const d = new Date();
        d.setDate(d.getDate() + offsetDays);
        return formatDateIso(d);
    }
    const d = new Date(parts[0], parts[1] - 1, parts[2] + offsetDays);
    return formatDateIso(d);
}

function loadCycleProgressMap(): Record<string, PlanCycleProgress> {
    const parsed = safeParseJson<Record<string, PlanCycleProgress> | null>(
        localStorage.getItem(STORAGE_KEYS.CYCLE_PROGRESS),
        null
    );
    return parsed && typeof parsed === 'object' ? parsed : {};
}

function saveCycleProgressMap(map: Record<string, PlanCycleProgress>): void {
    localStorage.setItem(STORAGE_KEYS.CYCLE_PROGRESS, JSON.stringify(map));
}

function sanitizeCycleDayIndices(
    indices: number[] | undefined,
    totalDays: number,
    excludedIndices?: Set<number>
): number[] {
    return Array.from(
        new Set(
            (indices || []).filter(
                (idx) =>
                    Number.isInteger(idx) &&
                    idx >= 0 &&
                    idx < totalDays &&
                    (!excludedIndices || !excludedIndices.has(idx))
            )
        )
    ).sort((a, b) => a - b);
}

function buildIdealLogDetails(
    exercises: RoutineExercise[],
    catalog: ExerciseItem[]
): WorkoutLogDetailPayload[] {
    return exercises
        .map((ex, idx) => {
            const matched = resolveCatalogExercise(
                {
                    dbExerciseId: ex.dbExerciseId,
                    exerciseId: ex.exerciseId,
                    slug: ex.slug,
                    name: ex.name
                },
                catalog
            );
            const resolvedExId = ex.dbExerciseId ?? matched?.dbId;
            if (!resolvedExId) return null;
            return {
                ...(ex.detailExId !== undefined ? { planDetailExId: ex.detailExId } : {}),
                exerciseId: resolvedExId,
                exerciseOrder: ex.exerciseOrder ?? idx + 1,
                sets: Math.max(1, ex.sets || 4),
                reps: String(ex.reps || '10'),
                weightKg: Math.max(0, Number(ex.weightKg) || 0),
                restSeconds: normalizeRestSecondsValue(ex.restSeconds)
            } as WorkoutLogDetailPayload;
        })
        .filter((item): item is WorkoutLogDetailPayload => item !== null);
}

const DAY_LABELS_VI = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function inferDayType(
    _title?: string,
    isRestDay?: boolean,
    explicitType?: WorkoutDayType
): WorkoutDayType {
    if (isRestDay) return 'REST';
    if (explicitType === 'REST') return 'REST';
    return 'WORKOUT';
}

const PUSH_MUSCLES = new Set<MuscleKey>(['chest', 'frontShoulder', 'triceps']);
const PULL_MUSCLES = new Set<MuscleKey>(['back', 'rearShoulder', 'traps', 'lowerBack', 'biceps']);
const LEG_MUSCLES = new Set<MuscleKey>(['quads', 'hamstrings', 'glutes', 'calves']);
const ARM_MUSCLES = new Set<MuscleKey>(['biceps', 'triceps', 'forearms']);
const SHOULDER_MUSCLES = new Set<MuscleKey>(['frontShoulder', 'rearShoulder']);

const GENERIC_WORKOUT_TITLE_RE =
    /^(?:workout(?:\s+session)?|tập|buổi(?:\s*tập)?|session|day|ngày)\s*\d*$/i;

const GENERIC_REST_TITLE_RE =
    /^(?:rest(?:\s+day)?|ngày\s*nghỉ(?:\s*\(rest\))?|nghỉ(?:\s*ngơi(?:\s*phục\s*hồi)?)?)\s*\d*$/i;

export function hasCustomDayTitle(day: {
    title?: string;
    isRestDay?: boolean;
}): boolean {
    const trimmed = (day.title || '').trim();
    if (!trimmed) return false;
    if (day.isRestDay) {
        return !GENERIC_REST_TITLE_RE.test(trimmed);
    }
    return !GENERIC_WORKOUT_TITLE_RE.test(trimmed);
}

export function getDayDisplayLabel(
    day: { title?: string; isRestDay?: boolean },
    fallbackLabel: string
): string {
    if (hasCustomDayTitle(day)) {
        return (day.title || '').trim();
    }
    return fallbackLabel;
}

export function stepRepsValue(current: string, delta: number): string {
    const trimmed = (current || '').trim();
    const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
        const low = Math.min(100, Math.max(1, Number(rangeMatch[1]) + delta));
        const high = Math.min(100, Math.max(low, Number(rangeMatch[2]) + delta));
        return `${low}-${high}`;
    }
    const numMatch = trimmed.match(/^(\d+)$/);
    if (numMatch) {
        const next = Math.min(100, Math.max(1, Number(numMatch[1]) + delta));
        return String(next);
    }
    return String(Math.min(100, Math.max(1, 10 + delta)));
}

/**
 * Derive a compact 1-2 character split code (e.g. PS, PL, LG, AR)
 * from a routine day's title or targeted muscles.
 */
export function getDayShortCode(day: {
    title?: string;
    isRestDay?: boolean;
    targetMuscleGroups?: MuscleKey[];
    exercises?: RoutineExercise[];
}): string {
    if (day.isRestDay) return '—';

    const titleLower = (day.title || '').trim().toLowerCase();

    if (titleLower) {
        if (/\bpush\b|đẩy/.test(titleLower)) return 'PS';
        if (/\bpull\b|kéo/.test(titleLower)) return 'PL';
        if (/\bupper\b|thân trên/.test(titleLower)) return 'UP';
        if (/\blower\b|thân dưới/.test(titleLower)) return 'LW';
        if (/\bfull\b|toàn thân/.test(titleLower)) return 'FB';
        if (/\bcardio\b|\bhiit\b|\brun\b|chạy/.test(titleLower)) return 'CD';

        const hasChest = /\bchest\b|ngực/.test(titleLower);
        const hasBack = /\bback\b|\blats?\b|lưng|xô/.test(titleLower);
        const hasTricepOrShoulder = /\btriceps?\b|\bshoulders?\b|\bdelts?\b|tay sau|vai/.test(titleLower);
        const hasBicep = /\bbiceps?\b|tay trước/.test(titleLower);

        if (hasChest && hasTricepOrShoulder && !hasBack) return 'PS';
        if (hasBack && hasBicep && !hasChest) return 'PL';
        if (/\blegs?\b|\bquads?\b|\bhamstrings?\b|\bglutes?\b|\bcalves?\b|chân|đùi|mông/.test(titleLower)) return 'LG';
        if (hasChest) return 'CH';
        if (hasBack) return 'BK';
        if (/\bshoulders?\b|\bdelts?\b|vai/.test(titleLower)) return 'SH';
        if (/\barms?\b|\bbiceps?\b|\btriceps?\b|\bforearms?\b|tay/.test(titleLower)) return 'AR';
        if (/\babs\b|\bcore\b|bụng/.test(titleLower)) return 'AB';
    }

    const muscles = new Set<MuscleKey>();
    for (const ex of day.exercises || []) {
        if (ex.targetMuscle && ex.targetMuscle !== 'head') {
            muscles.add(ex.targetMuscle);
        }
    }
    if (muscles.size === 0) {
        for (const m of day.targetMuscleGroups || []) {
            if (m && m !== 'head') {
                muscles.add(m);
            }
        }
    }

    if (muscles.size > 0) {
        const list = Array.from(muscles);
        const nonAbs = list.filter((m) => m !== 'abs');

        if (nonAbs.length === 0) return 'AB';
        if (nonAbs.every((m) => ARM_MUSCLES.has(m))) return 'AR';
        if (nonAbs.every((m) => LEG_MUSCLES.has(m))) return 'LG';
        if (nonAbs.length === 1) {
            const single = nonAbs[0];
            if (single === 'chest') return 'CH';
            if (single === 'back' || single === 'lowerBack' || single === 'traps') return 'BK';
            if (SHOULDER_MUSCLES.has(single)) return 'SH';
        }

        const hasLeg = nonAbs.some((m) => LEG_MUSCLES.has(m));
        const hasUpper = nonAbs.some((m) => !LEG_MUSCLES.has(m));
        if (hasLeg && hasUpper) return 'FB';

        if (nonAbs.every((m) => PUSH_MUSCLES.has(m))) return 'PS';
        if (nonAbs.every((m) => PULL_MUSCLES.has(m))) return 'PL';
        return 'UP';
    }

    const isGenericTitle =
        !titleLower ||
        /^(workout|day|buổi(?:\s*tập)?|ngày)\s*\d*$/i.test(titleLower);
    if (!isGenericTitle) {
        const letters = titleLower.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase();
        if (letters) return letters;
    }

    return 'WK';
}

function getCachedWorkoutLogsInternal(): ApiWorkoutLog[] {
    if (workoutLogsCache !== null) {
        return workoutLogsCache;
    }
    const stored = safeParseJson<ApiWorkoutLog[] | null>(
        localStorage.getItem(STORAGE_KEYS.WORKOUT_LOGS_CACHE),
        null
    );
    if (Array.isArray(stored)) {
        workoutLogsCache = stored;
        return stored;
    }
    return [];
}

function saveWorkoutLogsCache(logs: ApiWorkoutLog[]): void {
    workoutLogsCache = logs;
    try {
        localStorage.setItem(STORAGE_KEYS.WORKOUT_LOGS_CACHE, JSON.stringify(logs));
    } catch (err) {
        console.warn('Failed to persist workout logs cache:', err);
    }
}

function findMatchingWorkoutLog(
    logs: ApiWorkoutLog[],
    dateStr: string,
    planDetailId?: number
): ApiWorkoutLog | undefined {
    const getLogDate = (log: ApiWorkoutLog) =>
        (log.workoutDate || log.createdAt?.slice(0, 10) || '').slice(0, 10);

    if (planDetailId !== undefined) {
        const exactMatch = logs.find(
            (l) => getLogDate(l) === dateStr && l.planDetailId === planDetailId
        );
        if (exactMatch) return exactMatch;
    }
    return logs.find((l) => getLogDate(l) === dateStr);
}

function mapApiLogDetailToRoutineExercise(
    detail: ApiWorkoutLogDetail,
    catalog: ExerciseItem[],
    fallbackIdx: number
): RoutineExercise {
    const mappedItem = detail.exercise
        ? mapApiExerciseToExerciseItem(detail.exercise)
        : resolveCatalogExercise({ dbExerciseId: detail.exerciseId }, catalog);

    return {
        id: `log-ex-${detail.id || `${detail.workoutLogId}-${fallbackIdx}`}`,
        detailExId: detail.planDetailExId ?? undefined,
        dbExerciseId: detail.exerciseId,
        slug: mappedItem?.slug || detail.exercise?.slug,
        exerciseOrder: detail.exerciseOrder || fallbackIdx + 1,
        exerciseId: mappedItem?.id || detail.exercise?.slug || String(detail.exerciseId),
        name: mappedItem?.name || detail.exercise?.name || `Exercise #${detail.exerciseId}`,
        nameVi: mappedItem?.nameVi || detail.exercise?.name,
        targetMuscle: mappedItem?.targetMuscle || 'chest',
        sets: detail.sets,
        reps: detail.reps,
        weightKg: detail.weightKg ?? 0,
        restSeconds: normalizeRestSecondsValue(detail.restSeconds)
    };
}

function buildEmptyWeekWithLogs(
    monday: Date,
    numDays: number = 7,
    workoutLogs: ApiWorkoutLog[] = []
): WeeklyScheduleDay[] {
    const catalog = getCachedExerciseCatalog();
    const days: WeeklyScheduleDay[] = [];

    for (let i = 0; i < numDays; i++) {
        const currentDay = new Date(monday);
        currentDay.setDate(monday.getDate() + i);
        const dateStr = formatDateIso(currentDay);
        const matchedLog = findMatchingWorkoutLog(workoutLogs, dateStr);

        if (matchedLog) {
            const mappedExercises = [...(matchedLog.details || [])]
                .sort((a, b) => a.exerciseOrder - b.exerciseOrder)
                .map((d, exIdx) => mapApiLogDetailToRoutineExercise(d, catalog, exIdx));
            days.push({
                planDetailId: matchedLog.planDetailId ?? undefined,
                dayOrder: i + 1,
                date: dateStr,
                dayOfWeek: i,
                dayLabel: DAY_LABELS_VI[i] || `N${i + 1}`,
                title: matchedLog.workoutName,
                dayType: 'WORKOUT',
                isRestDay: false,
                completed: true,
                logId: matchedLog.id,
                loggedAt: matchedLog.createdAt || matchedLog.workoutDate || undefined,
                durationMinutes: matchedLog.durationMinutes || 45,
                targetMuscleGroups: Array.from(new Set(mappedExercises.map((e) => e.targetMuscle))),
                exercises: mappedExercises
            });
            continue;
        }

        days.push({
            date: dateStr,
            dayOfWeek: i,
            dayLabel: DAY_LABELS_VI[i] || `N${i + 1}`,
            title: 'Rest Day',
            dayType: 'REST',
            isRestDay: true,
            completed: false,
            durationMinutes: 0,
            targetMuscleGroups: [],
            exercises: []
        });
    }

    return days;
}

function createEmptyWeekSchedule(monday: Date, numDays: number = 7): WeeklyScheduleDay[] {
    return buildEmptyWeekWithLogs(monday, numDays, []);
}

function buildScheduleFromRoutine(
    monday: Date,
    routine: WorkoutRoutine,
    existingDays?: WeeklyScheduleDay[] | null,
    cycleProgress?: PlanCycleProgress | null,
    dayOverrides?: Record<number, ActualDayOverride> | null,
    weekOffset: number = 0,
    workoutLogs: ApiWorkoutLog[] = []
): WeeklyScheduleDay[] {
    const routineDays = [...(routine?.schedule || [])].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    if (routineDays.length === 0) {
        return buildEmptyWeekWithLogs(monday, 7, workoutLogs);
    }

    const catalog = getCachedExerciseCatalog();
    const completedSet = cycleProgress
        ? new Set(cycleProgress.completedDaysInCycle || [])
        : null;
    const skippedSet = cycleProgress
        ? new Set(cycleProgress.skippedDaysInCycle || [])
        : null;
    const overridesMap = weekOffset === 0 ? (dayOverrides ?? {}) : {};

    return routineDays.map((routineDay, idx) => {
        const baseDateStr = cycleProgress
            ? addDaysToIso(cycleProgress.anchorDate, idx - cycleProgress.currentDayIndex)
            : (() => {
                  const currentDay = new Date(monday);
                  currentDay.setDate(monday.getDate() + idx);
                  return formatDateIso(currentDay);
              })();
        const dateStr =
            cycleProgress && weekOffset !== 0
                ? addDaysToIso(baseDateStr, weekOffset * 7)
                : baseDateStr;

        const dayIndex = idx;
        const templateIsRest = Boolean(routineDay.isRestDay);
        const matchedLog = findMatchingWorkoutLog(workoutLogs, dateStr, routineDay.detailId);

        // Tuần trong quá khứ (< 0): hiển thị lịch sử WorkoutLog nếu đã tập, ngược lại hiển thị khung mẫu chưa hoàn thành
        if (weekOffset < 0) {
            if (matchedLog) {
                const logExercises =
                    matchedLog.details && matchedLog.details.length > 0
                        ? [...matchedLog.details]
                              .sort((a, b) => a.exerciseOrder - b.exerciseOrder)
                              .map((d, exIdx) =>
                                  mapApiLogDetailToRoutineExercise(d, catalog, exIdx)
                              )
                        : JSON.parse(JSON.stringify(routineDay.exercises || []));
                return {
                    planDetailId: routineDay.detailId,
                    dayOrder: routineDay.dayOrder ?? idx + 1,
                    date: dateStr,
                    dayOfWeek: dayIndex,
                    dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
                    title: matchedLog.workoutName || (routineDay.title || '').trim(),
                    dayType: 'WORKOUT',
                    isRestDay: false,
                    skipped: false,
                    customized: false,
                    completed: true,
                    logId: matchedLog.id,
                    loggedAt: matchedLog.createdAt || matchedLog.workoutDate || undefined,
                    durationMinutes:
                        matchedLog.durationMinutes || routineDay.estimatedDuration || 45,
                    targetMuscleGroups: Array.from(
                        new Set(logExercises.map((e: RoutineExercise) => e.targetMuscle))
                    ),
                    exercises: logExercises
                };
            }

            const title = (routineDay.title || '').trim();
            return {
                planDetailId: routineDay.detailId,
                dayOrder: routineDay.dayOrder ?? idx + 1,
                date: dateStr,
                dayOfWeek: dayIndex,
                dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
                title,
                dayType: inferDayType(title, templateIsRest, routineDay.dayType),
                isRestDay: templateIsRest,
                skipped: false,
                customized: false,
                completed: false,
                loggedAt: undefined,
                durationMinutes: templateIsRest ? 0 : routineDay.estimatedDuration || 0,
                targetMuscleGroups: templateIsRest ? [] : [...(routineDay.targetMuscleGroups || [])],
                exercises: templateIsRest ? [] : JSON.parse(JSON.stringify(routineDay.exercises || []))
            };
        }

        // Tuần tương lai (> 0): hiển thị lịch dự kiến thuần từ kế hoạch mẫu
        if (weekOffset > 0) {
            const title = (routineDay.title || '').trim();
            return {
                planDetailId: routineDay.detailId,
                dayOrder: routineDay.dayOrder ?? idx + 1,
                date: dateStr,
                dayOfWeek: dayIndex,
                dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
                title,
                dayType: inferDayType(title, templateIsRest, routineDay.dayType),
                isRestDay: templateIsRest,
                skipped: false,
                customized: false,
                completed: false,
                loggedAt: undefined,
                durationMinutes: templateIsRest ? 0 : routineDay.estimatedDuration || 0,
                targetMuscleGroups: templateIsRest ? [] : [...(routineDay.targetMuscleGroups || [])],
                exercises: templateIsRest ? [] : JSON.parse(JSON.stringify(routineDay.exercises || []))
            };
        }

        const isSkipped = !templateIsRest && Boolean(skippedSet?.has(dayIndex));
        const override = !isSkipped ? overridesMap[dayIndex] : undefined;
        const prevDay = existingDays?.find((d) => d.dayOfWeek === dayIndex);

        if (isSkipped) {
            return {
                planDetailId: routineDay.detailId,
                dayOrder: routineDay.dayOrder ?? idx + 1,
                date: dateStr,
                dayOfWeek: dayIndex,
                dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
                title: (routineDay.title || '').trim(),
                dayType: 'REST',
                isRestDay: true,
                skipped: true,
                customized: false,
                completed: false,
                loggedAt: undefined,
                durationMinutes: 0,
                targetMuscleGroups: [],
                exercises: []
            };
        }

        if (override) {
            const resolvedIsRest =
                override.isRestDay !== undefined ? Boolean(override.isRestDay) : templateIsRest;
            const resolvedTitle =
                override.title !== undefined
                    ? override.title.trim()
                    : (routineDay.title || '').trim();
            const resolvedDayType =
                override.dayType ?? inferDayType(resolvedTitle, resolvedIsRest, routineDay.dayType);
            const resolvedExercises: RoutineExercise[] = resolvedIsRest
                ? []
                : JSON.parse(JSON.stringify(override.exercises ?? routineDay.exercises ?? []));
            const resolvedMuscles = resolvedIsRest
                ? []
                : [
                      ...(override.targetMuscleGroups ??
                          Array.from(new Set(resolvedExercises.map((e) => e.targetMuscle))))
                  ];
            const resolvedDuration = resolvedIsRest
                ? 0
                : override.durationMinutes ??
                  (resolvedExercises.length > 0
                      ? Math.max(30, resolvedExercises.length * 15)
                      : routineDay.estimatedDuration || 0);
            const preserveCompleted = resolvedIsRest
                ? false
                : Boolean(
                      matchedLog ||
                          (completedSet !== null
                              ? completedSet.has(dayIndex)
                              : prevDay?.completed)
                  );

            return {
                planDetailId: routineDay.detailId,
                dayOrder: routineDay.dayOrder ?? idx + 1,
                date: dateStr,
                dayOfWeek: dayIndex,
                dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
                title: resolvedTitle,
                dayType: resolvedDayType,
                isRestDay: resolvedIsRest,
                skipped: false,
                customized: true,
                completed: preserveCompleted,
                logId: matchedLog?.id,
                loggedAt: preserveCompleted
                    ? matchedLog?.createdAt || prevDay?.loggedAt
                    : undefined,
                durationMinutes: resolvedDuration,
                targetMuscleGroups: resolvedMuscles,
                exercises: resolvedExercises
            };
        }

        const isRest = templateIsRest;
        const title = (routineDay.title || '').trim();
        const preserveCompleted = isRest
            ? false
            : Boolean(
                  matchedLog ||
                      (completedSet !== null
                          ? completedSet.has(dayIndex)
                          : prevDay?.completed)
              );

        return {
            planDetailId: routineDay.detailId,
            dayOrder: routineDay.dayOrder ?? idx + 1,
            date: dateStr,
            dayOfWeek: dayIndex,
            dayLabel: DAY_LABELS_VI[dayIndex] || `N${idx + 1}`,
            title,
            dayType: inferDayType(title, isRest, routineDay.dayType),
            isRestDay: isRest,
            skipped: false,
            customized: false,
            completed: preserveCompleted,
            logId: matchedLog?.id,
            loggedAt: preserveCompleted ? matchedLog?.createdAt || prevDay?.loggedAt : undefined,
            durationMinutes: isRest ? 0 : routineDay.estimatedDuration || 0,
            targetMuscleGroups: isRest ? [] : [...(routineDay.targetMuscleGroups || [])],
            exercises: isRest ? [] : JSON.parse(JSON.stringify(routineDay.exercises || []))
        };
    });
}

export const workoutService = {
    // ----------------------------------------------------
    // 1. Quản lý Chu Kỳ Xoay Vòng & Lịch Tập (Cycle & Schedule)
    // ----------------------------------------------------

    /**
     * Đồng bộ tiến độ xoay vòng cho một routine.
     * - Nếu là routine đang kích hoạt: tự động tăng ngày theo số ngày thực tế đã trôi qua
     *   và tự động quay về Ngày 1 (tăng cycleCount, reset danh sách hoàn thành trong vòng)
     *   khi vượt quá tổng số ngày của kế hoạch (ví dụ sau Ngày 9 → Ngày 1).
     * - Nếu không active: giữ nguyên tiến độ đã lưu (không trôi ngày khi tạm dừng).
     */
    syncRoutineCycleProgress(
        routine: WorkoutRoutine,
        isActiveRoutine: boolean
    ): PlanCycleProgress | null {
        const totalDays = routine?.schedule?.length || 0;
        if (totalDays === 0) return null;

        const map = loadCycleProgressMap();
        const todayIso = getTodayIso();
        const existing = map[routine.id];

        if (!existing) {
            if (!isActiveRoutine) return null;
            const created: PlanCycleProgress = {
                routineId: routine.id,
                currentDayIndex: 0,
                cycleCount: 1,
                anchorDate: todayIso,
                completedDaysInCycle: [],
                skippedDaysInCycle: []
            };
            map[routine.id] = created;
            saveCycleProgressMap(map);
            return created;
        }

        let dirty = false;
        let currentDayIndex = Math.min(
            Math.max(0, Math.floor(existing.currentDayIndex || 0)),
            totalDays - 1
        );
        let cycleCount = Math.max(1, Math.floor(existing.cycleCount || 1));
        let anchorDate = existing.anchorDate || todayIso;
        let completedDaysInCycle = sanitizeCycleDayIndices(
            existing.completedDaysInCycle,
            totalDays
        );
        let skippedDaysInCycle = sanitizeCycleDayIndices(
            existing.skippedDaysInCycle,
            totalDays
        );

        if (
            currentDayIndex !== existing.currentDayIndex ||
            cycleCount !== existing.cycleCount ||
            anchorDate !== existing.anchorDate ||
            completedDaysInCycle.length !== (existing.completedDaysInCycle || []).length ||
            skippedDaysInCycle.length !== (existing.skippedDaysInCycle || []).length
        ) {
            dirty = true;
        }

        if (isActiveRoutine) {
            const elapsed = diffCalendarDays(anchorDate, todayIso);
            if (elapsed > 0) {
                const totalSteps = currentDayIndex + elapsed;
                const wrappedCycles = Math.floor(totalSteps / totalDays);
                currentDayIndex = totalSteps % totalDays;
                if (wrappedCycles > 0) {
                    cycleCount += wrappedCycles;
                    completedDaysInCycle = [];
                    skippedDaysInCycle = [];
                    clearActualOverridesForRoutine(routine.id);
                }
                anchorDate = todayIso;
                dirty = true;
            } else if (elapsed < 0) {
                anchorDate = todayIso;
                dirty = true;
            }
        }

        const nextProgress: PlanCycleProgress = {
            routineId: routine.id,
            currentDayIndex,
            cycleCount,
            anchorDate,
            completedDaysInCycle,
            skippedDaysInCycle,
            lastCompletedDate: existing.lastCompletedDate
        };

        if (dirty) {
            map[routine.id] = nextProgress;
            saveCycleProgressMap(map);
        }

        return nextProgress;
    },

    getAllCycleProgress(): Record<string, PlanCycleProgress> {
        const routines = this.getAllRoutines();
        const activeId = this.getActiveRoutineId();
        const result: Record<string, PlanCycleProgress> = {};

        for (const routine of routines) {
            const progress = this.syncRoutineCycleProgress(routine, routine.id === activeId);
            if (progress) {
                result[routine.id] = progress;
            }
        }

        return result;
    },

    getActiveCycleProgress(): PlanCycleProgress | null {
        const activeId = this.getActiveRoutineId();
        if (!activeId) return null;
        const routine = this.getAllRoutines().find((r) => r.id === activeId);
        if (!routine) return null;
        return this.syncRoutineCycleProgress(routine, true);
    },

    getScheduleFromRoutine(
        routine: WorkoutRoutine,
        progress?: PlanCycleProgress | null,
        weekOffset: number = 0
    ): WeeklyScheduleDay[] {
        const monday = getMondayOfWeek(weekOffset);
        return buildScheduleFromRoutine(
            monday,
            routine,
            null,
            progress ?? null,
            null,
            weekOffset,
            getCachedWorkoutLogsInternal()
        );
    },

    /**
     * Lấy lịch tập chi tiết cho một routine bất kỳ (có thể là routine đang xem trước hoặc đang kích hoạt).
     */
    getScheduleForRoutine(routineId: string, weekOffset: number = 0): WeeklyScheduleDay[] {
        const routine = this.getAllRoutines().find((r) => r.id === routineId);
        if (!routine) return this.getWeeklySchedule(weekOffset);

        const monday = getMondayOfWeek(weekOffset);
        const mondayStr = formatDateIso(monday);
        const isActive = this.getActiveRoutineId() === routineId;
        const progress = this.syncRoutineCycleProgress(routine, isActive);
        const dayOverrides =
            isActive && weekOffset === 0 && progress
                ? getActualOverridesForCycle(routineId, progress.cycleCount)
                : null;
        const existingDays =
            isActive && weekOffset === 0
                ? safeParseJson<WeeklyScheduleDay[] | null>(
                      localStorage.getItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`),
                      null
                  )
                : null;

        return buildScheduleFromRoutine(
            monday,
            routine,
            existingDays,
            progress,
            dayOverrides,
            weekOffset,
            getCachedWorkoutLogsInternal()
        );
    },

    /**
     * Khởi tạo hoặc lấy lịch tập thực tế của kế hoạch đang kích hoạt (từ plan mẫu + tinh chỉnh chu kỳ hiện tại).
     */
    getWeeklySchedule(weekOffset: number = 0): WeeklyScheduleDay[] {
        const monday = getMondayOfWeek(weekOffset);
        const mondayStr = formatDateIso(monday);
        const storageKey = `${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`;

        // Dọn cache nếu người dùng trước đó đang dùng các default routine đã bị gỡ
        const storedActiveId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
        if (storedActiveId && REMOVED_DEFAULT_ROUTINE_IDS.has(storedActiveId)) {
            localStorage.removeItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
            localStorage.removeItem(storageKey);
        }

        const routines = this.getAllRoutines();
        const activeRoutineId = this.getActiveRoutineId();
        const activeRoutine = activeRoutineId
            ? routines.find((r) => r.id === activeRoutineId)
            : undefined;
        const workoutLogs = getCachedWorkoutLogsInternal();

        const cached =
            weekOffset === 0
                ? safeParseJson<WeeklyScheduleDay[] | null>(
                      localStorage.getItem(storageKey),
                      null
                  )
                : null;

        if (activeRoutine) {
            const progress = this.syncRoutineCycleProgress(activeRoutine, true);
            const dayOverrides =
                weekOffset === 0 && progress
                    ? getActualOverridesForCycle(activeRoutine.id, progress.cycleCount)
                    : null;
            const days = buildScheduleFromRoutine(
                monday,
                activeRoutine,
                cached,
                progress,
                dayOverrides,
                weekOffset,
                workoutLogs
            );
            if (weekOffset === 0) {
                localStorage.setItem(storageKey, JSON.stringify(days));
            }
            return days;
        }

        if (Array.isArray(cached) && cached.length > 0) {
            return cached;
        }

        const emptyDays = buildEmptyWeekWithLogs(monday, 7, workoutLogs);
        if (weekOffset === 0) {
            localStorage.setItem(storageKey, JSON.stringify(emptyDays));
        }
        return emptyDays;
    },

    saveWeeklySchedule(days: WeeklyScheduleDay[], weekOffset: number = 0): void {
        const monday = getMondayOfWeek(weekOffset);
        const mondayStr = formatDateIso(monday);
        const storageKey = `${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`;
        localStorage.setItem(storageKey, JSON.stringify(days));
    },

    /**
     * Kích hoạt một kế hoạch tập luyện:
     * - Nếu kế hoạch này đã từng chạy trước đó, tiếp tục đúng ngày đã nhớ và đặt lại mốc hôm nay.
     * - Nếu lần đầu kích hoạt, bắt đầu từ Ngày 1 (Vòng 1).
     */
    activateRoutine(
        routineId: string,
        weekOffset: number = 0
    ): { schedule: WeeklyScheduleDay[]; progress: PlanCycleProgress | null } {
        const routines = this.getAllRoutines();
        const routine = routines.find((r) => r.id === routineId);
        if (!routine) {
            return {
                schedule: this.getWeeklySchedule(weekOffset),
                progress: this.getActiveCycleProgress()
            };
        }

        const prevActiveId = this.getActiveRoutineId();
        localStorage.setItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID, routineId);

        const totalDays = Math.max(1, routine.schedule?.length || 1);
        const todayIso = getTodayIso();
        const map = loadCycleProgressMap();

        if (prevActiveId !== routineId) {
            const existing = map[routineId];
            if (existing) {
                map[routineId] = {
                    ...existing,
                    currentDayIndex: Math.min(
                        Math.max(0, Math.floor(existing.currentDayIndex || 0)),
                        totalDays - 1
                    ),
                    cycleCount: Math.max(1, Math.floor(existing.cycleCount || 1)),
                    anchorDate: todayIso,
                    completedDaysInCycle: sanitizeCycleDayIndices(
                        existing.completedDaysInCycle,
                        totalDays
                    ),
                    skippedDaysInCycle: sanitizeCycleDayIndices(
                        existing.skippedDaysInCycle,
                        totalDays
                    )
                };
            } else {
                map[routineId] = {
                    routineId,
                    currentDayIndex: 0,
                    cycleCount: 1,
                    anchorDate: todayIso,
                    completedDaysInCycle: [],
                    skippedDaysInCycle: []
                };
            }
            saveCycleProgressMap(map);
        }

        const progress = this.syncRoutineCycleProgress(routine, true);
        const dayOverrides = progress
            ? getActualOverridesForCycle(routine.id, progress.cycleCount)
            : null;
        const monday = getMondayOfWeek(weekOffset);
        const mondayStr = formatDateIso(monday);
        const storageKey = `${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`;
        const days = buildScheduleFromRoutine(monday, routine, null, progress, dayOverrides);
        localStorage.setItem(storageKey, JSON.stringify(days));

        return { schedule: days, progress };
    },

    /**
     * Chuyển thủ công sang ngày tiếp theo trong chu kỳ (sau ngày cuối sẽ tự quay về Ngày 1 và tăng số vòng).
     */
    advanceCycleDay(
        routineId?: string,
        weekOffset: number = 0
    ): { schedule: WeeklyScheduleDay[]; progress: PlanCycleProgress | null; wrapped: boolean } {
        const targetId = routineId || this.getActiveRoutineId();
        if (!targetId) {
            return { schedule: this.getWeeklySchedule(weekOffset), progress: null, wrapped: false };
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        const totalDays = routine?.schedule?.length || 0;
        if (!routine || totalDays === 0) {
            return { schedule: this.getWeeklySchedule(weekOffset), progress: null, wrapped: false };
        }

        const isActive = targetId === this.getActiveRoutineId();
        const todayIso = getTodayIso();
        const current = this.syncRoutineCycleProgress(routine, isActive) || {
            routineId: routine.id,
            currentDayIndex: 0,
            cycleCount: 1,
            anchorDate: todayIso,
            completedDaysInCycle: []
        };

        const wrapped = current.currentDayIndex + 1 >= totalDays;
        if (wrapped) {
            clearActualOverridesForRoutine(routine.id);
        }
        const nextDayIndex = (current.currentDayIndex + 1) % totalDays;
        const updatedProgress: PlanCycleProgress = {
            ...current,
            currentDayIndex: nextDayIndex,
            cycleCount: wrapped ? current.cycleCount + 1 : current.cycleCount,
            anchorDate: todayIso,
            completedDaysInCycle: wrapped ? [] : [...current.completedDaysInCycle],
            skippedDaysInCycle: wrapped ? [] : [...(current.skippedDaysInCycle || [])]
        };

        const map = loadCycleProgressMap();
        map[routine.id] = updatedProgress;
        saveCycleProgressMap(map);

        const dayOverrides = isActive
            ? getActualOverridesForCycle(routine.id, updatedProgress.cycleCount)
            : null;
        const monday = getMondayOfWeek(weekOffset);
        const days = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            updatedProgress,
            dayOverrides
        );
        if (isActive) {
            const mondayStr = formatDateIso(monday);
            localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        }

        return { schedule: days, progress: updatedProgress, wrapped };
    },

    /**
     * Đặt lại vị trí ngày hiện tại của chu kỳ (ví dụ đang tập dở ở Ngày 4/9).
     */
    setCycleDay(
        dayIndex: number,
        routineId?: string,
        weekOffset: number = 0
    ): { schedule: WeeklyScheduleDay[]; progress: PlanCycleProgress | null } {
        const targetId = routineId || this.getActiveRoutineId();
        if (!targetId) {
            return { schedule: this.getWeeklySchedule(weekOffset), progress: null };
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        const totalDays = routine?.schedule?.length || 0;
        if (!routine || totalDays === 0) {
            return { schedule: this.getWeeklySchedule(weekOffset), progress: null };
        }

        const isActive = targetId === this.getActiveRoutineId();
        const todayIso = getTodayIso();
        const current = this.syncRoutineCycleProgress(routine, isActive) || {
            routineId: routine.id,
            currentDayIndex: 0,
            cycleCount: 1,
            anchorDate: todayIso,
            completedDaysInCycle: []
        };

        const normalizedIndex = ((dayIndex % totalDays) + totalDays) % totalDays;
        const updatedProgress: PlanCycleProgress = {
            ...current,
            currentDayIndex: normalizedIndex,
            anchorDate: todayIso
        };

        const map = loadCycleProgressMap();
        map[routine.id] = updatedProgress;
        saveCycleProgressMap(map);

        const dayOverrides = isActive
            ? getActualOverridesForCycle(routine.id, updatedProgress.cycleCount)
            : null;
        const monday = getMondayOfWeek(weekOffset);
        const days = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            updatedProgress,
            dayOverrides
        );
        if (isActive) {
            const mondayStr = formatDateIso(monday);
            localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        }

        return { schedule: days, progress: updatedProgress };
    },

    /**
     * Đánh dấu hoàn thành một ngày tập hoặc check-in nhanh
     */
    async toggleDayComplete(
        dayOfWeek: number,
        weekOffset: number = 0,
        completedState?: boolean,
        routineId?: string
    ): Promise<WeeklyScheduleDay[]> {
        const targetId = routineId || this.getActiveRoutineId();
        const days = targetId
            ? this.getScheduleForRoutine(targetId, weekOffset)
            : this.getWeeklySchedule(weekOffset);
        const day = days.find((d) => d.dayOfWeek === dayOfWeek);
        if (!day) return days;

        const nextCompleted = completedState !== undefined ? completedState : !day.completed;
        day.completed = nextCompleted;
        if (nextCompleted) {
            day.loggedAt = new Date().toISOString();
        } else {
            day.loggedAt = undefined;
        }

        if (targetId) {
            const routine = this.getAllRoutines().find((r) => r.id === targetId);
            if (routine) {
                const isActive = targetId === this.getActiveRoutineId();
                const current = this.syncRoutineCycleProgress(routine, isActive) || {
                    routineId: targetId,
                    currentDayIndex: 0,
                    cycleCount: 1,
                    anchorDate: getTodayIso(),
                    completedDaysInCycle: []
                };
                const completedSet = new Set(current.completedDaysInCycle);
                if (nextCompleted && !day.isRestDay) {
                    completedSet.add(dayOfWeek);
                } else {
                    completedSet.delete(dayOfWeek);
                }
                const map = loadCycleProgressMap();
                map[targetId] = {
                    ...current,
                    completedDaysInCycle: Array.from(completedSet).sort((a, b) => a - b),
                    lastCompletedDate: nextCompleted ? getTodayIso() : current.lastCompletedDate
                };
                saveCycleProgressMap(map);
            }
        }

        if (!targetId || targetId === this.getActiveRoutineId()) {
            this.saveWeeklySchedule(days, weekOffset);
        }

        // Đồng bộ gọi API backend nếu đánh dấu hoàn thành và có token
        if (nextCompleted && !day.isRestDay) {
            const logDetails = buildIdealLogDetails(day.exercises, getCachedExerciseCatalog());

            try {
                await this.logWorkoutToApi({
                    workoutName: day.title || `Day ${day.dayOfWeek + 1}`,
                    durationMinutes: day.durationMinutes || 45,
                    dayOfWeek: day.dayOfWeek,
                    date: day.date,
                    workoutDate: day.date,
                    planDetailId: day.planDetailId ?? null,
                    muscleGroups: day.targetMuscleGroups,
                    details: logDetails,
                    notes: `Hoàn thành qua Shwi Workout Tracker (${day.exercises.length} bài tập)`
                });
            } catch (err) {
                console.warn('API workout sync failed (offline or network issue):', err);
            }
        }

        return days;
    },

    /**
     * Đánh dấu hoàn thành buổi tập trong điều kiện lý tưởng (tập hết toàn bộ bài tập trong thời gian dự kiến)
     * và tạo bản ghi WorkoutLog trên backend.
     */
    async markDayCompleteIdeal(
        dayOfWeek: number,
        weekOffset: number = 0,
        routineId?: string
    ): Promise<{
        schedule: WeeklyScheduleDay[];
        durationMinutes: number;
        exerciseCount: number;
        synced: boolean;
    }> {
        const targetId = routineId || this.getActiveRoutineId();
        const days = targetId
            ? this.getScheduleForRoutine(targetId, weekOffset)
            : this.getWeeklySchedule(weekOffset);
        const day = days.find((d) => d.dayOfWeek === dayOfWeek);
        if (!day || day.isRestDay) {
            return { schedule: days, durationMinutes: 0, exerciseCount: 0, synced: false };
        }

        const estimatedDuration =
            day.durationMinutes > 0
                ? day.durationMinutes
                : Math.max(45, day.exercises.length * 15);
        const todayIso = getTodayIso();

        day.completed = true;
        day.skipped = false;
        day.durationMinutes = estimatedDuration;
        day.loggedAt = new Date().toISOString();

        if (targetId) {
            const routine = this.getAllRoutines().find((r) => r.id === targetId);
            if (routine) {
                const isActive = targetId === this.getActiveRoutineId();
                const current = this.syncRoutineCycleProgress(routine, isActive) || {
                    routineId: targetId,
                    currentDayIndex: 0,
                    cycleCount: 1,
                    anchorDate: todayIso,
                    completedDaysInCycle: [],
                    skippedDaysInCycle: []
                };
                const completedSet = new Set(current.completedDaysInCycle || []);
                completedSet.add(dayOfWeek);
                const skippedSet = new Set(current.skippedDaysInCycle || []);
                skippedSet.delete(dayOfWeek);

                const map = loadCycleProgressMap();
                map[targetId] = {
                    ...current,
                    completedDaysInCycle: Array.from(completedSet).sort((a, b) => a - b),
                    skippedDaysInCycle: Array.from(skippedSet).sort((a, b) => a - b),
                    lastCompletedDate: todayIso
                };
                saveCycleProgressMap(map);
            }
        }

        const activeId = this.getActiveRoutineId();
        if (!targetId || targetId === activeId) {
            const mondayStr = formatDateIso(getMondayOfWeek(weekOffset));
            localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        }

        const logDetails = buildIdealLogDetails(day.exercises, getCachedExerciseCatalog());
        const shouldAutoPopulateOnServer =
            Boolean(day.planDetailId) && logDetails.length === 0 && day.exercises.length > 0;

        let synced = false;
        try {
            const resp = await this.logWorkoutToApi({
                workoutName: day.title || `Day ${day.dayOfWeek + 1}`,
                durationMinutes: estimatedDuration,
                dayOfWeek: day.dayOfWeek,
                date: day.date,
                workoutDate: todayIso,
                planDetailId: day.planDetailId ?? null,
                muscleGroups: day.targetMuscleGroups,
                ...(shouldAutoPopulateOnServer ? {} : { details: logDetails }),
                notes: 'Hoàn thành toàn bộ bài tập theo kế hoạch (điều kiện lý tưởng)'
            });
            synced = Boolean(resp);
        } catch (err) {
            console.warn('API ideal workout log sync failed (offline or network issue):', err);
        }

        return {
            schedule: days,
            durationMinutes: estimatedDuration,
            exerciseCount: day.exercises.length,
            synced
        };
    },

    /**
     * Skip buổi tập hiện tại (tạm chuyển thành ngày nghỉ) mà không làm mất danh sách bài tập gốc của plan.
     */
    skipDayAsRest(
        dayOfWeek: number,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        const targetId = routineId || this.getActiveRoutineId();
        if (!targetId) {
            return this.updateDayType(dayOfWeek, 'REST', weekOffset, routineId);
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        if (!routine) {
            return this.updateDayType(dayOfWeek, 'REST', weekOffset, routineId);
        }

        const monday = getMondayOfWeek(weekOffset);
        const isActive = targetId === this.getActiveRoutineId();
        const todayIso = getTodayIso();
        const current = this.syncRoutineCycleProgress(routine, isActive) || {
            routineId: targetId,
            currentDayIndex: 0,
            cycleCount: 1,
            anchorDate: todayIso,
            completedDaysInCycle: [],
            skippedDaysInCycle: []
        };

        const skippedSet = new Set(current.skippedDaysInCycle || []);
        skippedSet.add(dayOfWeek);
        const completedSet = new Set(current.completedDaysInCycle || []);
        completedSet.delete(dayOfWeek);

        const updatedProgress: PlanCycleProgress = {
            ...current,
            completedDaysInCycle: Array.from(completedSet).sort((a, b) => a - b),
            skippedDaysInCycle: Array.from(skippedSet).sort((a, b) => a - b)
        };

        const map = loadCycleProgressMap();
        map[targetId] = updatedProgress;
        saveCycleProgressMap(map);

        const dayOverrides = getActualOverridesForCycle(targetId, updatedProgress.cycleCount);
        const days = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            updatedProgress,
            dayOverrides
        );
        if (isActive) {
            const mondayStr = formatDateIso(monday);
            localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        }

        return days;
    },

    /**
     * Khôi phục lại buổi tập từ trạng thái đã skip về nguyên trạng trong kế hoạch mẫu (kèm override nếu có).
     */
    restoreSkippedDay(
        dayOfWeek: number,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        const targetId = routineId || this.getActiveRoutineId();
        if (!targetId) {
            return this.updateDayType(dayOfWeek, 'WORKOUT', weekOffset, routineId);
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        if (!routine) {
            return this.updateDayType(dayOfWeek, 'WORKOUT', weekOffset, routineId);
        }

        const monday = getMondayOfWeek(weekOffset);
        const isActive = targetId === this.getActiveRoutineId();
        const current = this.syncRoutineCycleProgress(routine, isActive);
        if (!current) {
            return buildScheduleFromRoutine(monday, routine, null, null);
        }

        const skippedSet = new Set(current.skippedDaysInCycle || []);
        skippedSet.delete(dayOfWeek);

        const updatedProgress: PlanCycleProgress = {
            ...current,
            skippedDaysInCycle: Array.from(skippedSet).sort((a, b) => a - b)
        };

        const map = loadCycleProgressMap();
        map[targetId] = updatedProgress;
        saveCycleProgressMap(map);

        const dayOverrides = isActive
            ? getActualOverridesForCycle(targetId, updatedProgress.cycleCount)
            : null;
        const days = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            updatedProgress,
            dayOverrides
        );
        if (isActive) {
            const mondayStr = formatDateIso(monday);
            localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        }

        return days;
    },

    /**
     * Đặt lại 1 ngày thực tế về đúng cấu hình kế hoạch mẫu (Left Blueprint) mà không làm thay đổi plan gốc.
     */
    resetDayToBlueprint(
        dayOfWeek: number,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        const activeId = this.getActiveRoutineId();
        const targetId = routineId || activeId;
        if (!targetId || targetId !== activeId) {
            return targetId ? this.getScheduleForRoutine(targetId, weekOffset) : this.getWeeklySchedule(weekOffset);
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        if (!routine) return this.getWeeklySchedule(weekOffset);

        deleteActualDayOverride(targetId, dayOfWeek);

        const current = this.syncRoutineCycleProgress(routine, true);
        if (current?.skippedDaysInCycle?.includes(dayOfWeek)) {
            const map = loadCycleProgressMap();
            map[targetId] = {
                ...current,
                skippedDaysInCycle: current.skippedDaysInCycle.filter((idx) => idx !== dayOfWeek)
            };
            saveCycleProgressMap(map);
        }

        const monday = getMondayOfWeek(weekOffset);
        const refreshedProgress = this.syncRoutineCycleProgress(routine, true);
        const dayOverrides = refreshedProgress
            ? getActualOverridesForCycle(targetId, refreshedProgress.cycleCount)
            : null;
        const days = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            refreshedProgress,
            dayOverrides
        );
        const mondayStr = formatDateIso(monday);
        localStorage.setItem(`${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`, JSON.stringify(days));
        return days;
    },

    /**
     * Helper nội bộ chỉ cập nhật lịch thực tế (ActualDayOverride / ACTIVE_SCHEDULE),
     * tuyệt đối không chỉnh sửa kế hoạch mẫu (CUSTOM_ROUTINES) hoặc gọi PUT /workout-plans.
     */
    _updateActualScheduleDay(
        dayOfWeek: number,
        weekOffset: number,
        routineId: string | undefined,
        mutator: (day: WeeklyScheduleDay) => void
    ): WeeklyScheduleDay[] {
        const activeId = this.getActiveRoutineId();
        const targetId = routineId || activeId;

        if (targetId && targetId !== activeId) {
            // Đang xem trước kế hoạch chưa kích hoạt -> chỉ đọc, không chỉnh sửa
            return this.getScheduleForRoutine(targetId, weekOffset);
        }

        if (!targetId) {
            const days = this.getWeeklySchedule(weekOffset);
            const targetDay = days.find((d) => d.dayOfWeek === dayOfWeek);
            if (!targetDay) return days;
            mutator(targetDay);
            this.saveWeeklySchedule(days, weekOffset);
            return days;
        }

        const routine = this.getAllRoutines().find((r) => r.id === targetId);
        if (!routine) return this.getWeeklySchedule(weekOffset);

        const monday = getMondayOfWeek(weekOffset);
        let progress = this.syncRoutineCycleProgress(routine, true) || {
            routineId: targetId,
            currentDayIndex: 0,
            cycleCount: 1,
            anchorDate: getTodayIso(),
            completedDaysInCycle: [],
            skippedDaysInCycle: []
        };

        const currentOverrides = getActualOverridesForCycle(targetId, progress.cycleCount);
        const baseDays = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            progress,
            currentOverrides
        );
        const day = baseDays.find((d) => d.dayOfWeek === dayOfWeek);
        if (!day) return baseDays;

        const wasSkipped = Boolean(day.skipped);
        mutator(day);

        if (wasSkipped && !day.isRestDay) {
            const nextSkipped = (progress.skippedDaysInCycle || []).filter(
                (idx) => idx !== dayOfWeek
            );
            const map = loadCycleProgressMap();
            progress = {
                ...progress,
                skippedDaysInCycle: nextSkipped
            };
            map[targetId] = progress;
            saveCycleProgressMap(map);
        }

        setActualDayOverride(targetId, progress.cycleCount, dayOfWeek, {
            dayOfWeek,
            title: day.title,
            dayType: day.dayType,
            isRestDay: day.isRestDay,
            durationMinutes: day.durationMinutes,
            targetMuscleGroups: [...(day.targetMuscleGroups || [])],
            exercises: JSON.parse(JSON.stringify(day.exercises || []))
        });

        const updatedOverrides = getActualOverridesForCycle(targetId, progress.cycleCount);
        const rebuiltDays = buildScheduleFromRoutine(
            monday,
            routine,
            null,
            progress,
            updatedOverrides
        );
        const mondayStr = formatDateIso(monday);
        localStorage.setItem(
            `${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`,
            JSON.stringify(rebuiltDays)
        );
        return rebuiltDays;
    },

    /**
     * Thêm bài tập vào 1 ngày trong lịch thực tế (không làm thay đổi plan lý thuyết bên trái).
     */
    addExerciseToDay(
        dayOfWeek: number,
        exercise: RoutineExercise,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        return this._updateActualScheduleDay(dayOfWeek, weekOffset, routineId, (day) => {
            if (day.isRestDay) {
                day.isRestDay = false;
                day.dayType = 'WORKOUT';
                day.skipped = false;
                if (!day.title) {
                    day.title = `Tăng cường ${exercise.nameVi || exercise.name}`;
                }
            }

            if (!day.targetMuscleGroups.includes(exercise.targetMuscle)) {
                day.targetMuscleGroups.push(exercise.targetMuscle);
            }

            day.exercises.push({
                ...exercise,
                exerciseOrder: day.exercises.length + 1
            });
            day.durationMinutes = Math.max(30, day.exercises.length * 15);
        });
    },

    /**
     * Xóa bài tập khỏi 1 ngày thực tế (giữ nguyên loại WORKOUT để có thể thêm bài thay thế).
     */
    removeExerciseFromDay(
        dayOfWeek: number,
        exerciseId: string,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        return this._updateActualScheduleDay(dayOfWeek, weekOffset, routineId, (day) => {
            day.exercises = day.exercises
                .filter((e) => e.id !== exerciseId)
                .map((e, idx) => ({ ...e, exerciseOrder: idx + 1 }));
            day.targetMuscleGroups = Array.from(
                new Set(day.exercises.map((e) => e.targetMuscle))
            );
            day.durationMinutes =
                day.exercises.length > 0 ? Math.max(30, day.exercises.length * 15) : 0;
        });
    },

    /**
     * Cập nhật thông số thực tế (sets, reps, weightKg) của một bài tập trong ngày.
     */
    updateExerciseInDay(
        dayOfWeek: number,
        exerciseId: string,
        patch: Partial<Pick<RoutineExercise, 'sets' | 'reps' | 'weightKg' | 'restSeconds'>>,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        return this._updateActualScheduleDay(dayOfWeek, weekOffset, routineId, (day) => {
            const targetEx = day.exercises.find((e) => e.id === exerciseId);
            if (targetEx) {
                Object.assign(targetEx, patch);
            }
        });
    },

    /**
     * Đổi loại buổi tập thực tế cho 1 ngày (REST hoặc WORKOUT) — không sửa kế hoạch mẫu.
     */
    updateDayType(
        dayOfWeek: number,
        dayType: WorkoutDayType,
        weekOffset: number = 0,
        routineId?: string
    ): WeeklyScheduleDay[] {
        const activeId = this.getActiveRoutineId();
        const targetId = routineId || activeId;
        const currentDays = targetId
            ? this.getScheduleForRoutine(targetId, weekOffset)
            : this.getWeeklySchedule(weekOffset);
        const currentDay = currentDays.find((d) => d.dayOfWeek === dayOfWeek);

        if (currentDay?.skipped && dayType === 'WORKOUT') {
            return this.restoreSkippedDay(dayOfWeek, weekOffset, routineId);
        }

        return this._updateActualScheduleDay(dayOfWeek, weekOffset, routineId, (day) => {
            if (dayType === 'REST') {
                day.isRestDay = true;
                day.dayType = 'REST';
                day.skipped = false;
                day.completed = false;
                day.title = 'Rest Day';
                day.targetMuscleGroups = [];
                day.durationMinutes = 0;
                day.exercises = [];
            } else {
                day.isRestDay = false;
                day.dayType = 'WORKOUT';
                day.skipped = false;
                if (!day.title || day.title === 'Rest Day') {
                    day.title = `Workout Session`;
                }
                day.durationMinutes = Math.max(45, day.exercises.length * 15);
            }
        });
    },

    // ----------------------------------------------------
    // 2. Quản lý Custom Routines & API Sync (WorkoutPlan / Detail / Ex)
    // ----------------------------------------------------

    getExerciseLibrary(): ExerciseItem[] {
        return getCachedExerciseCatalog();
    },

    async fetchExercisesFromApi(): Promise<ExerciseItem[]> {
        try {
            const resp = await fetchBackendJson<{ exercises: ApiExercise[] }>('/exercises?limit=1500');
            if (!resp || !Array.isArray(resp.exercises) || resp.exercises.length === 0) {
                return getCachedExerciseCatalog();
            }
            const mapped = resp.exercises.map(mapApiExerciseToExerciseItem);
            exerciseCatalogCache = mapped;
            try {
                localStorage.setItem(STORAGE_KEYS.EXERCISE_CATALOG, JSON.stringify(mapped));
            } catch (storageErr) {
                console.warn('Failed to cache exercise catalog locally:', storageErr);
            }
            return mapped;
        } catch (err) {
            console.warn('Failed to fetch exercises from API, using cached catalog:', err);
            return getCachedExerciseCatalog();
        }
    },

    async fetchPlansFromApi(): Promise<WorkoutRoutine[]> {
        try {
            const resp = await fetchBackendJson<{ plans: ApiWorkoutPlan[] }>('/workout-plans');
            if (!resp || !Array.isArray(resp.plans)) {
                return this.getAllRoutines();
            }
            const catalog = getCachedExerciseCatalog();
            const mapped = resp.plans.map((p) => mapApiPlanToRoutine(p, catalog));
            localStorage.setItem(STORAGE_KEYS.CUSTOM_ROUTINES, JSON.stringify(mapped));

            const activeId = this.getActiveRoutineId();
            if (mapped.length > 0 && (!activeId || !mapped.some((r) => r.id === activeId))) {
                this.activateRoutine(mapped[0].id, 0);
            } else if (mapped.length === 0) {
                localStorage.removeItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
            }

            return mapped;
        } catch (err) {
            console.warn('Failed to fetch workout plans from API, using local routines:', err);
            return this.getAllRoutines();
        }
    },

    async createPlan(
        payload: WorkoutPlanUpsertPayload,
        options: { activate?: boolean } = {}
    ): Promise<WorkoutRoutine> {
        const shouldActivate = options.activate !== false;
        const catalog = getCachedExerciseCatalog();
        const apiResp = await fetchBackendJson<{ plan: ApiWorkoutPlan }>('/workout-plans', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        const savedRoutine = apiResp?.plan
            ? mapApiPlanToRoutine(apiResp.plan, catalog)
            : buildLocalRoutineFromPayload(payload, catalog);

        this.saveCustomRoutine(savedRoutine);
        if (shouldActivate) {
            this.activateRoutine(savedRoutine.id, 0);
        }
        return savedRoutine;
    },

    async updatePlan(
        routine: WorkoutRoutine,
        payload: WorkoutPlanUpsertPayload
    ): Promise<WorkoutRoutine> {
        const catalog = getCachedExerciseCatalog();
        const token = localStorage.getItem('shwi_auth_token');
        let savedRoutine: WorkoutRoutine;

        if (token) {
            const path = routine.planId ? `/workout-plans/${routine.planId}` : '/workout-plans';
            const method = routine.planId ? 'PUT' : 'POST';
            const apiResp = await fetchBackendJson<{ plan: ApiWorkoutPlan }>(path, {
                method,
                body: JSON.stringify(payload)
            });
            savedRoutine = apiResp?.plan
                ? mapApiPlanToRoutine(apiResp.plan, catalog)
                : buildLocalRoutineFromPayload(payload, catalog, routine);
        } else {
            savedRoutine = buildLocalRoutineFromPayload(payload, catalog, routine);
        }

        if (savedRoutine.id !== routine.id) {
            const existingRoutines = this.getAllRoutines().filter((r) => r.id !== routine.id);
            localStorage.setItem(STORAGE_KEYS.CUSTOM_ROUTINES, JSON.stringify(existingRoutines));
        }

        clearActualOverridesForRoutine(routine.id);
        clearActualOverridesForRoutine(savedRoutine.id);
        this.saveCustomRoutine(savedRoutine);
        if (this.getActiveRoutineId() === routine.id || this.getActiveRoutineId() === savedRoutine.id) {
            this.activateRoutine(savedRoutine.id, 0);
        }
        return savedRoutine;
    },

    async deletePlan(routine: WorkoutRoutine): Promise<WorkoutRoutine[]> {
        if (routine.planId) {
            await fetchBackendJson(`/workout-plans/${routine.planId}`, { method: 'DELETE' });
        }
        return this.deleteCustomRoutine(routine.id);
    },

    async duplicatePlan(
        routine: WorkoutRoutine,
        copySuffix: string = '(Copy)'
    ): Promise<WorkoutRoutine | null> {
        const basePayload = routineToUpsertPayload(routine, getCachedExerciseCatalog());
        const clonedPayload: WorkoutPlanUpsertPayload = {
            ...basePayload,
            name: `${routine.name} ${copySuffix}`.trim(),
            priority: undefined,
            details: basePayload.details.map((d) => ({
                dayOrder: d.dayOrder,
                title: d.title,
                dayType: d.dayType,
                exercises: d.exercises.map((ex) => ({
                    ...(ex.exerciseId !== undefined ? { exerciseId: ex.exerciseId } : {}),
                    ...(ex.slug ? { slug: ex.slug } : {}),
                    exerciseOrder: ex.exerciseOrder,
                    sets: ex.sets,
                    reps: ex.reps,
                    weightKg: ex.weightKg,
                    restSeconds: normalizeRestSecondsValue(ex.restSeconds)
                }))
            }))
        };
        return this.createPlan(clonedPayload, { activate: false });
    },

    async saveCurrentWeekAsPlan(
        planName: string,
        weekOffset: number = 0
    ): Promise<WorkoutRoutine> {
        const draftRoutine = this.saveCurrentWeekAsRoutine(planName, weekOffset);
        const token = localStorage.getItem('shwi_auth_token');
        if (!token) return draftRoutine;

        const payload = routineToUpsertPayload(draftRoutine, getCachedExerciseCatalog());
        const saved = await this.createPlan(payload, { activate: true });
        if (saved.id !== draftRoutine.id) {
            const remaining = this.getAllRoutines().filter((r) => r.id !== draftRoutine.id);
            localStorage.setItem(STORAGE_KEYS.CUSTOM_ROUTINES, JSON.stringify(remaining));
        }
        return saved;
    },

    getActiveRoutineId(): string | null {
        const storedId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
        if (!storedId || REMOVED_DEFAULT_ROUTINE_IDS.has(storedId)) {
            return null;
        }
        const routines = this.getAllRoutines();
        return routines.some((r) => r.id === storedId) ? storedId : null;
    },

    getAllRoutines(): WorkoutRoutine[] {
        const parsed = safeParseJson<WorkoutRoutine[] | null>(
            localStorage.getItem(STORAGE_KEYS.CUSTOM_ROUTINES),
            null
        );
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((r) => r && !REMOVED_DEFAULT_ROUTINE_IDS.has(r.id));
    },

    saveCustomRoutine(routine: WorkoutRoutine): WorkoutRoutine[] {
        const customRoutines = this.getAllRoutines();

        const existingIndex = customRoutines.findIndex((r) => r.id === routine.id);
        if (existingIndex >= 0) {
            customRoutines[existingIndex] = routine;
        } else {
            customRoutines.push(routine);
        }

        localStorage.setItem(STORAGE_KEYS.CUSTOM_ROUTINES, JSON.stringify(customRoutines));

        // Đảm bảo dữ liệu chu kỳ khớp với độ dài & trạng thái nghỉ mới của routine
        const map = loadCycleProgressMap();
        const existingProgress = map[routine.id];
        const totalDays = routine.schedule?.length || 0;
        if (existingProgress && totalDays > 0) {
            const restIndices = new Set(
                routine.schedule.map((d, idx) => (d.isRestDay ? idx : -1)).filter((i) => i >= 0)
            );
            map[routine.id] = {
                ...existingProgress,
                currentDayIndex: Math.min(
                    Math.max(0, existingProgress.currentDayIndex),
                    totalDays - 1
                ),
                completedDaysInCycle: sanitizeCycleDayIndices(
                    existingProgress.completedDaysInCycle,
                    totalDays,
                    restIndices
                ),
                skippedDaysInCycle: sanitizeCycleDayIndices(
                    existingProgress.skippedDaysInCycle,
                    totalDays,
                    restIndices
                )
            };
            saveCycleProgressMap(map);
        }

        return customRoutines;
    },

    deleteCustomRoutine(routineId: string): WorkoutRoutine[] {
        const customRoutines = this.getAllRoutines().filter((r) => r.id !== routineId);
        localStorage.setItem(STORAGE_KEYS.CUSTOM_ROUTINES, JSON.stringify(customRoutines));

        clearActualOverridesForRoutine(routineId);

        const map = loadCycleProgressMap();
        if (map[routineId]) {
            delete map[routineId];
            saveCycleProgressMap(map);
        }

        const activeId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
        if (activeId === routineId) {
            if (customRoutines.length > 0) {
                this.activateRoutine(customRoutines[0].id, 0);
            } else {
                localStorage.removeItem(STORAGE_KEYS.ACTIVE_ROUTINE_ID);
                const monday = getMondayOfWeek(0);
                const mondayStr = formatDateIso(monday);
                const storageKey = `${STORAGE_KEYS.ACTIVE_SCHEDULE}_${mondayStr}`;
                const emptyDays = createEmptyWeekSchedule(monday);
                localStorage.setItem(storageKey, JSON.stringify(emptyDays));
            }
        }

        return customRoutines;
    },

    /**
     * Lưu kết quả một buổi tập thực tế (WorkoutLog) từ WorkoutSession và cập nhật trạng thái hoàn thành chu kỳ.
     */
    async completeWorkoutSession(params: {
        routineId?: string;
        dayOfWeek: number;
        planDetailId?: number;
        workoutName: string;
        workoutDate: string;
        durationMinutes: number;
        exercises: RoutineExercise[];
        notes?: string;
    }): Promise<{ schedule: WeeklyScheduleDay[]; logId: number | null; synced: boolean }> {
        const targetId = params.routineId || this.getActiveRoutineId() || undefined;
        const durationMinutes = Math.max(1, Math.round(params.durationMinutes || 1));
        const todayIso = params.workoutDate || getTodayIso();

        if (targetId) {
            const routine = this.getAllRoutines().find((r) => r.id === targetId);
            if (routine) {
                const isActive = targetId === this.getActiveRoutineId();
                const current = this.syncRoutineCycleProgress(routine, isActive) || {
                    routineId: targetId,
                    currentDayIndex: 0,
                    cycleCount: 1,
                    anchorDate: getTodayIso(),
                    completedDaysInCycle: [],
                    skippedDaysInCycle: []
                };
                const completedSet = new Set(current.completedDaysInCycle || []);
                completedSet.add(params.dayOfWeek);
                const skippedSet = new Set(current.skippedDaysInCycle || []);
                skippedSet.delete(params.dayOfWeek);

                const map = loadCycleProgressMap();
                map[targetId] = {
                    ...current,
                    completedDaysInCycle: Array.from(completedSet).sort((a, b) => a - b),
                    skippedDaysInCycle: Array.from(skippedSet).sort((a, b) => a - b),
                    lastCompletedDate: todayIso
                };
                saveCycleProgressMap(map);
            }
        }

        const logDetails = buildIdealLogDetails(params.exercises, getCachedExerciseCatalog());
        const shouldAutoPopulateOnServer =
            Boolean(params.planDetailId) &&
            logDetails.length === 0 &&
            params.exercises.length > 0;

        let synced = false;
        let logId: number | null = null;
        try {
            const resp = await this.logWorkoutToApi({
                workoutName: params.workoutName || `Day ${params.dayOfWeek + 1}`,
                durationMinutes,
                dayOfWeek: params.dayOfWeek,
                date: todayIso,
                workoutDate: todayIso,
                planDetailId: params.planDetailId ?? null,
                muscleGroups: Array.from(new Set(params.exercises.map((e) => e.targetMuscle))),
                ...(shouldAutoPopulateOnServer ? {} : { details: logDetails }),
                notes:
                    params.notes ||
                    `Hoàn thành buổi tập (${params.exercises.length} bài tập · ${durationMinutes} phút)`
            });
            if (resp?.log?.id) {
                logId = Number(resp.log.id);
            }
            synced = Boolean(resp);
        } catch (err) {
            console.warn('API workout session sync failed (offline or network issue):', err);
        }

        const updatedSchedule = this.getWeeklySchedule(0);
        const dayEntry = updatedSchedule.find((d) => d.dayOfWeek === params.dayOfWeek);
        if (dayEntry) {
            dayEntry.completed = true;
            dayEntry.skipped = false;
            dayEntry.durationMinutes = durationMinutes;
            dayEntry.loggedAt = new Date().toISOString();
            if (logId !== null) {
                dayEntry.logId = logId;
            }
            this.saveWeeklySchedule(updatedSchedule, 0);
        }

        return { schedule: updatedSchedule, logId, synced };
    },

    /**
     * Cập nhật ngày tương ứng trong WorkoutPlan thành chính xác danh sách bài tập đã thực hiện ở buổi tập.
     */
    async applySessionExercisesToPlan(
        routineId: string,
        dayOfWeek: number,
        exercises: RoutineExercise[]
    ): Promise<WorkoutRoutine | null> {
        const routine = this.getAllRoutines().find((r) => r.id === routineId);
        if (!routine) return null;

        const catalog = getCachedExerciseCatalog();
        const basePayload = routineToUpsertPayload(routine, catalog);

        const nextDetails: WorkoutPlanDetailInput[] = basePayload.details.map((day, idx) => {
            if (idx !== dayOfWeek) {
                return day;
            }
            return {
                ...day,
                dayType: 'WORKOUT',
                exercises: exercises.map((ex, exIdx) => {
                    const matched = resolveCatalogExercise(
                        {
                            dbExerciseId: ex.dbExerciseId,
                            exerciseId: ex.exerciseId,
                            slug: ex.slug,
                            name: ex.name
                        },
                        catalog
                    );
                    const resolvedDbId = ex.dbExerciseId ?? matched?.dbId;
                    const resolvedSlug = ex.slug || matched?.slug || ex.exerciseId;
                    return {
                        ...(resolvedDbId !== undefined ? { exerciseId: resolvedDbId } : {}),
                        ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                        exerciseOrder: exIdx + 1,
                        sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                        reps: String(ex.reps || '10').trim() || '10',
                        weightKg: Math.max(0, Number(ex.weightKg) || 0),
                        restSeconds: normalizeRestSecondsValue(ex.restSeconds)
                    };
                })
            };
        });

        const updatedPayload = buildPlanUpsertPayload({
            name: basePayload.name,
            priority: basePayload.priority,
            details: nextDetails
        });

        return this.updatePlan(routine, updatedPayload);
    },

    duplicateRoutine(routineId: string, copySuffix: string = '(Copy)'): WorkoutRoutine | null {
        const routines = this.getAllRoutines();
        const source = routines.find((r) => r.id === routineId);
        if (!source) return null;

        const duplicated: WorkoutRoutine = {
            ...JSON.parse(JSON.stringify(source)),
            id: `routine-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: `${source.name} ${copySuffix}`.trim(),
            isDefault: false,
            createdAt: new Date().toISOString()
        };

        this.saveCustomRoutine(duplicated);
        return duplicated;
    },

    saveCurrentWeekAsRoutine(planName: string, weekOffset: number = 0): WorkoutRoutine {
        const days = this.getWeeklySchedule(weekOffset);
        const schedule: WorkoutRoutineDay[] = days.map((d, idx) => ({
            dayOfWeek: idx,
            dayName: `Day ${idx + 1}`,
            title: d.title,
            dayType: inferDayType(d.title, d.isRestDay, d.dayType),
            targetMuscleGroups: [...(d.targetMuscleGroups || [])],
            isRestDay: d.isRestDay,
            estimatedDuration: d.durationMinutes || 0,
            exercises: JSON.parse(JSON.stringify(d.exercises || []))
        }));

        const newRoutine: WorkoutRoutine = {
            id: `routine-custom-${Date.now()}`,
            name: planName.trim() || 'Weekly Plan',
            goal: 'hypertrophy',
            difficulty: 'intermediate',
            daysPerWeek: schedule.filter((d) => !d.isRestDay).length,
            schedule,
            isDefault: false,
            createdAt: new Date().toISOString()
        };

        this.saveCustomRoutine(newRoutine);
        this.activateRoutine(newRoutine.id, weekOffset);
        return newRoutine;
    },

    applyRoutineToWeek(routineId: string, weekOffset: number = 0): WeeklyScheduleDay[] {
        return this.activateRoutine(routineId, weekOffset).schedule;
    },

    // ----------------------------------------------------
    // 3. Phân Tích Nhóm Cơ & Nhận Diện Cơ Yếu (Weak Point Analysis)
    // ----------------------------------------------------

    /**
     * Tính toán tình trạng các nhóm cơ dựa trên dữ liệu đánh giá và lịch tập tuần này.
     * Tự động phát hiện các nhóm cơ yếu (Lagging muscles) và đề xuất bài tập khắc phục.
     */
    getMuscleAnalysis(weekSchedule?: WeeklyScheduleDay[]): MuscleStatusData[] {
        const schedule = weekSchedule || this.getWeeklySchedule(0);

        // Tính tổng số sets cho từng nhóm cơ trong tuần này
        const setsCounter: Record<string, number> = {};
        for (const day of schedule) {
            for (const ex of day.exercises) {
                const m = ex.targetMuscle;
                setsCounter[m] = (setsCounter[m] || 0) + (ex.sets || 3);
            }
        }

        // Lấy dữ liệu cơ bắp đã lưu hoặc mặc định từ MusclesData
        const baseData = safeParseJson<any[]>(
            localStorage.getItem(STORAGE_KEYS.MUSCLE_STATUS),
            MusclesData
        );

        // Phân tích từng nhóm cơ (bỏ qua 'head' vì không phải nhóm cơ tập luyện)
        const result: MuscleStatusData[] = baseData.map((item: any) => {
            const key = item.key as MuscleKey;
            const weeklySets = setsCounter[key] || 0;

            if (key === 'head') {
                return {
                    key,
                    name: item.name,
                    nameVi: item.name,
                    intensity: item.intensity || 2,
                    strength: item.strength || 2,
                    size: item.size || 2,
                    recoveryStatus: 'ready',
                    weeklySets: 0,
                    isWeakPoint: false,
                    weaknessScore: 0,
                    weaknessReasonVi: 'Bộ phận hiển thị trên mô hình giải phẫu.',
                    weaknessReasonEn: 'Anatomical display region.',
                    recommendationVi: 'Chọn các nhóm cơ bên dưới để xem phân tích chi tiết.',
                    recommendationEn: 'Select muscle groups below for detailed analysis.',
                    recommendedExerciseIds: []
                };
            }

            // Thuật toán chấm điểm yếu (Weakness Score 0-100)
            // Dựa trên:
            // 1. Điểm sức mạnh (strength: 1 = rất yếu (+40đ), 2 = khá (+15đ), 3 = tốt (0đ))
            // 2. Khối lượng tập tuần này (weeklySets: 0 set (+45đ), 1-3 sets (+25đ), 4-8 sets (+10đ), >=9 sets (0đ))
            // 3. Độ phát triển (size: 1 = nhỏ (+15đ), 2 = vừa (+5đ), 3 = to (0đ))
            let weaknessScore = 0;
            if (item.strength === 1) weaknessScore += 45;
            else if (item.strength === 2) weaknessScore += 15;

            if (weeklySets === 0) weaknessScore += 40;
            else if (weeklySets < 4) weaknessScore += 25;
            else if (weeklySets < 8) weaknessScore += 10;

            if (item.size === 1) weaknessScore += 15;

            // Nếu weaknessScore >= 50, coi là nhóm cơ yếu cần tăng cường!
            const isWeakPoint = weaknessScore >= 50;

            // Trạng thái phục hồi
            let recoveryStatus: 'ready' | 'recovering' | 'fatigued' = 'ready';
            if (weeklySets > 12) {
                recoveryStatus = 'fatigued';
            } else if (weeklySets > 0) {
                recoveryStatus = 'recovering';
            }

            // Tìm bài tập đề xuất từ thư viện
            const matchingExercises = EXERCISES_LIBRARY.filter(
                (ex) => ex.targetMuscle === key || (ex.secondaryMuscles && ex.secondaryMuscles.includes(key))
            );
            const recommendedExerciseIds = matchingExercises.slice(0, 3).map((e) => e.id);

            // Lý do và lời khuyên
            let weaknessReasonVi = 'Nhóm cơ đang phát triển cân bằng, duy trì lịch tập hiện tại.';
            let weaknessReasonEn = 'Balanced muscle development. Keep up current volume.';
            let recommendationVi = 'Tiếp tục duy trì mức tạ và số set hàng tuần.';
            let recommendationEn = 'Maintain weekly working sets and progressive load.';

            if (weeklySets === 0 && item.strength === 1) {
                weaknessReasonVi = 'Chưa được phân bổ bài tập nào trong tuần và chỉ số sức mạnh đang ở mức thấp!';
                weaknessReasonEn = 'Zero sets allocated this week and strength index is critical!';
                recommendationVi = `Khẩn cấp bổ sung ít nhất 4-6 sets bài tập chuyên biệt vào lịch tập tuần này.`;
                recommendationEn = `Urgent: Add at least 4-6 dedicated working sets to this week's routine.`;
            } else if (weeklySets === 0) {
                weaknessReasonVi = 'Tuần này bạn chưa có bài tập nào tác động trực tiếp lên nhóm cơ này.';
                weaknessReasonEn = 'No direct stimulus recorded for this muscle group this week.';
                recommendationVi = 'Hãy bổ sung 1 bài tập compound hoặc isolation vào buổi tập phù hợp.';
                recommendationEn = 'Add 1 compound or isolation exercise into your upcoming session.';
            } else if (item.strength === 1) {
                weaknessReasonVi = 'Sức mạnh và độ kích hoạt cơ bắp còn yếu so với tỷ lệ toàn thân.';
                weaknessReasonEn = 'Muscular strength and neural drive lag behind body balance.';
                recommendationVi = 'Tập trung vào dải rep 6-8 với mức tạ tăng dần (Progressive Overload).';
                recommendationEn = 'Focus on 6-8 rep range with progressive overload and strict form.';
            }

            return {
                key,
                name: item.name,
                nameVi: item.name,
                intensity: item.intensity || 2,
                strength: item.strength || 2,
                size: item.size || 2,
                recoveryStatus,
                weeklySets,
                isWeakPoint,
                weaknessScore,
                weaknessReasonVi,
                weaknessReasonEn,
                recommendationVi,
                recommendationEn,
                recommendedExerciseIds
            };
        });

        // Sắp xếp: Các nhóm cơ yếu (weaknessScore cao nhất) lên đầu để cảnh báo
        return result.sort((a, b) => b.weaknessScore - a.weaknessScore);
    },

    /**
     * Cập nhật thông số cơ bắp người dùng tự điều chỉnh
     */
    updateMuscleMetric(
        muscleKey: MuscleKey,
        metrics: { intensity?: number; strength?: number; size?: number }
    ): MuscleStatusData[] {
        const list = safeParseJson<any[]>(
            localStorage.getItem(STORAGE_KEYS.MUSCLE_STATUS),
            JSON.parse(JSON.stringify(MusclesData))
        );

        const index = list.findIndex((m) => m.key === muscleKey);
        if (index >= 0) {
            list[index] = { ...list[index], ...metrics };
        } else {
            list.push({ key: muscleKey, ...metrics });
        }

        localStorage.setItem(STORAGE_KEYS.MUSCLE_STATUS, JSON.stringify(list));
        return this.getMuscleAnalysis();
    },

    // ----------------------------------------------------
    // 4. Đồng Bộ API Backend Shwi
    // ----------------------------------------------------

    getCachedWorkoutLogs(): ApiWorkoutLog[] {
        return getCachedWorkoutLogsInternal();
    },

    async fetchWorkoutLogsFromApi(limit: number = 120): Promise<ApiWorkoutLog[]> {
        try {
            const resp = await fetchBackendJson<{ workoutLogs: ApiWorkoutLog[] }>(
                `/workout?limit=${limit}`
            );
            if (!resp || !Array.isArray(resp.workoutLogs)) {
                return getCachedWorkoutLogsInternal();
            }
            saveWorkoutLogsCache(resp.workoutLogs);
            return resp.workoutLogs;
        } catch (err) {
            console.warn('Failed to fetch workout logs from API, using cache:', err);
            return getCachedWorkoutLogsInternal();
        }
    },

    async logWorkoutToApi(payload: QuickWorkoutLogPayload): Promise<any> {
        const token = localStorage.getItem('shwi_auth_token');
        if (!token) return null;

        const res = await fetch(`${API_BASE}/workout`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
                workoutName: payload.workoutName,
                durationMinutes: payload.durationMinutes,
                ...(payload.planDetailId !== undefined ? { planDetailId: payload.planDetailId } : {}),
                ...(payload.workoutDate ? { workoutDate: payload.workoutDate } : {}),
                ...(payload.details ? { details: payload.details } : {}),
                note: payload.notes || 'Logged via Workouts page'
            })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Failed to log workout to server');
        }
        if (data?.log) {
            const existing = getCachedWorkoutLogsInternal().filter(
                (item) => item.id !== data.log.id
            );
            saveWorkoutLogsCache([data.log as ApiWorkoutLog, ...existing]);
        }
        return data;
    }
};

