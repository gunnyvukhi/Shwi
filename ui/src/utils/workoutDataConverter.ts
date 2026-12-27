/**
 * ============================================================================
 * Bộ chuyển đổi dữ liệu tập luyện (API <-> Giao diện) & phân tích nhóm cơ
 * ============================================================================
 *
 * File này làm gì:
 * - Chuyển đổi qua lại giữa dữ liệu tập luyện từ Backend API và dữ liệu hiển thị
 *   trên giao diện (bài tập, giáo án, buổi tập, lịch tập tuần).
 * - Dựng lịch tập tuần từ giáo án, chuẩn hóa danh sách ngày khi tạo/sửa giáo án,
 *   và tính toán độ mỏi/kích thích của từng nhóm cơ dựa trên lịch sử tập.
 *
 * Đầu vào (Input):
 * - Dữ liệu thô từ API (`ApiExercise`, `ApiWorkoutPlan`, `ApiWorkoutLog`, `ApiWorkoutLogDetail`).
 * - Dữ liệu form/giao diện (`WorkoutRoutine`, `WeeklyScheduleDay`, `PlanDetailDraft`).
 * - Tên nhóm cơ (`muscle`), danh sách lịch sử tập (`logs`), và thư viện bài tập (`catalog`).
 *
 * Đầu ra (Output):
 * - Dữ liệu đã chuẩn hóa cho UI (`ExerciseItem`, `WorkoutRoutine`, `WeeklyScheduleDay[]`, `MuscleStatusData`).
 * - Dữ liệu sẵn sàng gửi lên API (`WorkoutPlanUpsertPayload`, `WorkoutLogDetailPayload[]`, `PendingDaySavePayload`).
 * - Bản nháp ngày tập đã đồng bộ độ dài (`PlanDetailDraft[]`).
 *
 * Các hàm chính:
 * - `cloneDefaultMuscleMetrics`: Nhân bản chỉ số nhóm cơ mặc định ban đầu.
 * - `mapFreeExerciseMuscleToMuscleKey`: Chuyển tên nhóm cơ dạng chuỗi sang mã chuẩn `MuscleKey`.
 * - `mapApiExerciseToExerciseItem`: Chuyển đổi bài tập từ API sang `ExerciseItem` dùng cho UI.
 * - `mapApiPlanToRoutine`: Chuyển đổi giáo án từ API sang `WorkoutRoutine` hiển thị trên UI.
 * - `buildPlanUpsertPayload`: Tạo dữ liệu gửi lên để thêm mới hoặc cập nhật giáo án từ form người dùng nhập.
 * - `routineToUpsertPayload`: Chuyển đổi `WorkoutRoutine` hiện có thành dữ liệu gửi lên để cập nhật giáo án.
 * - `buildLogDetailPayloads`: Tạo danh sách dữ liệu chi tiết bài tập trong một ngày tập để gửi lên API.
 * - `mapApiLogDetailToRoutineExercise`: Chuyển đổi chi tiết nhật ký tập từ API sang `RoutineExercise`.
 * - `buildEmptyScheduleDay`: Tạo dữ liệu ngày tập trống mặc định theo ngày và vị trí trong tuần.
 * - `buildEmptyWeekSchedule`: Tạo khung lịch tập tuần 7 ngày trống bắt đầu từ thứ Hai.
 * - `mapApiLogToScheduleDay`: Chuyển đổi bản ghi `ApiWorkoutLog` sang ô ngày tập trên lịch tuần.
 * - `mapApiScheduleToWeekDays`: Ghép danh sách nhật ký tuần từ API vào mảng 7 ngày `WeeklyScheduleDay[]`.
 * - `buildPendingPayloadForDay`: Đóng gói dữ liệu gửi lên khi lưu thay đổi tạm cho một ngày trên lịch tập.
 * - `buildScheduleFromRoutine`: Sinh lịch tập tuần 7 ngày từ một giáo án mẫu (`WorkoutRoutine`).
 * - `computeMuscleAnalysis`: Phân tích mức độ kích thích/mỏi và chỉ số của các nhóm cơ từ lịch sử tập.
 * - `createDetailsWithLength`: Tạo mảng bản nháp ngày tập với số ngày chỉ định.
 * - `normalizeEditingDetails`: Đồng bộ lại độ dài mảng ngày tập khi người dùng đổi số ngày giáo án.
 * ============================================================================
 */

import MusclesData from '../components/ui/other/FullBodyMuscles/MusclesData';
import { EXERCISES_LIBRARY } from '../data/exercisesData';
import type {
    ApiExercise,
    ApiWorkoutLog,
    ApiWorkoutLogDetail,
    ApiWorkoutPlan,
    ExerciseItem,
    MuscleKey,
    MuscleMetricEntry,
    MuscleStatusData,
    PendingDaySavePayload,
    PlanDetailDraft,
    RoutineExercise,
    WeeklyScheduleDay,
    WorkoutDayType,
    WorkoutLogDetailPayload,
    WorkoutPlanDetailInput,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine,
    WorkoutRoutineDay
} from '../types/workout';
import { diffCalendarDays, formatDateIso, getMondayOfWeek, getTodayIso, shiftDateStr } from './dateUtils';
import {
    DAY_LABELS_VI,
    DEFAULT_PLAN_DAYS,
    DEFAULT_REST_SECONDS,
    hasCustomDayTitle,
    inferDayType,
    normalizeRestSeconds,
    resolveCatalogExercise
} from './workoutUtils';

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

/**
 * Tạo bản sao danh sách chỉ số mức độ sẵn sàng và kích thước mặc định của các nhóm cơ.
 * - Input: Không có.
 * - Output: Mảng `MuscleMetricEntry[]` mặc định ban đầu.
 */
export function cloneDefaultMuscleMetrics(): MuscleMetricEntry[] {
    return MusclesData.map((item) => ({
        key: item.key as MuscleKey,
        name: item.name,
        intensity: item.intensity,
        strength: item.strength,
        size: item.size
    }));
}

/**
 * Chuyển tên nhóm cơ dạng chuỗi từ API hoặc dữ liệu bài tập sang mã chuẩn `MuscleKey`.
 * - Input: `muscle` (tên nhóm cơ thô), `nameOrSlug` (tên hoặc slug bài tập để phân biệt vai trước/sau).
 * - Output: Mã nhóm cơ hợp lệ thuộc kiểu `MuscleKey` (mặc định `'chest'` nếu không nhận diện được).
 */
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

/**
 * Chuyển đổi bản ghi bài tập từ API sang `ExerciseItem` dùng cho giao diện, bổ sung thông tin tiếng Việt từ thư viện sẵn có.
 * - Input: `ex` (dữ liệu bài tập `ApiExercise` từ API).
 * - Output: Đối tượng `ExerciseItem` đã chuẩn hóa để hiển thị.
 */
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
        instructionsVi: curated?.instructionsVi,
        weakPointBenefitsEn: curated?.weakPointBenefitsEn,
        weakPointBenefitsVi: curated?.weakPointBenefitsVi
    };
}

/**
 * Chuyển đổi giáo án `ApiWorkoutPlan` từ API thành đối tượng `WorkoutRoutine` chuẩn hóa cho giao diện.
 * - Input: `plan` (dữ liệu giáo án từ API), `catalog` (danh sách bài tập tham chiếu, mặc định `EXERCISES_LIBRARY`).
 * - Output: Đối tượng `WorkoutRoutine` kèm lịch tập từng ngày đã sắp xếp.
 */
export function mapApiPlanToRoutine(
    plan: ApiWorkoutPlan,
    catalog: ExerciseItem[] = EXERCISES_LIBRARY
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
                                exerciseId:
                                    mappedItem?.id || apiEx?.slug || String(exEntry.exerciseId),
                                name:
                                    mappedItem?.name ||
                                    apiEx?.name ||
                                    `Exercise #${exEntry.exerciseId}`,
                                nameVi: mappedItem?.nameVi || apiEx?.name,
                                targetMuscle: mappedItem?.targetMuscle || 'chest',
                                sets: exEntry.sets,
                                reps: exEntry.reps,
                                weightKg: exEntry.weightKg ?? 0,
                                restSeconds: normalizeRestSeconds(exEntry.restSeconds)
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
        isActive: Boolean(plan.isActive),
        activatedAt: plan.activatedAt ?? null,
        isDefault: false,
        createdAt: plan.createdAt || new Date().toISOString()
    };
}

/**
 * Tạo dữ liệu gửi lên API để thêm mới hoặc cập nhật giáo án từ thông tin và danh sách ngày đã chuẩn hóa.
 * - Input: `input` (tên giáo án, độ ưu tiên, cờ kích hoạt, ngày hiện tại và mảng `details` các ngày tập).
 * - Output: Đối tượng `WorkoutPlanUpsertPayload` hợp lệ sẵn sàng gửi lên API.
 */
export function buildPlanUpsertPayload(input: {
    name: string;
    priority?: number;
    activate?: boolean;
    today?: string;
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
                      restSeconds: normalizeRestSeconds(ex.restSeconds)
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
        ...(input.activate !== undefined ? { activate: input.activate } : {}),
        ...(input.today ? { today: input.today } : {}),
        length: Math.max(1, normalizedDetails.length),
        details: normalizedDetails
    };
}

/**
 * Chuyển đổi `WorkoutRoutine` trên giao diện ngược lại thành dữ liệu gửi lên API để lưu giáo án.
 * - Input: `routine` (giáo án hiện tại trên giao diện), `catalog` (danh sách bài tập tham chiếu, mặc định `EXERCISES_LIBRARY`).
 * - Output: Đối tượng `WorkoutPlanUpsertPayload` dùng để thêm mới hoặc cập nhật giáo án.
 */
export function routineToUpsertPayload(
    routine: WorkoutRoutine,
    catalog: ExerciseItem[] = EXERCISES_LIBRARY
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
                          restSeconds: normalizeRestSeconds(ex.restSeconds)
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

/**
 * Chuyển danh sách bài tập `RoutineExercise[]` trên giao diện thành dữ liệu chi tiết buổi tập gửi lên API.
 * - Input: `exercises` (danh sách bài tập trong buổi), `catalog` (danh sách bài tập tham chiếu để tìm ID/slug).
 * - Output: Mảng `WorkoutLogDetailPayload[]` gồm các bài tập hợp lệ để lưu nhật ký.
 */
export function buildLogDetailPayloads(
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
            const resolvedSlug =
                ex.slug ||
                matched?.slug ||
                (typeof ex.exerciseId === 'string' && !/^\d+$/.test(ex.exerciseId)
                    ? ex.exerciseId
                    : undefined);
            if (resolvedExId === undefined && !resolvedSlug) return null;
            return {
                ...(ex.detailExId !== undefined ? { planDetailExId: ex.detailExId } : {}),
                ...(resolvedExId !== undefined ? { exerciseId: resolvedExId } : {}),
                ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                exerciseOrder: ex.exerciseOrder ?? idx + 1,
                sets: Math.max(1, Math.round(Number(ex.sets) || 4)),
                reps: String(ex.reps || '10').trim() || '10',
                weightKg: Math.max(0, Number(ex.weightKg) || 0),
                restSeconds: normalizeRestSeconds(ex.restSeconds)
            } as WorkoutLogDetailPayload;
        })
        .filter((item): item is WorkoutLogDetailPayload => item !== null);
}

/**
 * Chuyển một chi tiết bài tập trong nhật ký từ API sang `RoutineExercise` hiển thị trên giao diện.
 * - Input: `detail` (chi tiết bài tập `ApiWorkoutLogDetail`), `catalog` (danh sách bài tập tham chiếu), `fallbackIdx` (vị trí dự phòng khi thiếu thứ tự).
 * - Output: Đối tượng `RoutineExercise` dùng cho giao diện.
 */
export function mapApiLogDetailToRoutineExercise(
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
        restSeconds: normalizeRestSeconds(detail.restSeconds)
    };
}

/**
 * Tạo dữ liệu một ngày nghỉ (`REST`) trống mặc định theo ngày và thứ trong tuần.
 * - Input: `dateStr` (chuỗi ngày `YYYY-MM-DD`), `dayIndex` (vị trí thứ trong tuần `0..6`).
 * - Output: Đối tượng `WeeklyScheduleDay` ở trạng thái ngày nghỉ trống.
 */
export function buildEmptyScheduleDay(dateStr: string, dayIndex: number): WeeklyScheduleDay {
    return {
        date: dateStr,
        dayOfWeek: dayIndex,
        dayLabel: DAY_LABELS_VI[dayIndex] || `N${dayIndex + 1}`,
        title: '',
        dayType: 'REST',
        isRestDay: true,
        skipped: false,
        customized: false,
        completed: false,
        durationMinutes: 0,
        targetMuscleGroups: [],
        exercises: []
    };
}

/**
 * Tạo lịch tập tuần trống gồm các ngày nghỉ bắt đầu từ ngày thứ Hai.
 * - Input: `monday` (đối tượng `Date` của ngày thứ Hai đầu tuần), `numDays` (số ngày tạo, mặc định `7`).
 * - Output: Mảng `WeeklyScheduleDay[]` gồm `numDays` ngày trống liên tiếp.
 */
export function buildEmptyWeekSchedule(
    monday: Date,
    numDays: number = 7
): WeeklyScheduleDay[] {
    const days: WeeklyScheduleDay[] = [];
    for (let i = 0; i < numDays; i++) {
        const currentDay = new Date(monday);
        currentDay.setDate(monday.getDate() + i);
        days.push(buildEmptyScheduleDay(formatDateIso(currentDay), i));
    }
    return days;
}

/**
 * Chuyển bản ghi nhật ký buổi tập `ApiWorkoutLog` từ API thành một ô ngày trên lịch tập tuần.
 * - Input: `log` (bản ghi nhật ký từ API), `dateStr` (ngày `YYYY-MM-DD`), `dayIndex` (thứ trong tuần `0..6`), `catalog` (danh sách bài tập tham chiếu).
 * - Output: Đối tượng `WeeklyScheduleDay` tương ứng ngày tập hoặc ngày nghỉ.
 */
export function mapApiLogToScheduleDay(
    log: ApiWorkoutLog,
    dateStr: string,
    dayIndex: number,
    catalog: ExerciseItem[]
): WeeklyScheduleDay {
    const normalizedStatus = (log.status || 'COMPLETED').toUpperCase();
    if (normalizedStatus === 'REST') {
        return {
            ...buildEmptyScheduleDay(dateStr, dayIndex),
            logId: log.id,
            title: (log.workoutName || '').trim(),
            customized: Boolean(log.isCustomized),
            loggedAt: log.createdAt || log.workoutDate || undefined
        };
    }

    const sortedDetails = [...(log.details || [])].sort(
        (a, b) => a.exerciseOrder - b.exerciseOrder
    );
    const exercises = sortedDetails.map((d, exIdx) =>
        mapApiLogDetailToRoutineExercise(d, catalog, exIdx)
    );
    const isCompleted = normalizedStatus === 'COMPLETED';
    const dayOrder = log.dayOrder ?? undefined;

    return {
        planDetailId: log.planDetailId ?? undefined,
        dayOrder,
        planDayIndex: dayOrder !== undefined ? dayOrder - 1 : undefined,
        sourceRoutineId: log.planId ? String(log.planId) : undefined,
        date: dateStr,
        dayOfWeek: dayIndex,
        dayLabel: DAY_LABELS_VI[dayIndex] || `N${dayIndex + 1}`,
        title: (log.workoutName || '').trim(),
        dayType: 'WORKOUT',
        isRestDay: false,
        skipped: false,
        customized: Boolean(log.isCustomized),
        completed: isCompleted,
        logId: log.id,
        loggedAt: isCompleted ? log.createdAt || log.workoutDate || undefined : undefined,
        durationMinutes: log.durationMinutes || Math.max(45, exercises.length * 15),
        targetMuscleGroups: Array.from(new Set(exercises.map((e) => e.targetMuscle))),
        exercises
    };
}

/**
 * Ghép danh sách nhật ký tập từ API vào đủ 7 ngày trong tuần bắt đầu từ thứ Hai.
 * - Input: `monday` (ngày thứ Hai đầu tuần), `logs` (danh sách `ApiWorkoutLog[]`), `catalog` (danh sách bài tập tham chiếu).
 * - Output: Mảng 7 phần tử `WeeklyScheduleDay[]` từ thứ Hai đến Chủ nhật.
 */
export function mapApiScheduleToWeekDays(
    monday: Date,
    logs: ApiWorkoutLog[],
    catalog: ExerciseItem[]
): WeeklyScheduleDay[] {
    const logByDate = new Map<string, ApiWorkoutLog>();
    for (const log of logs) {
        const dStr = (log.workoutDate || log.createdAt?.slice(0, 10) || '').slice(0, 10);
        if (dStr && !logByDate.has(dStr)) {
            logByDate.set(dStr, log);
        }
    }

    return Array.from({ length: 7 }, (_, i) => {
        const slotDate = new Date(monday);
        slotDate.setDate(monday.getDate() + i);
        const dateStr = formatDateIso(slotDate);
        const matched = logByDate.get(dateStr);
        if (!matched) {
            return buildEmptyScheduleDay(dateStr, i);
        }
        return mapApiLogToScheduleDay(matched, dateStr, i, catalog);
    });
}

/**
 * Đóng gói dữ liệu gửi lên API để lưu thay đổi tạm cho một ngày trên lịch tập sau khi người dùng chỉnh sửa.
 * - Input: `day` (dữ liệu ngày `WeeklyScheduleDay` đã chỉnh sửa), `catalog` (danh sách bài tập tham chiếu).
 * - Output: Đối tượng `PendingDaySavePayload` ở trạng thái nghỉ hoặc buổi tập đã lên lịch.
 */
export function buildPendingPayloadForDay(
    day: WeeklyScheduleDay,
    catalog: ExerciseItem[]
): PendingDaySavePayload {
    if (day.isRestDay) {
        return {
            status: 'REST',
            isCustomized: true,
            planDetailId: null,
            workoutName: 'Rest Day',
            durationMinutes: 0,
            details: []
        };
    }

    const cleanName =
        (day.title || '').trim() ||
        `Day ${day.dayOrder ?? (day.planDayIndex !== undefined ? day.planDayIndex + 1 : day.dayOfWeek + 1)}`;
    const details = buildLogDetailPayloads(day.exercises, catalog);
    const durationMinutes =
        day.exercises.length > 0
            ? Math.max(30, day.durationMinutes || day.exercises.length * 15)
            : 0;

    return {
        status: 'PLANNED',
        isCustomized: true,
        planDetailId: day.planDetailId ?? null,
        workoutName: cleanName,
        durationMinutes,
        details
    };
}

/**
 * Tạo lịch tập xem trước 7 ngày từ giáo án mẫu theo độ lệch tuần `weekOffset`.
 * - Input: `routine` (giáo án mẫu `WorkoutRoutine`), `weekOffset` (số tuần lệch so với tuần hiện tại, mặc định `0`).
 * - Output: Mảng 7 ngày `WeeklyScheduleDay[]` được xoay vòng theo ngày kích hoạt giáo án.
 */
export function buildScheduleFromRoutine(
    routine: WorkoutRoutine,
    weekOffset: number = 0
): WeeklyScheduleDay[] {
    const monday = getMondayOfWeek(weekOffset);
    const routineDays = [...(routine?.schedule || [])].sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek
    );
    if (routineDays.length === 0) {
        return buildEmptyWeekSchedule(monday);
    }

    const totalDays = routineDays.length;
    const anchorIso = routine.activatedAt || formatDateIso(getMondayOfWeek(0));

    return Array.from({ length: 7 }, (_, slotIdx) => {
        const slotDate = new Date(monday);
        slotDate.setDate(monday.getDate() + slotIdx);
        const dateStr = formatDateIso(slotDate);

        const deltaDays = diffCalendarDays(anchorIso, dateStr);
        const planDayIndex = ((deltaDays % totalDays) + totalDays) % totalDays;
        const routineDay = routineDays[planDayIndex];
        const templateIsRest = Boolean(routineDay.isRestDay);
        const templateTitle = (routineDay.title || '').trim();

        return {
            planDetailId: routineDay.detailId,
            dayOrder: routineDay.dayOrder ?? planDayIndex + 1,
            planDayIndex,
            sourceRoutineId: routine.id,
            date: dateStr,
            dayOfWeek: slotIdx,
            dayLabel: DAY_LABELS_VI[slotIdx] || `N${slotIdx + 1}`,
            title: templateTitle,
            dayType: inferDayType(templateTitle, templateIsRest, routineDay.dayType),
            isRestDay: templateIsRest,
            skipped: false,
            customized: false,
            completed: false,
            durationMinutes: templateIsRest ? 0 : routineDay.estimatedDuration || 0,
            targetMuscleGroups: templateIsRest ? [] : [...(routineDay.targetMuscleGroups || [])],
            exercises: templateIsRest
                ? []
                : JSON.parse(JSON.stringify(routineDay.exercises || []))
        };
    });
}

/**
 * Phân tích khối lượng tập trong tuần, trạng thái phục hồi, chỉ số cường độ/sức mạnh/kích thước
 * và gợi ý bài tập theo từng nhóm cơ dựa trên cả lịch tuần hiện tại lẫn lịch sử buổi tập đã hoàn thành.
 * - Input: `schedule` (lịch tập tuần), `muscleMetrics` (danh mục nhóm cơ), `exercisesLibrary`, `completedWorkouts` (14 ngày gần nhất).
 * - Output: Mảng `MuscleStatusData[]` sắp xếp theo mức độ cần ưu tiên giảm dần.
 */
export function computeMuscleAnalysis(
    schedule: WeeklyScheduleDay[],
    muscleMetrics: MuscleMetricEntry[],
    exercisesLibrary: ExerciseItem[] = EXERCISES_LIBRARY,
    completedWorkouts: ApiWorkoutLog[] = []
): MuscleStatusData[] {
    const setsCounter: Record<string, number> = {};
    const completedWeeklySetsCounter: Record<string, number> = {};
    const weekLoadedSetsCounter: Record<string, number> = {};

    for (const day of schedule) {
        if (day.isRestDay || day.skipped) continue;
        for (const ex of day.exercises || []) {
            const m = ex.targetMuscle;
            const setsCount = Math.max(0, Number(ex.sets) || 3);
            setsCounter[m] = (setsCounter[m] || 0) + setsCount;
            if (day.completed) {
                completedWeeklySetsCounter[m] = (completedWeeklySetsCounter[m] || 0) + setsCount;
            }
            if ((ex.weightKg || 0) > 0) {
                weekLoadedSetsCounter[m] = (weekLoadedSetsCounter[m] || 0) + setsCount;
            }
        }
    }

    const recentSetsCounter: Record<string, number> = {};
    const recentLoadedSetsCounter: Record<string, number> = {};
    const cutoffIso = shiftDateStr(getTodayIso(), -14);

    for (const log of completedWorkouts) {
        const logDate = (log.workoutDate || log.createdAt || '').slice(0, 10);
        if (logDate && logDate < cutoffIso) continue;
        for (const d of log.details || []) {
            const rawPrimary = d.exercise?.primaryMuscles?.[0];
            const mapped = rawPrimary
                ? mapFreeExerciseMuscleToMuscleKey(rawPrimary)
                : resolveCatalogExercise(
                      { dbExerciseId: d.exerciseId, name: d.exercise?.name },
                      exercisesLibrary
                  )?.targetMuscle;
            if (!mapped || mapped === 'head') continue;
            const s = Math.max(0, Number(d.sets) || 3);
            recentSetsCounter[mapped] = (recentSetsCounter[mapped] || 0) + s;
            if ((d.weightKg || 0) > 0) {
                recentLoadedSetsCounter[mapped] = (recentLoadedSetsCounter[mapped] || 0) + s;
            }
        }
    }

    const result: MuscleStatusData[] = muscleMetrics.map((item) => {
        const key = item.key;
        const weeklySets = setsCounter[key] || 0;
        const completedSets = completedWeeklySetsCounter[key] || 0;
        const recentSets = recentSetsCounter[key] || 0;
        const loadedVolumeSets = (weekLoadedSetsCounter[key] || 0) + (recentLoadedSetsCounter[key] || 0);

        if (key === 'head') {
            return {
                key,
                name: item.name,
                nameVi: item.name,
                intensity: 2,
                strength: 2,
                size: 2,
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

        const intensity: 1 | 2 | 3 = weeklySets === 0 ? 1 : weeklySets >= 8 ? 3 : 2;
        const effectiveStrengthSets = completedSets + Math.round(recentSets * 0.5);
        const strength: 1 | 2 | 3 =
            weeklySets === 0 && recentSets === 0
                ? 1
                : effectiveStrengthSets >= 8 || loadedVolumeSets >= 10
                  ? 3
                  : 2;
        const combinedVolume = weeklySets + Math.round(recentSets * 0.5);
        const size: 1 | 2 | 3 = combinedVolume === 0 ? 1 : combinedVolume >= 12 ? 3 : 2;

        let weaknessScore = 0;
        if (strength === 1) weaknessScore += 45;
        else if (strength === 2) weaknessScore += 15;

        if (weeklySets === 0) weaknessScore += 40;
        else if (weeklySets < 4) weaknessScore += 25;
        else if (weeklySets < 8) weaknessScore += 10;

        if (size === 1) weaknessScore += 15;

        const isWeakPoint = weeklySets === 0 || (intensity === 1 && strength === 1) || weaknessScore >= 55;

        let recoveryStatus: 'ready' | 'recovering' | 'fatigued' = 'ready';
        if (weeklySets > 12) {
            recoveryStatus = 'fatigued';
        } else if (completedSets > 0 || weeklySets > 0) {
            recoveryStatus = 'recovering';
        }

        const matchingExercises = exercisesLibrary.filter(
            (ex) =>
                ex.targetMuscle === key ||
                (ex.secondaryMuscles && ex.secondaryMuscles.includes(key))
        );
        const recommendedExerciseIds = matchingExercises.slice(0, 3).map((e) => e.id);

        let weaknessReasonVi = 'Nhóm cơ đang phát triển cân bằng, duy trì lịch tập hiện tại.';
        let weaknessReasonEn = 'Balanced muscle development. Keep up current volume.';
        let recommendationVi = 'Tiếp tục duy trì mức tạ và số set hàng tuần.';
        let recommendationEn = 'Maintain weekly working sets and progressive load.';

        if (weeklySets === 0 && recentSets === 0) {
            weaknessReasonVi = 'Chưa có bài tập nào trong tuần và trong 14 ngày gần nhất.';
            weaknessReasonEn = 'Zero sets scheduled this week or logged in the past 14 days.';
            recommendationVi = 'Bổ sung ít nhất 4–8 hiệp chuyên biệt vào lịch tập tuần này.';
            recommendationEn = 'Add at least 4–8 dedicated working sets to this week\'s routine.';
        } else if (weeklySets === 0) {
            weaknessReasonVi = 'Tuần này bạn chưa có bài tập nào tác động trực tiếp lên nhóm cơ này.';
            weaknessReasonEn = 'No direct stimulus scheduled for this muscle group this week.';
            recommendationVi = 'Hãy bổ sung 1 bài tập compound hoặc isolation vào buổi tập phù hợp.';
            recommendationEn = 'Add 1 compound or isolation exercise into an upcoming session.';
        } else if (completedSets === 0 && weeklySets < 4) {
            weaknessReasonVi = `Mới lên lịch ${weeklySets} hiệp và chưa hoàn thành hiệp nào tuần này.`;
            weaknessReasonEn = `Only ${weeklySets} sets planned with no completed sessions yet this week.`;
            recommendationVi = 'Hoàn thành buổi tập mục tiêu hoặc tăng thêm khối lượng để kích thích tăng trưởng.';
            recommendationEn = 'Complete your scheduled workout or add volume to stimulate growth.';
        } else if (weeklySets >= 8 && completedSets > 0) {
            weaknessReasonVi = `Đạt ${weeklySets} hiệp/tuần (đã hoàn thành ${completedSets} hiệp) với kích thích ổn định.`;
            weaknessReasonEn = `${weeklySets} sets/week (${completedSets} completed) providing strong stimulus.`;
            recommendationVi = 'Tiếp tục tăng tạ tiến bộ (Progressive Overload) khi đạt đủ số rep.';
            recommendationEn = 'Keep progressing load when target reps feel smooth.';
        }

        return {
            key,
            name: item.name,
            nameVi: item.name,
            intensity,
            strength,
            size,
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

    return result.sort((a, b) => b.weaknessScore - a.weaknessScore);
}

/**
 * Tạo mảng bản nháp ngày tập mới với số ngày chỉ định (tự đặt ngày cuối là nghỉ nếu từ 4 ngày trở lên).
 * - Input: `numDays` (số ngày của giáo án).
 * - Output: Mảng `PlanDetailDraft[]` rỗng có độ dài `numDays`.
 */
export function createDetailsWithLength(numDays: number): PlanDetailDraft[] {
    return Array.from({ length: numDays }, (_, idx) => {
        const isRest = numDays >= 4 && idx === numDays - 1;
        return {
            dayOrder: idx + 1,
            title: '',
            dayType: isRest ? 'REST' : 'WORKOUT',
            exercises: []
        };
    });
}

/**
 * Chuẩn hóa giáo án `WorkoutRoutine` hiện có thành mảng bản nháp `PlanDetailDraft[]` để chỉnh sửa trên hộp thoại.
 * - Input: `routine` (giáo án cần sửa), `catalog` (danh sách bài tập tham chiếu).
 * - Output: Mảng `PlanDetailDraft[]` đã sắp xếp theo thứ tự ngày và làm sạch tiêu đề mặc định.
 */
export function normalizeEditingDetails(
    routine: WorkoutRoutine,
    catalog: ExerciseItem[]
): PlanDetailDraft[] {
    if (Array.isArray(routine.details) && routine.details.length > 0) {
        const sortedDetails = [...routine.details].sort((a, b) => a.dayOrder - b.dayOrder);
        return sortedDetails.map((detail, idx) => {
            const isRest = detail.dayType === 'REST';
            const trimmedTitle = (detail.title || '').trim();
            const normalizedTitle = hasCustomDayTitle({ title: trimmedTitle, isRestDay: isRest })
                ? trimmedTitle
                : '';
            const sortedExercises = [...(detail.exercises || [])].sort(
                (a, b) => a.exerciseOrder - b.exerciseOrder
            );

            return {
                id: detail.id,
                dayOrder: idx + 1,
                title: normalizedTitle,
                dayType: isRest ? 'REST' : 'WORKOUT',
                exercises: isRest
                    ? []
                    : sortedExercises.map((exEntry, exIdx) => {
                          const mapped = exEntry.exercise
                              ? mapApiExerciseToExerciseItem(exEntry.exercise)
                              : resolveCatalogExercise({ dbExerciseId: exEntry.exerciseId }, catalog);
                          return {
                              localKey: `plan-ex-${exEntry.id || `${idx}-${exIdx}`}`,
                              id: exEntry.id,
                              exerciseId: exEntry.exerciseId,
                              slug: mapped?.slug || exEntry.exercise?.slug,
                              fallbackExerciseId:
                                  mapped?.id || exEntry.exercise?.slug || String(exEntry.exerciseId),
                              exerciseOrder: exEntry.exerciseOrder || exIdx + 1,
                              sets: exEntry.sets || 4,
                              reps: exEntry.reps || '10',
                              weightKg: exEntry.weightKg ?? 0,
                              restSeconds: exEntry.restSeconds ?? DEFAULT_REST_SECONDS,
                              name:
                                  mapped?.name ||
                                  exEntry.exercise?.name ||
                                  `Exercise #${exEntry.exerciseId}`,
                              nameVi: mapped?.nameVi || exEntry.exercise?.name,
                              targetMuscle: mapped?.targetMuscle || 'chest'
                          };
                      })
            };
        });
    }

    const raw = [...(routine.schedule || [])].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    if (raw.length === 0) {
        return createDetailsWithLength(DEFAULT_PLAN_DAYS);
    }

    return raw.map((day, idx) => {
        const isRest = Boolean(day.isRestDay) || day.dayType === 'REST';
        const trimmedTitle = (day.title || '').trim();
        const normalizedTitle = hasCustomDayTitle({ title: trimmedTitle, isRestDay: isRest })
            ? trimmedTitle
            : '';
        const dayType = inferDayType(normalizedTitle, isRest, day.dayType);
        return {
            ...(day.detailId !== undefined ? { id: day.detailId } : {}),
            dayOrder: idx + 1,
            title: normalizedTitle,
            dayType,
            exercises:
                dayType === 'REST'
                    ? []
                    : (day.exercises || []).map((ex, exIdx) => {
                          const matched = resolveCatalogExercise(
                              {
                                  dbExerciseId: ex.dbExerciseId,
                                  slug: ex.slug,
                                  exerciseId: ex.exerciseId,
                                  name: ex.name
                              },
                              catalog
                          );
                          return {
                              localKey: ex.id || `plan-ex-${idx}-${exIdx}-${Date.now()}`,
                              ...(ex.detailExId !== undefined ? { id: ex.detailExId } : {}),
                              exerciseId: ex.dbExerciseId ?? matched?.dbId,
                              slug: ex.slug || matched?.slug,
                              fallbackExerciseId: ex.exerciseId || matched?.id || String(exIdx + 1),
                              exerciseOrder: ex.exerciseOrder || exIdx + 1,
                              sets: ex.sets || 4,
                              reps: ex.reps || '10',
                              weightKg: ex.weightKg ?? 0,
                              restSeconds: ex.restSeconds ?? DEFAULT_REST_SECONDS,
                              name: ex.name || matched?.name || `Exercise ${exIdx + 1}`,
                              nameVi: ex.nameVi || matched?.nameVi,
                              targetMuscle: ex.targetMuscle || matched?.targetMuscle || 'chest'
                          };
                      })
        };
    });
}
