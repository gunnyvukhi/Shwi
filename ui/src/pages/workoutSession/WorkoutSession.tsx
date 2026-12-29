import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './WorkoutSession.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import { getThemeStyles } from '../../config/theme';
import { useThemeStore } from '../../store/useThemeStore';
import { useLanguage } from '../../context/LanguageContext';
import { PATHS } from '../../routes/paths';
import { workoutService } from '../../services/workoutService';
import {
    addExerciseToDraft,
    createPreviewDraftFromDay,
    removeExerciseFromDraft,
    updateDraftExercise,
    useWorkoutSessionStore,
    type WorkoutEditDayTarget,
    type WorkoutPreviewDraft
} from '../../store/useWorkoutSessionStore';
import { useWorkoutStore } from '../../store/useWorkoutStore';
import {
    ExercisePickerSkeleton,
    WorkoutSessionPreviewSkeleton
} from '../../components/ui/skeleton/PageSkeletons';
import { playRestChime } from '../../utils/restTimerSound';
import { getTodayIso } from '../../utils/dateUtils';
import { formatDurationClock } from '../../utils/timeUtils';
import {
    DEFAULT_REST_SECONDS,
    filterExerciseCatalog,
    getDayDisplayLabel,
    stepRepsValue,
    summarizeSessionExercises
} from '../../utils/workoutUtils';
import type { RoutineExercise } from '../../types/workout';
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    Dumbbell,
    Minus,
    Play,
    Plus,
    Search,
    Timer,
    Trash2,
    X
} from 'lucide-react';

/**
 * Trang quản lý buổi tập luyện gồm các bước: màn hình chờ, xem trước bài tập, đang tập và tổng kết sau buổi tập.
 * - Input: Không có (đọc dữ liệu từ Zustand, router state và context ngôn ngữ).
 * - Output: Giao diện React cho trang buổi tập luyện kèm bộ đếm thời gian nghỉ và hộp thoại thêm bài tập.
 */
export default function WorkoutSession() {
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const { t, language } = useLanguage();
    const navigate = useNavigate();

    const {
        session,
        startActiveSession,
        updateExerciseRestSeconds,
        updateSetField,
        toggleSetComplete,
        addSetToExercise,
        removeSetFromExercise,
        addExerciseToSession,
        removeExerciseFromSession,
        startRestTimer,
        adjustRestTimer,
        clearRestTimer,
        markSessionCompleted,
        markPlanSynced,
        clearSession
    } = useWorkoutSessionStore();

    const location = useLocation();
    const routeState = location.state as {
        previewDraft?: WorkoutPreviewDraft;
        editDayTarget?: WorkoutEditDayTarget;
    } | null;
    const routePreviewDraft = routeState?.previewDraft ?? null;
    const routeEditDayTarget = routeState?.editDayTarget ?? null;
    const [editDayTarget, setEditDayTarget] = useState<WorkoutEditDayTarget | null>(
        () => routeEditDayTarget
    );
    const [previewDraft, setPreviewDraft] = useState<WorkoutPreviewDraft | null>(() =>
        routeEditDayTarget || !session ? routePreviewDraft : null
    );

    // Xóa dữ liệu bản nháp khỏi router state sau khi đã đọc để tránh khởi tạo lại khi tải lại trang
    useEffect(() => {
        if (!routePreviewDraft && !routeEditDayTarget) return;
        navigate(location.pathname, { replace: true, state: null });
    }, [routePreviewDraft, routeEditDayTarget, navigate, location.pathname]);

    const isEditDayMode = Boolean(editDayTarget && previewDraft);
    const activeDraft = isEditDayMode || !session ? previewDraft : null;

    const [nowMs, setNowMs] = useState<number>(() => Date.now());
    const exerciseCatalog = useWorkoutStore((s) => s.exerciseCatalog);
    const hasLoadedExerciseCatalog = useWorkoutStore((s) => s.hasLoadedExerciseCatalog);
    const [showPickerModal, setShowPickerModal] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [isStartingToday, setIsStartingToday] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [restFinishedLabel, setRestFinishedLabel] = useState<string | null>(null);
    const lastChimedEndAtRef = useRef<number | null>(null);

    // Tải thư viện bài tập từ API nếu bộ nhớ tạm hoặc localStorage chưa có dữ liệu
    useEffect(() => {
        void useWorkoutStore.getState().ensureExerciseCatalog();
    }, []);

    const activeSessionKey = !isEditDayMode && session?.phase === 'active' ? session.sessionId : null;

    // Cập nhật mốc thời gian hiện tại mỗi giây khi đang tập để đồng hồ đếm chính xác
    useEffect(() => {
        if (!activeSessionKey) return;
        const initTimerId = window.setTimeout(() => {
            setNowMs(Date.now());
        }, 0);
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 1000);
        return () => {
            window.clearTimeout(initTimerId);
            window.clearInterval(intervalId);
        };
    }, [activeSessionKey]);

    // Theo dõi đồng hồ nghỉ: phát âm thanh báo hết giờ và hiển thị nhãn thông báo khi đếm về 0
    useEffect(() => {
        if (isEditDayMode || !session?.restTimer.isRunning || !session.restTimer.endAt) return;
        if (nowMs >= session.restTimer.endAt) {
            if (lastChimedEndAtRef.current !== session.restTimer.endAt) {
                lastChimedEndAtRef.current = session.restTimer.endAt;
                playRestChime();
                const label =
                    language === 'vi'
                        ? session.restTimer.exerciseNameVi || session.restTimer.exerciseName || ''
                        : session.restTimer.exerciseName || '';
                setRestFinishedLabel(label || t('workout.sessionRestFinishedTitle'));
            }
            clearRestTimer();
        }
    }, [
        isEditDayMode,
        nowMs,
        session?.restTimer.isRunning,
        session?.restTimer.endAt,
        session?.restTimer.exerciseName,
        session?.restTimer.exerciseNameVi,
        language,
        clearRestTimer,
        t
    ]);

    // Tự động ẩn thông báo hết giờ nghỉ sau 5 giây
    useEffect(() => {
        if (!restFinishedLabel) return;
        const timeoutId = window.setTimeout(() => {
            setRestFinishedLabel(null);
        }, 5000);
        return () => window.clearTimeout(timeoutId);
    }, [restFinishedLabel]);

    // Đóng hộp thoại chọn bài tập khi người dùng nhấn phím Escape
    useEffect(() => {
        if (!showPickerModal) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setShowPickerModal(false);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [showPickerModal]);

    // Lọc danh sách bài tập theo từ khóa tìm kiếm và tên nhóm cơ đã dịch
    const filteredExercises = useMemo(
        () =>
            filterExerciseCatalog(
                exerciseCatalog,
                searchQuery,
                (muscle) => t(`muscles.${muscle}`)
            ),
        [exerciseCatalog, searchQuery, t]
    );

    /**
     * Tải lịch tập hôm nay từ API và tạo bản xem trước để bắt đầu tập ngay; nếu là ngày nghỉ hoặc chưa có lịch thì chuyển về trang kế hoạch tập.
     * - Input: Không có.
     * - Output: Promise<void> (cập nhật state `previewDraft` hoặc điều hướng sang `PATHS.WORKOUTS`).
     */
    const handleStartTodayDirectly = async () => {
        if (isStartingToday) return;
        setIsStartingToday(true);
        try {
            const [{ routines }, todayDay] = await Promise.all([
                workoutService.fetchPlansFromApi(),
                workoutService.fetchTodayScheduleDay()
            ]);

            if (!todayDay || todayDay.isRestDay) {
                navigate(PATHS.WORKOUTS);
                return;
            }

            const matchedRoutine =
                routines.find((r) => r.id === todayDay.sourceRoutineId) ||
                routines.find((r) => r.id === workoutService.getActiveRoutineId()) ||
                routines[0];
            const fallbackLabel = t('workout.sessionLabel', {
                val: todayDay.dayOrder ?? todayDay.dayOfWeek + 1
            });
            setPreviewDraft(
                createPreviewDraftFromDay({
                    routineId: matchedRoutine?.id || '',
                    routineName: matchedRoutine?.name || '',
                    day: todayDay,
                    dayTitle: getDayDisplayLabel(todayDay, fallbackLabel)
                })
            );
        } finally {
            setIsStartingToday(false);
        }
    };

    /**
     * Chuyển bản xem trước hiện tại thành buổi tập đang diễn ra và đặt lại các trạng thái thông báo tạm thời.
     * - Input: Không có (đọc dữ liệu từ state `previewDraft`).
     * - Output: Không trả về.
     */
    const handleBeginWorkout = () => {
        if (!previewDraft || previewDraft.exercises.length === 0) return;
        startActiveSession(previewDraft);
        setPreviewDraft(null);
        setConfirmDiscard(false);
        setActionError(null);
    };

    /**
     * Hủy bản xem trước hoặc hủy chỉnh sửa ngày tập, đóng hộp thoại chọn bài tập và quay lại trang kế hoạch tập.
     * - Input: Không có (đọc `editDayTarget` để giữ lại tuần và ngày đang xem nếu có).
     * - Output: Không trả về; đặt lại state nháp và điều hướng về `PATHS.WORKOUTS`.
     */
    const handleDiscardDraft = () => {
        const returnTarget = editDayTarget;
        setPreviewDraft(null);
        setEditDayTarget(null);
        setShowPickerModal(false);
        setSearchQuery('');
        setActionError(null);
        if (returnTarget) {
            navigate(PATHS.WORKOUTS, {
                state: {
                    returnWeekOffset: returnTarget.weekOffset,
                    returnDayIndex: returnTarget.dayOfWeek
                }
            });
            return;
        }
        navigate(PATHS.WORKOUTS);
    };

    /**
     * Lưu danh sách bài tập vừa chỉnh sửa của một ngày trên lịch tuần theo chế độ lạc quan và quay lại trang kế hoạch ngay.
     */
    const handleSaveEditedDay = () => {
        if (!previewDraft || !editDayTarget) return;
        const summarized = summarizeSessionExercises(previewDraft.exercises);
        useWorkoutStore.getState().saveDayExercisesOptimistic(
            {
                date: editDayTarget.date,
                dayOfWeek: editDayTarget.dayOfWeek,
                weekOffset: editDayTarget.weekOffset,
                exercises: summarized,
                title: previewDraft.dayTitle,
                planDetailId: previewDraft.planDetailId,
                dayOrder: previewDraft.dayOrder,
                planDayIndex: previewDraft.planDayIndex,
                routineId: editDayTarget.routineId
            },
            { error: t('workout.toastActionError') }
        );
        const savedTitle = previewDraft.dayTitle;
        const target = editDayTarget;
        setPreviewDraft(null);
        setEditDayTarget(null);
        setShowPickerModal(false);
        setSearchQuery('');
        navigate(PATHS.WORKOUTS, {
            state: {
                sessionToast: t('workout.toastDayUpdated', { title: savedTitle }),
                returnWeekOffset: target.weekOffset,
                returnDayIndex: target.dayOfWeek
            }
        });
    };

    /**
     * Cập nhật thông số (số set, số reps, mức tạ kg hoặc thời gian nghỉ) cho một bài tập trong bản xem trước.
     * - Input: `exId` (ID bài tập cần sửa) và `patch` (các trường thông số muốn cập nhật).
     * - Output: Không trả về (cập nhật state `previewDraft`).
     */
    const handleUpdatePreviewExercise = (
        exId: string,
        patch: {
            setsCount?: number;
            reps?: string;
            weightKg?: number;
            restSeconds?: number;
        }
    ) => {
        setPreviewDraft((prev) => (prev ? updateDraftExercise(prev, exId, patch) : prev));
    };

    /**
     * Xóa một bài tập khỏi bản xem trước buổi tập.
     * - Input: `exId` (ID bài tập cần xóa).
     * - Output: Không trả về (cập nhật state `previewDraft`).
     */
    const handleRemovePreviewExercise = (exId: string) => {
        setPreviewDraft((prev) => (prev ? removeExerciseFromDraft(prev, exId) : prev));
    };

    /**
     * Tổng hợp thời lượng tập và danh sách bài tập đã thực hiện, cập nhật lạc quan ngay vào lịch/PR/thống kê và đồng bộ ngầm.
     */
    const handleFinishWorkout = () => {
        if (!session) return;
        const elapsedMs = session.startedAt ? Math.max(60_000, Date.now() - session.startedAt) : 60_000;
        const durationMinutes = Math.max(1, Math.round(elapsedMs / 60_000));
        const summarized: RoutineExercise[] = summarizeSessionExercises(session.exercises);

        useWorkoutStore.getState().completeSessionOptimistic(
            {
                routineId: session.routineId,
                dayOfWeek: session.dayOfWeek,
                planDayIndex: session.planDayIndex,
                planDetailId: session.planDetailId,
                workoutName: session.dayTitle,
                workoutDate: session.date || getTodayIso(),
                durationMinutes,
                exercises: summarized
            },
            { error: t('workout.toastActionError') }
        );
        markSessionCompleted(null);
    };

    /**
     * Đồng bộ danh sách bài tập vừa tập vào kế hoạch gốc theo chế độ lạc quan rồi quay về trang kế hoạch ngay.
     */
    const handleUpdatePlanToSession = () => {
        if (!session) return;
        const summarized = summarizeSessionExercises(session.exercises);
        useWorkoutStore.getState().applySessionExercisesToPlanOptimistic(
            session.routineId,
            session.planDayIndex ?? session.dayOfWeek,
            summarized,
            session.planDetailId,
            { error: t('workout.toastActionError') }
        );
        markPlanSynced();
        const planName = session.routineName;
        clearSession();
        navigate(PATHS.WORKOUTS, {
            state: {
                sessionToast: t('workout.toastPlanUpdatedFromSession', { name: planName })
            }
        });
    };

    /**
     * Đóng phiên tập đã hoàn thành mà giữ nguyên kế hoạch tập gốc, sau đó quay về trang tập luyện.
     * - Input: Không có.
     * - Output: Không trả về.
     */
    const handleKeepOriginalPlan = () => {
        clearSession();
        navigate(PATHS.WORKOUTS);
    };

    // Tính các chỉ số tiến độ buổi tập và thời gian còn lại của bộ đếm nghỉ
    const displayedExercises = activeDraft ? activeDraft.exercises : (session?.exercises ?? []);
    const totalSets = displayedExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
    const completedSets = session
        ? session.exercises.reduce(
              (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
              0
          )
        : 0;
    const progressPct = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

    const restRemainingSec =
        session?.restTimer.isRunning && session.restTimer.endAt
            ? Math.max(0, Math.ceil((session.restTimer.endAt - nowMs) / 1000))
            : 0;
    const restProgressPct =
        session?.restTimer.isRunning && session.restTimer.totalSeconds > 0
            ? Math.max(0, Math.min(100, (restRemainingSec / session.restTimer.totalSeconds) * 100))
            : 0;

    return (
        <div
            className={`app-wrapper workout-session-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
        >
            <Header activeNav="exercise" />

            <main className="workout-session-main">
                {/* Khung xương khi đang tải buổi tập hôm nay trực tiếp */}
                {!activeDraft && !session && isStartingToday && (
                    <WorkoutSessionPreviewSkeleton />
                )}

                {/* Trạng thái trống khi chưa có buổi tập đang diễn ra hoặc bản xem trước */}
                {!activeDraft && !session && !isStartingToday && (
                    <section className="session-empty-card">
                        <div className="session-empty-icon">
                            <Dumbbell size={26} aria-hidden="true" />
                        </div>
                        <h2>{t('workout.sessionNoActiveTitle')}</h2>
                        <p>{t('workout.sessionNoActiveDesc')}</p>
                        <div className="session-empty-actions">
                            <button
                                type="button"
                                className="btn-session-secondary"
                                onClick={() => navigate(PATHS.WORKOUTS)}
                            >
                                <ArrowLeft size={16} aria-hidden="true" />
                                <span>{t('workout.sessionBackToPlanner')}</span>
                            </button>
                            <button
                                type="button"
                                className="btn-session-primary"
                                onClick={() => {
                                    void handleStartTodayDirectly();
                                }}
                                disabled={isStartingToday}
                                aria-busy={isStartingToday}
                            >
                                <Play size={15} aria-hidden="true" />
                                <span>{t('workout.sessionStartNowBtn')}</span>
                            </button>
                        </div>
                    </section>
                )}

                {/* Chế độ xem trước hoặc chỉnh sửa ngày tập: sửa số set, reps, mức tạ, thời gian nghỉ và lưu hoặc bắt đầu */}
                {activeDraft && (
                    <>
                        <div className="session-header-card">
                            <div className="session-header-top">
                                <div className="session-header-left">
                                    <button
                                        type="button"
                                        className="btn-session-back"
                                        onClick={handleDiscardDraft}
                                        title={t('workout.sessionBackToPlanner')}
                                        aria-label={t('workout.sessionBackToPlanner')}
                                    >
                                        <ArrowLeft size={18} aria-hidden="true" />
                                    </button>
                                    <div className="session-title-meta">
                                        <h1 className="session-main-title">{activeDraft.dayTitle}</h1>
                                        <span className="session-plan-sub">
                                            {activeDraft.routineName ? `${activeDraft.routineName} · ` : ''}
                                            {t('workout.setsCount', {
                                                val: totalSets
                                            })}
                                        </span>
                                    </div>
                                </div>

                                <div className="session-header-right">
                                    {isEditDayMode ? (
                                        <button
                                            type="button"
                                            className="btn-session-primary"
                                            onClick={handleSaveEditedDay}
                                        >
                                            <Check size={16} aria-hidden="true" />
                                            <span>{t('workout.editDayDoneBtn')}</span>
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn-session-primary"
                                            onClick={handleBeginWorkout}
                                            disabled={activeDraft.exercises.length === 0}
                                        >
                                            <Play size={15} aria-hidden="true" />
                                            <span>{t('workout.sessionBeginWorkoutBtn')}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {actionError && (
                            <div className="session-error-msg" role="alert">
                                {actionError}
                            </div>
                        )}

                        <div className="session-exercises-stack">
                            {activeDraft.exercises.length === 0 ? (
                                <div className="session-draft-empty">
                                    {t('workout.noExercisesYet')}
                                </div>
                            ) : (
                                activeDraft.exercises.map((ex, idx) => {
                                const firstSet = ex.sets[0] || { reps: '10', weightKg: 0 };
                                return (
                                    <div key={ex.id} className="session-preview-row">
                                        <div className="session-ex-identity">
                                            <span className="session-ex-num">{idx + 1}</span>
                                            <div>
                                                <div className="session-ex-name">
                                                    {language === 'vi'
                                                        ? ex.nameVi || ex.name
                                                        : ex.name}
                                                </div>
                                                <div className="session-ex-muscle">
                                                    {t(`muscles.${ex.targetMuscle}`) ||
                                                        ex.targetMuscle}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="session-preview-controls">
                                            <div className="session-stepper">
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            setsCount: Math.max(
                                                                1,
                                                                ex.sets.length - 1
                                                            )
                                                        })
                                                    }
                                                    disabled={ex.sets.length <= 1}
                                                    aria-label="Decrease sets"
                                                >
                                                    <Minus size={12} aria-hidden="true" />
                                                </button>
                                                <input
                                                    id={`preview-sets-${ex.id}`}
                                                    type="number"
                                                    min={1}
                                                    max={20}
                                                    value={ex.sets.length}
                                                    onChange={(e) =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            setsCount: Math.min(
                                                                20,
                                                                Math.max(
                                                                    1,
                                                                    Number(e.target.value) || 1
                                                                )
                                                            )
                                                        })
                                                    }
                                                    aria-label={t('workout.setsUnit')}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            setsCount: Math.min(
                                                                20,
                                                                ex.sets.length + 1
                                                            )
                                                        })
                                                    }
                                                    disabled={ex.sets.length >= 20}
                                                    aria-label="Increase sets"
                                                >
                                                    <Plus size={12} aria-hidden="true" />
                                                </button>
                                                <label htmlFor={`preview-sets-${ex.id}`}>
                                                    {t('workout.setsUnit')}
                                                </label>
                                            </div>

                                            <div className="session-stepper is-reps">
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            reps: stepRepsValue(firstSet.reps, -1)
                                                        })
                                                    }
                                                    aria-label="Decrease reps"
                                                >
                                                    <Minus size={12} aria-hidden="true" />
                                                </button>
                                                <input
                                                    id={`preview-reps-${ex.id}`}
                                                    type="text"
                                                    inputMode="numeric"
                                                    value={firstSet.reps}
                                                    onChange={(e) =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            reps: e.target.value
                                                        })
                                                    }
                                                    aria-label={t('workout.repsUnit')}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            reps: stepRepsValue(firstSet.reps, 1)
                                                        })
                                                    }
                                                    aria-label="Increase reps"
                                                >
                                                    <Plus size={12} aria-hidden="true" />
                                                </button>
                                                <label htmlFor={`preview-reps-${ex.id}`}>
                                                    {t('workout.repsUnit')}
                                                </label>
                                            </div>

                                            <label className="session-stepper is-weight">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    max={500}
                                                    step="any"
                                                    value={firstSet.weightKg}
                                                    onChange={(e) =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            weightKg: Math.max(
                                                                0,
                                                                Number(e.target.value) || 0
                                                            )
                                                        })
                                                    }
                                                    aria-label={t('workout.kgUnit')}
                                                />
                                                <span>{t('workout.kgUnit')}</span>
                                            </label>

                                            <div className="session-stepper is-rest">
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            restSeconds: Math.max(
                                                                0,
                                                                ex.restSeconds - 15
                                                            )
                                                        })
                                                    }
                                                    disabled={ex.restSeconds <= 0}
                                                    aria-label="Decrease rest"
                                                >
                                                    <Minus size={12} aria-hidden="true" />
                                                </button>
                                                <input
                                                    id={`preview-rest-${ex.id}`}
                                                    type="number"
                                                    min={0}
                                                    max={600}
                                                    step={15}
                                                    value={ex.restSeconds}
                                                    onChange={(e) => {
                                                        const raw = Number(e.target.value);
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            restSeconds: Number.isNaN(raw)
                                                                ? DEFAULT_REST_SECONDS
                                                                : raw
                                                        });
                                                    }}
                                                    aria-label={t('workout.restTimeLabel')}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        handleUpdatePreviewExercise(ex.id, {
                                                            restSeconds: Math.min(
                                                                600,
                                                                ex.restSeconds + 15
                                                            )
                                                        })
                                                    }
                                                    disabled={ex.restSeconds >= 600}
                                                    aria-label="Increase rest"
                                                >
                                                    <Plus size={12} aria-hidden="true" />
                                                </button>
                                                <label htmlFor={`preview-rest-${ex.id}`}>
                                                    {t('workout.restUnit')}
                                                </label>
                                            </div>

                                            <button
                                                type="button"
                                                className="btn-session-del"
                                                onClick={() => handleRemovePreviewExercise(ex.id)}
                                                title={t('workout.removeExercise')}
                                                aria-label={t('workout.removeExercise')}
                                            >
                                                <Trash2 size={16} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                            )}
                        </div>

                        <div className="session-bottom-bar">
                            <button
                                type="button"
                                className="btn-session-secondary"
                                onClick={() => {
                                    setSearchQuery('');
                                    setShowPickerModal(true);
                                }}
                            >
                                <Plus size={16} aria-hidden="true" />
                                <span>{t('workout.addExercise')}</span>
                            </button>

                            <div className="session-bottom-actions-right">
                                <button
                                    type="button"
                                    className="btn-session-danger-ghost"
                                    onClick={handleDiscardDraft}
                                >
                                    <X size={15} aria-hidden="true" />
                                    <span>{t('workout.sessionPreviewDiscardBtn')}</span>
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* Chế độ đang tập: hiển thị đồng hồ tổng, bộ đếm nghỉ và bảng ghi nhận từng set */}
                {!activeDraft && session && session.phase === 'active' && (
                    <>
                        <div className="session-header-card is-active-compact">
                            <h1 className="session-sr-only">{session.dayTitle}</h1>

                            <div className="session-live-metrics">
                                <div className="session-clock-pill" aria-label={t('workout.sessionElapsedLabel')}>
                                    <Clock size={15} className="clock-icon" aria-hidden="true" />
                                    <span>
                                        {formatDurationClock(
                                            session.startedAt
                                                ? Math.floor((nowMs - session.startedAt) / 1000)
                                                : 0
                                        )}
                                    </span>
                                </div>

                                <div className="session-progress-wrap">
                                    <div
                                        className="session-progress-bar"
                                        role="progressbar"
                                        aria-valuenow={progressPct}
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-label={t('workout.sessionSetsCount', {
                                            done: completedSets,
                                            total: totalSets
                                        })}
                                    >
                                        <div
                                            className="session-progress-fill"
                                            style={{ width: `${progressPct}%` }}
                                        />
                                    </div>
                                    <span className="session-progress-label">
                                        {t('workout.sessionSetsCount', {
                                            done: completedSets,
                                            total: totalSets
                                        })}{' '}
                                        ({progressPct}%)
                                    </span>
                                </div>
                            </div>
                        </div>

                        {actionError && (
                            <div className="session-error-msg" role="alert">
                                {actionError}
                            </div>
                        )}

                        {(session.restTimer.isRunning || restFinishedLabel) && (
                            <div
                                className={`rest-timer-card ${!session.restTimer.isRunning && restFinishedLabel ? 'is-finished' : ''}`}
                                role="status"
                                aria-live="polite"
                            >
                                <div className="rest-timer-top">
                                    <div className="rest-timer-info">
                                        <div className="rest-timer-icon-box">
                                            <Timer size={20} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <div className="rest-timer-title">
                                                {session.restTimer.isRunning
                                                    ? t('workout.sessionRestTimerTitle')
                                                    : t('workout.sessionRestFinishedTitle')}
                                            </div>
                                            <div className="rest-timer-ex-name">
                                                {session.restTimer.isRunning
                                                    ? language === 'vi'
                                                        ? session.restTimer.exerciseNameVi ||
                                                          session.restTimer.exerciseName
                                                        : session.restTimer.exerciseName
                                                    : restFinishedLabel}
                                            </div>
                                        </div>
                                    </div>

                                    {session.restTimer.isRunning ? (
                                        <div className="rest-timer-clock-group">
                                            <span className="rest-timer-countdown">
                                                {formatDurationClock(restRemainingSec)}
                                            </span>
                                            <button
                                                type="button"
                                                className="btn-rest-adjust"
                                                onClick={() => adjustRestTimer(-15)}
                                            >
                                                -15s
                                            </button>
                                            <button
                                                type="button"
                                                className="btn-rest-adjust"
                                                onClick={() => adjustRestTimer(15)}
                                            >
                                                +15s
                                            </button>
                                            <button
                                                type="button"
                                                className="btn-rest-skip"
                                                onClick={clearRestTimer}
                                            >
                                                {t('workout.sessionSkipRestBtn')}
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn-rest-adjust"
                                            onClick={() => setRestFinishedLabel(null)}
                                            aria-label={t('common.cancel')}
                                        >
                                            <X size={14} aria-hidden="true" />
                                        </button>
                                    )}
                                </div>

                                {session.restTimer.isRunning && (
                                    <div className="rest-timer-bar-track">
                                        <div
                                            className="rest-timer-bar-fill"
                                            style={{ width: `${restProgressPct}%` }}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="session-exercises-stack">
                            {session.exercises.map((ex, exIdx) => {
                                const exDoneCount = ex.sets.filter((s) => s.completed).length;
                                const allDone = ex.sets.length > 0 && exDoneCount === ex.sets.length;

                                return (
                                    <section
                                        key={ex.id}
                                        className={`session-exercise-card ${allDone ? 'all-sets-done' : ''}`}
                                    >
                                        <div className="session-exercise-card-header">
                                            <div className="session-ex-identity">
                                                <span className="session-ex-num">{exIdx + 1}</span>
                                                <div>
                                                    <div className="session-ex-name">
                                                        {language === 'vi'
                                                            ? ex.nameVi || ex.name
                                                            : ex.name}
                                                    </div>
                                                    <div className="session-ex-muscle">
                                                        {t(`muscles.${ex.targetMuscle}`) ||
                                                            ex.targetMuscle}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="session-ex-header-tools">
                                                <span
                                                    className={`session-ex-done-pill ${allDone ? 'is-complete' : ''}`}
                                                >
                                                    {t('workout.sessionSetsCount', {
                                                        done: exDoneCount,
                                                        total: ex.sets.length
                                                    })}
                                                </span>

                                                <div className="session-stepper is-rest">
                                                    <button
                                                        type="button"
                                                        className="btn-session-step"
                                                        onClick={() =>
                                                            updateExerciseRestSeconds(
                                                                ex.id,
                                                                ex.restSeconds - 15
                                                            )
                                                        }
                                                        disabled={ex.restSeconds <= 0}
                                                        aria-label="Decrease rest seconds"
                                                    >
                                                        <Minus size={12} aria-hidden="true" />
                                                    </button>
                                                    <input
                                                        id={`active-rest-${ex.id}`}
                                                        type="number"
                                                        min={0}
                                                        max={600}
                                                        step={15}
                                                        value={ex.restSeconds}
                                                        onChange={(e) =>
                                                            updateExerciseRestSeconds(
                                                                ex.id,
                                                                Number(e.target.value)
                                                            )
                                                        }
                                                        aria-label={t('workout.restTimeLabel')}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="btn-session-step"
                                                        onClick={() =>
                                                            updateExerciseRestSeconds(
                                                                ex.id,
                                                                ex.restSeconds + 15
                                                            )
                                                        }
                                                        disabled={ex.restSeconds >= 600}
                                                        aria-label="Increase rest seconds"
                                                    >
                                                        <Plus size={12} aria-hidden="true" />
                                                    </button>
                                                    <label htmlFor={`active-rest-${ex.id}`}>
                                                        {t('workout.restUnit')}
                                                    </label>
                                                </div>

                                                <button
                                                    type="button"
                                                    className="btn-start-rest-manual"
                                                    onClick={() =>
                                                        startRestTimer(
                                                            ex.restSeconds,
                                                            ex.name,
                                                            ex.nameVi
                                                        )
                                                    }
                                                >
                                                    <Timer size={13} aria-hidden="true" />
                                                    <span>{t('workout.sessionStartRestBtn')}</span>
                                                </button>

                                                <button
                                                    type="button"
                                                    className="btn-session-del"
                                                    onClick={() => removeExerciseFromSession(ex.id)}
                                                    title={t('workout.removeExercise')}
                                                    aria-label={t('workout.removeExercise')}
                                                >
                                                    <Trash2 size={15} aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="session-sets-table">
                                            <div className="session-sets-head">
                                                <span>{t('workout.sessionSetCol')}</span>
                                                <span>{t('workout.sessionWeightCol')}</span>
                                                <span>{t('workout.sessionRepsCol')}</span>
                                                <span>{t('workout.sessionDoneCol')}</span>
                                                <span aria-hidden="true" />
                                            </div>

                                            {ex.sets.map((setItem) => (
                                                <div
                                                    key={setItem.id}
                                                    className={`session-set-row ${setItem.completed ? 'is-done' : ''}`}
                                                >
                                                    <span className="set-num-badge">
                                                        #{setItem.setNumber}
                                                    </span>
                                                    <input
                                                        type="number"
                                                        className="set-input-box"
                                                        min={0}
                                                        max={500}
                                                        step="any"
                                                        value={setItem.weightKg}
                                                        onChange={(e) =>
                                                            updateSetField(ex.id, setItem.id, {
                                                                weightKg: Math.max(
                                                                    0,
                                                                    Number(e.target.value) || 0
                                                                )
                                                            })
                                                        }
                                                        aria-label={`${t('workout.sessionSetCol')} ${setItem.setNumber} ${t('workout.kgUnit')}`}
                                                    />
                                                    <input
                                                        type="text"
                                                        inputMode="numeric"
                                                        className="set-input-box"
                                                        value={setItem.reps}
                                                        onChange={(e) =>
                                                            updateSetField(ex.id, setItem.id, {
                                                                reps: e.target.value
                                                            })
                                                        }
                                                        aria-label={`${t('workout.sessionSetCol')} ${setItem.setNumber} ${t('workout.repsUnit')}`}
                                                    />
                                                    <button
                                                        type="button"
                                                        className={`btn-set-check ${setItem.completed ? 'is-done' : ''}`}
                                                        onClick={() =>
                                                            toggleSetComplete(ex.id, setItem.id)
                                                        }
                                                        aria-pressed={setItem.completed}
                                                        aria-label={`${t('workout.sessionSetCol')} ${setItem.setNumber} ${t('workout.sessionDoneCol')}`}
                                                    >
                                                        <Check
                                                            size={16}
                                                            strokeWidth={2.75}
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn-session-del"
                                                        onClick={() =>
                                                            removeSetFromExercise(ex.id, setItem.id)
                                                        }
                                                        disabled={ex.sets.length <= 1}
                                                        aria-label={t('workout.removeExercise')}
                                                    >
                                                        <Trash2 size={14} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="session-exercise-card-footer">
                                            <button
                                                type="button"
                                                className="btn-add-set-inline"
                                                onClick={() => addSetToExercise(ex.id)}
                                                disabled={ex.sets.length >= 20}
                                            >
                                                <Plus size={14} aria-hidden="true" />
                                                <span>{t('workout.sessionAddSetBtn')}</span>
                                            </button>
                                        </div>
                                    </section>
                                );
                            })}
                        </div>

                        <div className="session-bottom-bar">
                            <button
                                type="button"
                                className="btn-session-secondary"
                                onClick={() => {
                                    setSearchQuery('');
                                    setShowPickerModal(true);
                                }}
                            >
                                <Plus size={16} aria-hidden="true" />
                                <span>{t('workout.addExercise')}</span>
                            </button>

                            <div className="session-bottom-actions-right">
                                {confirmDiscard ? (
                                    <div className="session-discard-confirm" role="group">
                                        <span>{t('workout.sessionDiscardConfirmPrompt')}</span>
                                        <button
                                            type="button"
                                            className="btn-discard-yes"
                                            onClick={() => {
                                                clearSession();
                                                navigate(PATHS.WORKOUTS);
                                            }}
                                        >
                                            {t('workout.sessionDiscardConfirmYes')}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-discard-no"
                                            onClick={() => setConfirmDiscard(false)}
                                        >
                                            {t('common.cancel')}
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="btn-session-danger-ghost"
                                        onClick={() => setConfirmDiscard(true)}
                                    >
                                        <X size={15} aria-hidden="true" />
                                        <span>{t('workout.sessionDiscardBtn')}</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className="btn-session-finish"
                                    onClick={handleFinishWorkout}
                                    disabled={session.exercises.length === 0}
                                >
                                    <CheckCircle2 size={16} aria-hidden="true" />
                                    <span>{t('workout.sessionFinishBtn')}</span>
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {!activeDraft && session && session.phase === 'completed' && (
                    /* Tổng kết buổi tập đã hoàn thành + tùy chọn cập nhật lại kế hoạch gốc */
                    (() => {
                        const durationMins =
                            session.startedAt && session.finishedAt
                                ? Math.max(
                                      1,
                                      Math.round((session.finishedAt - session.startedAt) / 60_000)
                                  )
                                : 1;
                        const totalVolume = session.exercises.reduce((sum, ex) => {
                            const completed = ex.sets.filter((s) => s.completed);
                            const eff = completed.length > 0 ? completed : ex.sets;
                            return (
                                sum +
                                eff.reduce((sAcc, s) => {
                                    const numReps = parseInt(String(s.reps || '10'), 10);
                                    const safeReps = Number.isFinite(numReps) && numReps > 0 ? numReps : 10;
                                    return sAcc + safeReps * (Number(s.weightKg) || 0);
                                }, 0)
                            );
                        }, 0);
                        const summarizedList = summarizeSessionExercises(session.exercises);

                        return (
                            <section className="session-summary-card">
                                <div className="session-title-meta">
                                    <span className="session-phase-badge is-completed">
                                        <CheckCircle2 size={13} aria-hidden="true" />
                                        <span>{t('workout.sessionCompletedBadge')}</span>
                                    </span>
                                    <h1 className="session-main-title">
                                        {t('workout.sessionCompletedTitle')}
                                    </h1>
                                    <span className="session-plan-sub">
                                        {session.dayTitle} · {session.routineName}
                                    </span>
                                </div>

                                <div className="session-stats-grid">
                                    <div className="session-stat-box">
                                        <span className="session-stat-label">
                                            {t('workout.sessionDurationStat')}
                                        </span>
                                        <span className="session-stat-value">
                                            {t('workout.sessionMinutesVal', { val: durationMins })}
                                        </span>
                                    </div>
                                    <div className="session-stat-box">
                                        <span className="session-stat-label">
                                            {t('workout.sessionSetsStat')}
                                        </span>
                                        <span className="session-stat-value">
                                            {completedSets}/{totalSets}
                                        </span>
                                    </div>
                                    <div className="session-stat-box">
                                        <span className="session-stat-label">
                                            {t('workout.sessionVolumeStat')}
                                        </span>
                                        <span className="session-stat-value">
                                            {Math.round(totalVolume)} {t('workout.kgUnit')}
                                        </span>
                                    </div>
                                </div>

                                <div className="performed-ex-list">
                                    <span className="session-stat-label">
                                        {t('workout.sessionPerformedTitle')}
                                    </span>
                                    {summarizedList.map((ex, idx) => (
                                        <div key={ex.id || idx} className="performed-ex-row">
                                            <span className="session-ex-name">
                                                {idx + 1}.{' '}
                                                {language === 'vi'
                                                    ? ex.nameVi || ex.name
                                                    : ex.name}
                                            </span>
                                            <span className="performed-ex-meta">
                                                {ex.sets} {t('workout.setsUnit')} × {ex.reps}{' '}
                                                {t('workout.repsUnit')} · {ex.weightKg ?? 0}{' '}
                                                {t('workout.kgUnit')} ·{' '}
                                                {ex.restSeconds ?? DEFAULT_REST_SECONDS}
                                                {t('workout.restUnit')}
                                            </span>
                                        </div>
                                    ))}
                                </div>

                                {actionError && (
                                    <div className="session-error-msg" role="alert">
                                        {actionError}
                                    </div>
                                )}

                                <div className="plan-sync-choice-card">
                                    <h3>{t('workout.sessionUpdatePlanTitle')}</h3>
                                    <p>
                                        {t('workout.sessionUpdatePlanDesc', {
                                            plan: session.routineName
                                        })}
                                    </p>
                                    <div className="plan-sync-actions">
                                        <button
                                            type="button"
                                            className="btn-session-primary"
                                            onClick={handleUpdatePlanToSession}
                                        >
                                            <Check size={16} aria-hidden="true" />
                                            <span>{t('workout.sessionUpdatePlanBtn')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-session-secondary"
                                            onClick={handleKeepOriginalPlan}
                                        >
                                            <span>{t('workout.sessionKeepPlanBtn')}</span>
                                        </button>
                                    </div>
                                </div>
                            </section>
                        );
                    })()
                )}
            </main>

            {/* Hộp thoại tìm kiếm và thêm bài tập vào buổi tập hoặc bản xem trước */}
            {showPickerModal && (
                <div
                    className="session-picker-backdrop"
                    onClick={() => setShowPickerModal(false)}
                >
                    <div
                        className="session-picker-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="session-picker-title"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="session-picker-header">
                            <h4 id="session-picker-title">{t('workout.addExercise')}</h4>
                            <button
                                type="button"
                                className="btn-picker-close"
                                onClick={() => setShowPickerModal(false)}
                                aria-label={t('common.cancel')}
                            >
                                <X size={16} aria-hidden="true" />
                            </button>
                        </div>

                        <div className="session-picker-search">
                            <Search size={15} aria-hidden="true" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t('workout.searchExercisePlaceholder')}
                                autoFocus
                            />
                        </div>

                        <div className="session-picker-list">
                            {!hasLoadedExerciseCatalog && exerciseCatalog.length === 0 ? (
                                <ExercisePickerSkeleton />
                            ) : filteredExercises.length === 0 ? (
                                <div className="picker-item-sub">
                                    {t('workout.noMatchingExercises')}
                                </div>
                            ) : (
                                filteredExercises.map((libEx) => (
                                    <button
                                        key={libEx.dbId ?? libEx.id}
                                        type="button"
                                        className="session-picker-item"
                                        onClick={() => {
                                            if (activeDraft) {
                                                setPreviewDraft((prev) =>
                                                    prev ? addExerciseToDraft(prev, libEx) : prev
                                                );
                                            } else if (session?.phase === 'active') {
                                                addExerciseToSession(libEx);
                                            }
                                            setShowPickerModal(false);
                                            setSearchQuery('');
                                        }}
                                    >
                                        <span>
                                            <span className="picker-item-name">
                                                {language === 'vi' ? libEx.nameVi : libEx.name}
                                            </span>
                                            <span className="picker-item-sub">
                                                {t(`muscles.${libEx.targetMuscle}`) ||
                                                    libEx.targetMuscle}{' '}
                                                • {libEx.category}
                                            </span>
                                        </span>
                                        <Plus size={16} className="text-primary" aria-hidden="true" />
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            <MobileNav activeNav="exercise" />
        </div>
    );
}
