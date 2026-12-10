import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './WorkoutPlanner.css';
import { PATHS } from '../../../../routes/paths';
import { useLanguage } from '../../../../context/LanguageContext';
import { useWorkoutSessionStore } from '../../../../store/useWorkoutSessionStore';
import {
    DEFAULT_REST_SECONDS,
    getDayDisplayLabel,
    getDayShortCode,
    getTodayIso,
    hasCustomDayTitle,
    inferDayType,
    stepRepsValue,
    workoutService
} from '../../../../services/workoutService';
import type {
    ExerciseItem,
    PlanCycleProgress,
    RoutineExercise,
    WeeklyScheduleDay,
    WorkoutDayType,
    WorkoutRoutine
} from '../../../../types/workout';
import {
    Plus,
    Minus,
    Play,
    Check,
    RotateCcw,
    Dumbbell,
    ChevronLeft,
    ChevronRight,
    Trash2,
    Pencil,
    BookmarkPlus,
    CheckCircle2,
    Search,
    Timer,
    X
} from 'lucide-react';

interface ModernWorkoutPlannerProps {
    routines: WorkoutRoutine[];
    activeRoutineId: string | null;
    schedule: WeeklyScheduleDay[];
    cycleProgressMap: Record<string, PlanCycleProgress>;
    exerciseCatalog?: ExerciseItem[];
    weekOffset: number;
    onChangeWeekOffset: (offset: number) => void;
    onOpenNewPlan: () => void;
    onEditPlan: (routine: WorkoutRoutine) => void;
    onUpdateSchedule: (schedule: WeeklyScheduleDay[]) => void;
    onRefreshAnalysis: () => void;
}

type DayBadgeType = 'workout' | 'rest';

const DAY_TYPE_META_MAP: Record<
    WorkoutDayType,
    { badgeKey: string; badgeType: DayBadgeType }
> = {
    WORKOUT: { badgeKey: 'workout.dayTypeWorkoutLabel', badgeType: 'workout' },
    REST: { badgeKey: 'workout.dayTypeRestLabel', badgeType: 'rest' }
};

function getDayMeta(title: string, isRestDay: boolean, explicitType?: WorkoutDayType) {
    const resolvedType = inferDayType(title, isRestDay, explicitType);
    return DAY_TYPE_META_MAP[resolvedType] || DAY_TYPE_META_MAP.WORKOUT;
}

function formatShortDayMonth(isoDate?: string): string {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
}

export const ModernWorkoutPlanner: React.FC<ModernWorkoutPlannerProps> = ({
    routines,
    activeRoutineId,
    schedule,
    cycleProgressMap,
    exerciseCatalog,
    weekOffset,
    onChangeWeekOffset,
    onOpenNewPlan,
    onEditPlan,
    onUpdateSchedule,
    onRefreshAnalysis
}) => {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const activeSession = useWorkoutSessionStore((s) => s.session);
    const startPreviewFromDay = useWorkoutSessionStore((s) => s.startPreviewFromDay);
    const hasInProgressSession = Boolean(
        activeSession && (activeSession.phase === 'active' || activeSession.phase === 'preview')
    );

    const [previewRoutineId, setPreviewRoutineId] = useState<string | null>(null);
    const [selectedDayIndex, setSelectedDayIndex] = useState<number>(() =>
        activeRoutineId ? (cycleProgressMap[activeRoutineId]?.currentDayIndex ?? 0) : 0
    );
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [showAddModal, setShowAddModal] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoggingIdeal, setIsLoggingIdeal] = useState(false);
    const [pendingActivateRoutine, setPendingActivateRoutine] = useState<WorkoutRoutine | null>(null);

    const toastTimerRef = useRef<number | null>(null);

    const showToast = (msg: string) => {
        setToastMessage(msg);
        if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
            setToastMessage(null);
            toastTimerRef.current = null;
        }, 3000);
    };

    useEffect(() => {
        return () => {
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!pendingActivateRoutine) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setPendingActivateRoutine(null);
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [pendingActivateRoutine]);

    const activeRoutine = routines.find((r) => r.id === activeRoutineId) || null;
    const resolvedViewingId =
        previewRoutineId && routines.some((r) => r.id === previewRoutineId)
            ? previewRoutineId
            : activeRoutineId;
    const isViewingActivePlan = !resolvedViewingId || resolvedViewingId === activeRoutineId;
    const displayedRoutine = routines.find((r) => r.id === resolvedViewingId) || null;
    const isReadOnlyPreview = Boolean(!isViewingActivePlan && displayedRoutine);
    const isReadOnlyDay = isReadOnlyPreview || weekOffset !== 0;
    const displayedCycleProgress = resolvedViewingId
        ? cycleProgressMap[resolvedViewingId] || null
        : null;

    const displayedSchedule = useMemo(() => {
        if (isViewingActivePlan || !displayedRoutine) {
            return schedule;
        }
        return workoutService.getScheduleFromRoutine(
            displayedRoutine,
            displayedCycleProgress,
            weekOffset
        );
    }, [isViewingActivePlan, displayedRoutine, displayedCycleProgress, schedule, weekOffset]);

    const safeSelectedDayIndex = displayedSchedule.some((d) => d.dayOfWeek === selectedDayIndex)
        ? selectedDayIndex
        : (displayedSchedule[0]?.dayOfWeek ?? 0);
    const selectedDayPosition = displayedSchedule.findIndex((d) => d.dayOfWeek === safeSelectedDayIndex);
    const selectedDayFallback = t('workout.sessionLabel', {
        val: (selectedDayPosition >= 0 ? selectedDayPosition : safeSelectedDayIndex) + 1
    });
    const currentDay = displayedSchedule.find((d) => d.dayOfWeek === safeSelectedDayIndex) || displayedSchedule[0] || {
        date: '',
        dayOfWeek: safeSelectedDayIndex,
        dayLabel: selectedDayFallback,
        title: '',
        dayType: 'REST' as WorkoutDayType,
        isRestDay: true,
        completed: false,
        durationMinutes: 0,
        targetMuscleGroups: [],
        exercises: []
    };
    const selectedDayLabel = getDayDisplayLabel(currentDay, selectedDayFallback);

    const weekRangeDisplay = useMemo(() => {
        const firstDate = formatShortDayMonth(displayedSchedule[0]?.date);
        const lastDate = formatShortDayMonth(displayedSchedule[displayedSchedule.length - 1]?.date);
        const rangeSpan =
            firstDate && lastDate
                ? firstDate === lastDate
                    ? firstDate
                    : `${firstDate} – ${lastDate}`
                : '';
        const weekPrefix =
            weekOffset === 0
                ? t('workout.thisWeekLabel')
                : weekOffset === -1
                  ? t('workout.prevWeekLabel')
                  : weekOffset === 1
                    ? t('workout.nextWeekLabel')
                    : '';
        if (weekPrefix && rangeSpan) {
            return `${weekPrefix} (${rangeSpan})`;
        }
        return rangeSpan || weekPrefix;
    }, [displayedSchedule, weekOffset, t]);

    const trainingDaysCount = displayedSchedule.filter((d) => !d.isRestDay).length;

    const activeCatalog = useMemo(
        () =>
            exerciseCatalog && exerciseCatalog.length > 0
                ? exerciseCatalog
                : workoutService.getExerciseLibrary(),
        [exerciseCatalog]
    );

    const filteredLibrary = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const matches = !q
            ? activeCatalog
            : activeCatalog.filter((ex) => {
                const muscleLabel = (t(`muscles.${ex.targetMuscle}`) || '').toLowerCase();
                return (
                    ex.name.toLowerCase().includes(q) ||
                    ex.nameVi.toLowerCase().includes(q) ||
                    (ex.slug || '').toLowerCase().includes(q) ||
                    String(ex.equipment || '').toLowerCase().includes(q) ||
                    ex.targetMuscle.toLowerCase().includes(q) ||
                    muscleLabel.includes(q) ||
                    String(ex.category || '').toLowerCase().includes(q)
                );
            });
        return matches.slice(0, 80);
    }, [activeCatalog, searchQuery, t]);

    const handleOpenNewPlanClick = () => {
        setPreviewRoutineId(null);
        onOpenNewPlan();
    };

    const handlePreviewPlan = (routine: WorkoutRoutine) => {
        if (routine.id === activeRoutineId) {
            setPreviewRoutineId(null);
        } else {
            setPreviewRoutineId(routine.id);
        }
        const savedProgress = cycleProgressMap[routine.id];
        setSelectedDayIndex(savedProgress?.currentDayIndex ?? 0);
        setShowAddModal(false);
    };

    const handleActivatePlan = (routine: WorkoutRoutine) => {
        const { schedule: updated, progress } = workoutService.activateRoutine(routine.id, 0);
        setPreviewRoutineId(null);
        setSelectedDayIndex(progress?.currentDayIndex ?? 0);
        if (weekOffset !== 0) {
            onChangeWeekOffset(0);
        } else {
            onUpdateSchedule(updated);
        }
        showToast(
            t('workout.toastPlanActivated', {
                name: routine.name,
                day: (progress?.currentDayIndex ?? 0) + 1,
                total: routine.schedule?.length || updated.length
            })
        );
    };

    const handleRequestActivatePlan = (routine: WorkoutRoutine) => {
        if (routine.id === activeRoutineId) return;
        setPendingActivateRoutine(routine);
    };

    const handleConfirmActivatePlan = () => {
        if (!pendingActivateRoutine) return;
        handleActivatePlan(pendingActivateRoutine);
        setPendingActivateRoutine(null);
    };

    const handleMarkCompletedIdeal = async () => {
        if (isReadOnlyDay || currentDay.isRestDay || currentDay.completed || isLoggingIdeal) return;
        setIsLoggingIdeal(true);
        try {
            const result = await workoutService.markDayCompleteIdeal(
                safeSelectedDayIndex,
                0,
                resolvedViewingId || undefined
            );
            if (isViewingActivePlan) {
                onUpdateSchedule(result.schedule);
            } else {
                onRefreshAnalysis();
            }
            showToast(
                t('workout.toastIdealWorkoutLogged', {
                    title: selectedDayLabel,
                    mins: result.durationMinutes,
                    count: result.exerciseCount
                })
            );
        } finally {
            setIsLoggingIdeal(false);
        }
    };

    const handleResetDayToBlueprint = () => {
        if (isReadOnlyDay) return;
        const updated = workoutService.resetDayToBlueprint(
            safeSelectedDayIndex,
            0,
            resolvedViewingId || undefined
        );
        onUpdateSchedule(updated);
        showToast(t('workout.toastDayResetToPlan', { title: selectedDayLabel }));
    };

    const handleSaveWeekAsPlan = async () => {
        const planName = `${t('workout.customPlanFromWeekName')} ${routines.length + 1}`;
        try {
            const created = await workoutService.saveCurrentWeekAsPlan(planName, 0);
            setPreviewRoutineId(null);
            setSelectedDayIndex(0);
            onRefreshAnalysis();
            showToast(t('workout.toastWeekSavedAsPlan', { name: created.name }));
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to save plan');
        }
    };

    const handleStartTodayWorkout = () => {
        if (hasInProgressSession) {
            navigate(PATHS.WORKOUT_SESSION);
            return;
        }
        if (!activeRoutine) {
            showToast(t('workout.toastNoActivePlan'));
            return;
        }
        const todayWeek = workoutService.getWeeklySchedule(0);
        const activeProgress = cycleProgressMap[activeRoutine.id];
        const todayIso = getTodayIso();
        const todayDay =
            (activeProgress
                ? todayWeek.find((d) => d.dayOfWeek === activeProgress.currentDayIndex)
                : undefined) ||
            todayWeek.find((d) => d.date === todayIso) ||
            todayWeek[0];

        if (!todayDay || todayDay.isRestDay) {
            showToast(t('workout.toastRestDayAlert'));
            return;
        }

        const fallbackLabel = t('workout.sessionLabel', {
            val: todayDay.dayOrder ?? todayDay.dayOfWeek + 1
        });
        startPreviewFromDay({
            routineId: activeRoutine.id,
            routineName: activeRoutine.name,
            day: todayDay,
            dayTitle: getDayDisplayLabel(todayDay, fallbackLabel)
        });
        navigate(PATHS.WORKOUT_SESSION);
    };

    const handleAddExerciseToCurrentDay = (exTemplate: ExerciseItem) => {
        const newEx: RoutineExercise = {
            id: `ex-added-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            dbExerciseId: exTemplate.dbId,
            slug: exTemplate.slug || exTemplate.id,
            exerciseOrder: currentDay.exercises.length + 1,
            exerciseId: exTemplate.id,
            name: exTemplate.name,
            nameVi: exTemplate.nameVi,
            targetMuscle: exTemplate.targetMuscle,
            sets: exTemplate.defaultSets || 4,
            reps: exTemplate.defaultReps || '10',
            weightKg: 0,
            restSeconds: DEFAULT_REST_SECONDS
        };

        const updated = workoutService.addExerciseToDay(
            safeSelectedDayIndex,
            newEx,
            0,
            resolvedViewingId || undefined
        );
        if (isViewingActivePlan) {
            onUpdateSchedule(updated);
        } else {
            onRefreshAnalysis();
        }
        setShowAddModal(false);
        setSearchQuery('');
    };

    const handleUpdateExerciseField = (
        exId: string,
        patch: Partial<Pick<RoutineExercise, 'sets' | 'reps' | 'weightKg' | 'restSeconds'>>
    ) => {
        const updated = workoutService.updateExerciseInDay(
            safeSelectedDayIndex,
            exId,
            patch,
            0,
            resolvedViewingId || undefined
        );
        if (isViewingActivePlan) {
            onUpdateSchedule(updated);
        } else {
            onRefreshAnalysis();
        }
    };

    const handleRemoveExercise = (exId: string) => {
        const updated = workoutService.removeExerciseFromDay(
            safeSelectedDayIndex,
            exId,
            0,
            resolvedViewingId || undefined
        );
        if (isViewingActivePlan) {
            onUpdateSchedule(updated);
        } else {
            onRefreshAnalysis();
        }
    };

    return (
        <div className="modern-workout-planner-wrapper">
            {toastMessage && (
                <div className="planner-toast" role="status" aria-live="polite">
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* Top Header */}
            <div className="planner-top-header">
                <div className="planner-header-left">
                    <h1 className="planner-main-title">
                        <span className="title-white">{t('workout.plannerTitle')}</span>{' '}
                        <span className="title-cyan">{t('workout.plannerHighlight')}</span>
                    </h1>
                </div>
            </div>

            {/* Main Grid */}
            <div className="planner-main-grid">
                {/* Left Sidebar */}
                <aside className="planner-left-sidebar">
                    <div className="sidebar-section-heading">
                        <span className="sidebar-title">{t('workout.myPlans')}</span>
                    </div>

                    <div className="plans-stack">
                        {routines.length === 0 ? (
                            <div className="empty-plans-card" onClick={handleOpenNewPlanClick}>
                                <div className="empty-plans-icon">
                                    <Dumbbell size={22} aria-hidden="true" />
                                </div>
                                <h3 className="empty-plans-title">
                                    {t('workout.noPlansTitle')}
                                </h3>
                                <p className="empty-plans-subtitle">
                                    {t('workout.noPlansSubtitle')}
                                </p>
                                <span className="empty-plans-cta">
                                    <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                                    <span>{t('workout.createFirstPlan')}</span>
                                </span>
                            </div>
                        ) : (
                            routines.map((routine) => {
                                const isActive = routine.id === activeRoutineId;
                                const isViewing = routine.id === resolvedViewingId;
                                const routineSchedule = routine.schedule || [];
                                const routineTotalDays = routineSchedule.length || routine.daysPerWeek || 7;
                                const routineProgress = cycleProgressMap[routine.id] || null;
                                const currentCycleIdx = routineProgress?.currentDayIndex ?? 0;
                                const completedSet = new Set(routineProgress?.completedDaysInCycle || []);

                                return (
                                    <div
                                        key={routine.id}
                                        className={`plan-card ${isActive ? 'active-plan' : ''} ${!isActive && isViewing ? 'viewing-plan' : ''}`}
                                        onClick={() => handlePreviewPlan(routine)}
                                    >
                                        <div className="plan-card-top">
                                            <div className="plan-card-info">
                                                <h3 className="plan-name" title={routine.name}>
                                                    {routine.name}
                                                </h3>
                                                <div className="plan-meta-inline">
                                                    <span>
                                                        {t('workout.daysPerWeek', { val: routineTotalDays })}
                                                    </span>
                                                </div>
                                            </div>

                                            <div
                                                className="plan-card-actions"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <button
                                                    type="button"
                                                    className="btn-plan-action"
                                                    onClick={() => onEditPlan(routine)}
                                                    title={t('workout.editPlanTitle')}
                                                    aria-label={`${t('workout.editPlanTitle')}: ${routine.name}`}
                                                >
                                                    <Pencil size={13} aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="mini-day-pills-row">
                                            {routineSchedule.map((rDay, idx) => {
                                                const dayIndex = idx;
                                                const meta = getDayMeta(
                                                    rDay.title || '',
                                                    rDay.isRestDay,
                                                    rDay.dayType
                                                );
                                                const dayCode = getDayShortCode(rDay);
                                                const isPillSelected =
                                                    isViewing && dayIndex === safeSelectedDayIndex;
                                                const isCurrentCyclePill = Boolean(
                                                    isActive &&
                                                    routineProgress &&
                                                    dayIndex === currentCycleIdx
                                                );
                                                const isDoneInCycle = Boolean(
                                                    !rDay.isRestDay && completedSet.has(dayIndex)
                                                );
                                                const dayLabel = getDayDisplayLabel(
                                                    rDay,
                                                    t('workout.sessionLabel', { val: idx + 1 })
                                                );
                                                const dayTitle = `${hasCustomDayTitle(rDay)
                                                        ? `${dayLabel}${rDay.isRestDay ? ` · ${t(meta.badgeKey)}` : ` (${dayCode})`}`
                                                        : `${dayLabel}: ${t(meta.badgeKey)}${rDay.isRestDay ? '' : ` (${dayCode})`}`
                                                    }${isCurrentCyclePill ? ` · ${t('workout.todayTag')}` : ''}`;

                                                return (
                                                    <span
                                                        key={rDay.dayName || `pill-${routine.id}-${dayIndex}-${idx}`}
                                                        className={`mini-pill pill-${meta.badgeType} clickable ${isPillSelected ? 'pill-selected' : ''} ${isCurrentCyclePill ? 'pill-current-day' : ''} ${isDoneInCycle ? 'pill-done' : ''}`}
                                                        title={dayTitle}
                                                        aria-label={dayTitle}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (routine.id === activeRoutineId) {
                                                                setPreviewRoutineId(null);
                                                            } else {
                                                                setPreviewRoutineId(routine.id);
                                                            }
                                                            setSelectedDayIndex(dayIndex);
                                                            setShowAddModal(false);
                                                        }}
                                                    >
                                                        <span className="pill-symbol" aria-hidden="true">
                                                            {dayCode}
                                                        </span>
                                                    </span>
                                                );
                                            })}
                                        </div>

                                        <div
                                            className="plan-card-footer"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <button
                                                type="button"
                                                className={`btn-plan-activate ${isActive ? 'is-active' : ''}`}
                                                onClick={() => handleRequestActivatePlan(routine)}
                                                disabled={isActive}
                                                title={
                                                    isActive
                                                        ? t('workout.activePlanTooltip')
                                                        : t('workout.activatePlanTitle')
                                                }
                                                aria-label={`${isActive
                                                    ? t('workout.activePlanTooltip')
                                                    : t('workout.activatePlanTitle')
                                                    }: ${routine.name}`}
                                                aria-pressed={isActive}
                                            >
                                                <span>
                                                    {isActive
                                                        ? t('workout.activePlanTooltip')
                                                        : t('workout.activatePlanTitle')}
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}

                        {activeRoutine === null && trainingDaysCount > 0 && (
                            <button
                                type="button"
                                className="save-week-plan-btn"
                                onClick={handleSaveWeekAsPlan}
                            >
                                <BookmarkPlus size={15} aria-hidden="true" />
                                <span>{t('workout.saveWeekAsPlanBtn')}</span>
                            </button>
                        )}

                        {routines.length > 0 && (
                            <button
                                type="button"
                                className="add-plan-dashed-card"
                                onClick={handleOpenNewPlanClick}
                            >
                                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                                <span>{t('workout.newPlanBtn')}</span>
                            </button>
                        )}
                    </div>
                </aside>

                {/* Right Content Area */}
                <div className="planner-right-content">
                    {/* Top Summary Card */}
                    <div className="planner-card top-summary-card">
                        <div className="summary-left">
                            <h2 className="summary-plan-title">
                                {displayedRoutine
                                    ? displayedRoutine.name.toUpperCase()
                                    : t('workout.noPlanSelected')}
                            </h2>
                        </div>

                        <div className="summary-right">
                            {!isViewingActivePlan && displayedRoutine ? (
                                <button
                                    type="button"
                                    className="btn-activate-plan-primary"
                                    onClick={() => handleRequestActivatePlan(displayedRoutine)}
                                >
                                    <span>{t('workout.activatePlanBtn')}</span>
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="btn-start-workout"
                                    onClick={handleStartTodayWorkout}
                                    disabled={!activeRoutine && !hasInProgressSession}
                                >
                                    <Play
                                        size={14}
                                        strokeWidth={2.4}
                                        className="play-icon-cyan"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {hasInProgressSession
                                            ? t('workout.resumeTodayWorkout')
                                            : t('workout.startTodayWorkout')}
                                    </span>
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Weekly Schedule Row + Week Navigation */}
                    <div className="weekly-schedule-section">
                        <div className="week-range-bar">
                            <span className="week-range-label">{weekRangeDisplay}</span>
                            {weekOffset !== 0 && (
                                <button
                                    type="button"
                                    className="btn-back-current-week"
                                    onClick={() => onChangeWeekOffset(0)}
                                >
                                    {t('workout.currentWeekBtn')}
                                </button>
                            )}
                        </div>

                        <div className="weekly-schedule-nav-row">
                            <button
                                type="button"
                                className="btn-week-nav"
                                onClick={() => onChangeWeekOffset(weekOffset - 1)}
                                title={t('workout.prevWeekLabel')}
                                aria-label={t('workout.prevWeekLabel')}
                            >
                                <ChevronLeft size={16} aria-hidden="true" />
                            </button>

                            <div className="weekly-schedule-grid-7">
                                {displayedSchedule.map((day, idx) => {
                                    const dayIndex = day.dayOfWeek ?? idx;
                                    const isRest = day.isRestDay;
                                    const exCount = day.exercises?.length || 0;
                                    const meta = getDayMeta(day.title || '', isRest, day.dayType);
                                    const isDayActive = dayIndex === safeSelectedDayIndex;
                                    const isDayDone = Boolean(day.completed && !day.isRestDay);
                                    const isCurrentCycleDay = Boolean(
                                        weekOffset === 0 &&
                                        isViewingActivePlan &&
                                        displayedCycleProgress &&
                                        dayIndex === displayedCycleProgress.currentDayIndex
                                    );

                                    const dayDisplayLabel = getDayDisplayLabel(
                                        day,
                                        t('workout.sessionLabel', { val: idx + 1 })
                                    );

                                    return (
                                        <div
                                            key={day.date || `day-${dayIndex}-${idx}`}
                                            className={`day-column-card ${isDayActive ? 'active-day-glow' : ''} ${isDayDone ? 'day-done' : ''} ${isCurrentCycleDay ? 'is-cycle-current' : ''}`}
                                            onClick={() => setSelectedDayIndex(dayIndex)}
                                        >
                                            {isCurrentCycleDay && (
                                                <span className="col-current-tag">
                                                    {t('workout.todayTag')}
                                                </span>
                                            )}
                                            <div className="col-day-header">
                                                <span className="col-day-name" title={dayDisplayLabel}>
                                                    {dayDisplayLabel}
                                                </span>
                                                {isDayDone && (
                                                    <Check
                                                        size={12}
                                                        strokeWidth={3}
                                                        className="col-done-icon"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>
                                            {day.date && (
                                                <span className="col-day-date">
                                                    {formatShortDayMonth(day.date)}
                                                </span>
                                            )}
                                            <span className={`col-badge badge-${meta.badgeType}`}>
                                                {t(meta.badgeKey)}
                                            </span>
                                            <span className="col-ex-count">
                                                {isRest ? '-' : t('workout.exShort', { val: exCount })}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>

                            <button
                                type="button"
                                className="btn-week-nav"
                                onClick={() => onChangeWeekOffset(weekOffset + 1)}
                                title={t('workout.nextWeekLabel')}
                                aria-label={t('workout.nextWeekLabel')}
                            >
                                <ChevronRight size={16} aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    {/* Day Detail Container */}
                    <div className="planner-card day-detail-card">
                        <div className="day-detail-header-bar">
                            <div className="detail-header-left">
                                <span className="detail-day-title">{selectedDayLabel}</span>
                                <span className="detail-ex-count">
                                    {t('workout.exercisesCount', { val: currentDay.exercises.length })}
                                </span>
                                {!isReadOnlyDay && currentDay.customized && (
                                    <span className="day-customized-badge">
                                        {t('workout.dayCustomizedBadge')}
                                    </span>
                                )}
                            </div>

                            <div className="detail-header-right">
                                {!isReadOnlyDay && currentDay.customized && (
                                    <button
                                        type="button"
                                        className="btn-reset-day"
                                        onClick={handleResetDayToBlueprint}
                                        title={t('workout.resetDayToPlanBtn')}
                                    >
                                        <RotateCcw size={12} aria-hidden="true" />
                                        <span>{t('workout.resetDayToPlanBtn')}</span>
                                    </button>
                                )}
                                {!isReadOnlyDay && displayedRoutine && displayedSchedule.length > 0 && (
                                    <button
                                        type="button"
                                        className={`btn-mark-complete ${currentDay.completed && !currentDay.isRestDay ? 'is-completed' : ''}`}
                                        onClick={handleMarkCompletedIdeal}
                                        disabled={currentDay.isRestDay || currentDay.completed || isLoggingIdeal}
                                        aria-busy={isLoggingIdeal}
                                        title={t('workout.markCompletedBtn')}
                                    >
                                        <CheckCircle2 size={14} aria-hidden="true" />
                                        <span>{t('workout.markCompletedBtn')}</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="day-detail-body">
                            {currentDay.isRestDay ? (
                                <div className="rest-empty-state">
                                    <div className="rest-icon-box">
                                        <svg
                                            width="28"
                                            height="28"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            className="crossed-dumbbell-svg"
                                        >
                                            <line x1="2" y1="2" x2="22" y2="22" stroke="#f43f5e" strokeWidth="2.5" />
                                            <path d="M6.5 6.5h11" opacity="0.4" />
                                            <rect x="3" y="8" width="4" height="8" rx="1" opacity="0.4" />
                                            <rect x="17" y="8" width="4" height="8" rx="1" opacity="0.4" />
                                        </svg>
                                    </div>
                                    <h4 className="rest-title">{t('workout.restEmptyTitle')}</h4>
                                    <p className="rest-subtitle">{t('workout.restEmptySubtitle')}</p>
                                </div>
                            ) : (
                                <div className="workout-day-content">
                                    <div className="workout-exercises-list">
                                        {currentDay.exercises.map((ex, exIdx) => (
                                            <div key={ex.id || exIdx} className="modern-ex-row">
                                                <div className="ex-left-col">
                                                    <span className="ex-index-num">{exIdx + 1}</span>
                                                    <div className="ex-text-wrap">
                                                        <span className="ex-primary-name">
                                                            {language === 'vi' ? (ex.nameVi || ex.name) : ex.name}
                                                        </span>
                                                        <span className="ex-target-muscle">
                                                            {t(`muscles.${ex.targetMuscle}`) || ex.targetMuscle}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="ex-right-actions">
                                                    <div className="ex-inline-metrics">
                                                        <div className="ex-metric-field">
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        sets: Math.max(1, (ex.sets || 1) - 1)
                                                                    })
                                                                }
                                                                disabled={isReadOnlyDay || (ex.sets || 1) <= 1}
                                                                aria-label="Decrease sets"
                                                            >
                                                                <Minus size={12} aria-hidden="true" />
                                                            </button>
                                                            <input
                                                                id={`planner-sets-${ex.id}`}
                                                                type="number"
                                                                min={1}
                                                                max={20}
                                                                value={ex.sets}
                                                                disabled={isReadOnlyDay}
                                                                onChange={(e) => {
                                                                    const val = Math.min(
                                                                        20,
                                                                        Math.max(1, Number(e.target.value) || 1)
                                                                    );
                                                                    handleUpdateExerciseField(ex.id, { sets: val });
                                                                }}
                                                                aria-label={t('workout.setsUnit')}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        sets: Math.min(20, (ex.sets || 1) + 1)
                                                                    })
                                                                }
                                                                disabled={isReadOnlyDay || (ex.sets || 1) >= 20}
                                                                aria-label="Increase sets"
                                                            >
                                                                <Plus size={12} aria-hidden="true" />
                                                            </button>
                                                            <label htmlFor={`planner-sets-${ex.id}`}>
                                                                {t('workout.setsUnit')}
                                                            </label>
                                                        </div>
                                                        <div className="ex-metric-field ex-metric-reps">
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        reps: stepRepsValue(ex.reps, -1)
                                                                    })
                                                                }
                                                                disabled={isReadOnlyDay}
                                                                aria-label="Decrease reps"
                                                            >
                                                                <Minus size={12} aria-hidden="true" />
                                                            </button>
                                                            <input
                                                                id={`planner-reps-${ex.id}`}
                                                                type="text"
                                                                inputMode="numeric"
                                                                value={ex.reps}
                                                                disabled={isReadOnlyDay}
                                                                onChange={(e) =>
                                                                    handleUpdateExerciseField(ex.id, { reps: e.target.value })
                                                                }
                                                                aria-label={t('workout.repsUnit')}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        reps: stepRepsValue(ex.reps, 1)
                                                                    })
                                                                }
                                                                disabled={isReadOnlyDay}
                                                                aria-label="Increase reps"
                                                            >
                                                                <Plus size={12} aria-hidden="true" />
                                                            </button>
                                                            <label htmlFor={`planner-reps-${ex.id}`}>
                                                                {t('workout.repsUnit')}
                                                            </label>
                                                        </div>
                                                        <label className="ex-metric-field">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={500}
                                                                value={ex.weightKg ?? 0}
                                                                disabled={isReadOnlyDay}
                                                                onChange={(e) => {
                                                                    const val = Math.max(0, Number(e.target.value) || 0);
                                                                    handleUpdateExerciseField(ex.id, { weightKg: val });
                                                                }}
                                                                aria-label={t('workout.kgUnit')}
                                                            />
                                                            <span>{t('workout.kgUnit')}</span>
                                                        </label>
                                                        <div className="ex-metric-field ex-metric-rest">
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        restSeconds: Math.max(
                                                                            0,
                                                                            (ex.restSeconds ?? DEFAULT_REST_SECONDS) - 15
                                                                        )
                                                                    })
                                                                }
                                                                disabled={
                                                                    isReadOnlyDay ||
                                                                    (ex.restSeconds ?? DEFAULT_REST_SECONDS) <= 0
                                                                }
                                                                aria-label="Decrease rest time"
                                                            >
                                                                <Minus size={12} aria-hidden="true" />
                                                            </button>
                                                            <input
                                                                id={`planner-rest-${ex.id}`}
                                                                type="number"
                                                                min={0}
                                                                max={600}
                                                                step={15}
                                                                value={ex.restSeconds ?? DEFAULT_REST_SECONDS}
                                                                disabled={isReadOnlyDay}
                                                                onChange={(e) => {
                                                                    const raw = Number(e.target.value);
                                                                    const val = Number.isNaN(raw)
                                                                        ? DEFAULT_REST_SECONDS
                                                                        : Math.min(600, Math.max(0, Math.round(raw)));
                                                                    handleUpdateExerciseField(ex.id, { restSeconds: val });
                                                                }}
                                                                aria-label={t('workout.restTimeLabel')}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="btn-metric-step"
                                                                onClick={() =>
                                                                    handleUpdateExerciseField(ex.id, {
                                                                        restSeconds: Math.min(
                                                                            600,
                                                                            (ex.restSeconds ?? DEFAULT_REST_SECONDS) + 15
                                                                        )
                                                                    })
                                                                }
                                                                disabled={
                                                                    isReadOnlyDay ||
                                                                    (ex.restSeconds ?? DEFAULT_REST_SECONDS) >= 600
                                                                }
                                                                aria-label="Increase rest time"
                                                            >
                                                                <Plus size={12} aria-hidden="true" />
                                                            </button>
                                                            <label
                                                                htmlFor={`planner-rest-${ex.id}`}
                                                                className="ex-rest-label"
                                                                title={t('workout.restTimeLabel')}
                                                            >
                                                                <Timer size={11} aria-hidden="true" />
                                                                <span>{t('workout.restUnit')}</span>
                                                            </label>
                                                        </div>
                                                    </div>

                                                    {!isReadOnlyDay && (
                                                        <button
                                                            type="button"
                                                            className="btn-action-del"
                                                            onClick={() => handleRemoveExercise(ex.id)}
                                                            title={t('workout.removeExercise')}
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="day-detail-bottom-actions">
                                        {isReadOnlyDay ? (
                                            <span className="preview-readonly-hint">
                                                {isReadOnlyPreview
                                                    ? t('workout.previewReadOnlyHint')
                                                    : weekOffset < 0
                                                      ? t('workout.pastWeekHint')
                                                      : t('workout.futureWeekHint')}
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                className="btn-add-ex-pill"
                                                onClick={() => {
                                                    setSearchQuery('');
                                                    setShowAddModal(true);
                                                }}
                                            >
                                                <Plus size={16} />
                                                <span>{t('workout.addExercise')}</span>
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Quick Add Exercise Modal */}
            {showAddModal && (
                <div className="quick-ex-modal-backdrop" onClick={() => setShowAddModal(false)}>
                    <div className="quick-ex-modal-dialog" onClick={(e) => e.stopPropagation()}>
                        <div className="quick-modal-header">
                            <h4>{t('workout.addExerciseToDayTitle', { day: selectedDayLabel })}</h4>
                            <button
                                type="button"
                                className="btn-modal-close"
                                onClick={() => setShowAddModal(false)}
                            >
                                ✕
                            </button>
                        </div>

                        <div className="quick-search-box">
                            <Search size={15} className="search-icon-muted" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t('workout.searchExercisePlaceholder')}
                                autoFocus
                            />
                        </div>

                        <div className="quick-modal-list">
                            {filteredLibrary.length === 0 ? (
                                <div className="quick-empty-search">
                                    {t('workout.noMatchingExercises')}
                                </div>
                            ) : (
                                filteredLibrary.map((libEx) => (
                                    <div
                                        key={libEx.dbId ?? libEx.id}
                                        className="quick-lib-item"
                                        onClick={() => handleAddExerciseToCurrentDay(libEx)}
                                    >
                                        <div>
                                            <div className="lib-name">
                                                {language === 'vi' ? libEx.nameVi : libEx.name}
                                            </div>
                                            <div className="lib-sub">
                                                {t(`muscles.${libEx.targetMuscle}`) || libEx.targetMuscle} • {libEx.category}
                                            </div>
                                        </div>
                                        <Plus size={16} className="text-primary" />
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Switch Plan Confirmation Modal */}
            {pendingActivateRoutine && (
                <div
                    className="switch-plan-modal-backdrop"
                    onClick={() => setPendingActivateRoutine(null)}
                >
                    <div
                        className="switch-plan-modal-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="switch-plan-modal-title"
                        aria-describedby="switch-plan-modal-desc"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="switch-plan-modal-header">
                            <h4 id="switch-plan-modal-title">
                                {t('workout.activatePlanModalTitle')}
                            </h4>
                            <button
                                type="button"
                                className="btn-switch-modal-close"
                                onClick={() => setPendingActivateRoutine(null)}
                                aria-label={t('common.cancel')}
                            >
                                <X size={16} aria-hidden="true" />
                            </button>
                        </div>

                        <p id="switch-plan-modal-desc" className="switch-plan-modal-desc">
                            {t('workout.activatePlanModalDesc', {
                                target: pendingActivateRoutine.name
                            })}
                        </p>

                        <div className="switch-plan-modal-footer">
                            <button
                                type="button"
                                className="btn-switch-cancel"
                                onClick={() => setPendingActivateRoutine(null)}
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                className="btn-switch-confirm"
                                onClick={handleConfirmActivatePlan}
                                autoFocus
                            >
                                <span>{t('workout.confirmActivatePlanBtn')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
