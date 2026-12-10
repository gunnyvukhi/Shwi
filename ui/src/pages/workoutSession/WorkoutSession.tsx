import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './WorkoutSession.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import { getThemeStyles } from '../../config/theme';
import { useThemeStore } from '../../store/useThemeStore';
import { useLanguage } from '../../context/LanguageContext';
import { PATHS } from '../../routes/paths';
import {
    DEFAULT_REST_SECONDS,
    formatDurationClock,
    getDayDisplayLabel,
    getTodayIso,
    stepRepsValue,
    workoutService
} from '../../services/workoutService';
import {
    summarizeSessionExercises,
    useWorkoutSessionStore
} from '../../store/useWorkoutSessionStore';
import type { ExerciseItem, RoutineExercise } from '../../types/workout';
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    Dumbbell,
    Info,
    Minus,
    Play,
    Plus,
    Search,
    Timer,
    Trash2,
    X
} from 'lucide-react';

function playRestChime(): void {
    try {
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [880, 1046.5];
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.16);
            gain.gain.setValueAtTime(0.001, now + idx * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.24);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.16);
            osc.stop(now + idx * 0.16 + 0.26);
        });
        window.setTimeout(() => {
            void ctx.close().catch(() => {});
        }, 700);
    } catch {
        // Audio playback unavailable or blocked
    }
}

export default function WorkoutSession() {
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const { t, language } = useLanguage();
    const navigate = useNavigate();

    const {
        session,
        startPreviewFromDay,
        beginActiveSession,
        updatePreviewExercise,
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

    const [nowMs, setNowMs] = useState<number>(() => Date.now());
    const [exerciseCatalog, setExerciseCatalog] = useState<ExerciseItem[]>(() =>
        workoutService.getExerciseLibrary()
    );
    const [showPickerModal, setShowPickerModal] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [isFinishing, setIsFinishing] = useState(false);
    const [isSyncingPlan, setIsSyncingPlan] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [restFinishedLabel, setRestFinishedLabel] = useState<string | null>(null);
    const lastChimedEndAtRef = useRef<number | null>(null);

    useEffect(() => {
        if (exerciseCatalog.length === 0) {
            void workoutService.fetchExercisesFromApi().then(setExerciseCatalog);
        }
    }, [exerciseCatalog.length]);

    useEffect(() => {
        if (!session || session.phase !== 'active') return;
        setNowMs(Date.now());
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 1000);
        return () => window.clearInterval(intervalId);
    }, [session?.phase, session?.sessionId]);

    useEffect(() => {
        if (!session?.restTimer.isRunning || !session.restTimer.endAt) return;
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
        nowMs,
        session?.restTimer.isRunning,
        session?.restTimer.endAt,
        session?.restTimer.exerciseName,
        session?.restTimer.exerciseNameVi,
        language,
        clearRestTimer,
        t
    ]);

    useEffect(() => {
        if (!restFinishedLabel) return;
        const timeoutId = window.setTimeout(() => {
            setRestFinishedLabel(null);
        }, 5000);
        return () => window.clearTimeout(timeoutId);
    }, [restFinishedLabel]);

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

    const filteredExercises = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const matches = !q
            ? exerciseCatalog
            : exerciseCatalog.filter((ex) => {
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
    }, [exerciseCatalog, searchQuery, t]);

    const handleStartTodayDirectly = () => {
        const activeId = workoutService.getActiveRoutineId();
        const routines = workoutService.getAllRoutines();
        const activeRoutine = activeId ? routines.find((r) => r.id === activeId) : undefined;
        if (!activeRoutine) {
            navigate(PATHS.WORKOUTS);
            return;
        }
        const progress = workoutService.getActiveCycleProgress();
        const todayWeek = workoutService.getWeeklySchedule(0);
        const todayIso = getTodayIso();
        const todayDay =
            (progress ? todayWeek.find((d) => d.dayOfWeek === progress.currentDayIndex) : undefined) ||
            todayWeek.find((d) => d.date === todayIso) ||
            todayWeek[0];

        if (!todayDay || todayDay.isRestDay) {
            navigate(PATHS.WORKOUTS);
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
    };

    const handleFinishWorkout = async () => {
        if (!session || isFinishing) return;
        setActionError(null);
        setIsFinishing(true);
        try {
            const elapsedMs = session.startedAt ? Math.max(60_000, Date.now() - session.startedAt) : 60_000;
            const durationMinutes = Math.max(1, Math.round(elapsedMs / 60_000));
            const summarized: RoutineExercise[] = summarizeSessionExercises(session.exercises);

            const result = await workoutService.completeWorkoutSession({
                routineId: session.routineId,
                dayOfWeek: session.dayOfWeek,
                planDetailId: session.planDetailId,
                workoutName: session.dayTitle,
                workoutDate: session.date || getTodayIso(),
                durationMinutes,
                exercises: summarized
            });
            markSessionCompleted(result.logId);
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to finish workout session');
        } finally {
            setIsFinishing(false);
        }
    };

    const handleUpdatePlanToSession = async () => {
        if (!session || isSyncingPlan) return;
        setActionError(null);
        setIsSyncingPlan(true);
        try {
            const summarized = summarizeSessionExercises(session.exercises);
            await workoutService.applySessionExercisesToPlan(
                session.routineId,
                session.dayOfWeek,
                summarized
            );
            markPlanSynced();
            const planName = session.routineName;
            clearSession();
            navigate(PATHS.WORKOUTS, {
                state: {
                    sessionToast: t('workout.toastPlanUpdatedFromSession', { name: planName })
                }
            });
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to update workout plan');
        } finally {
            setIsSyncingPlan(false);
        }
    };

    const handleKeepOriginalPlan = () => {
        clearSession();
        navigate(PATHS.WORKOUTS);
    };

    const totalSets = session
        ? session.exercises.reduce((acc, ex) => acc + ex.sets.length, 0)
        : 0;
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
                {!session ? (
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
                                onClick={handleStartTodayDirectly}
                            >
                                <Play size={15} aria-hidden="true" />
                                <span>{t('workout.sessionStartNowBtn')}</span>
                            </button>
                        </div>
                    </section>
                ) : session.phase === 'preview' ? (
                    <>
                        <div className="session-header-card">
                            <div className="session-header-top">
                                <div className="session-header-left">
                                    <button
                                        type="button"
                                        className="btn-session-back"
                                        onClick={() => {
                                            clearSession();
                                            navigate(PATHS.WORKOUTS);
                                        }}
                                        title={t('workout.sessionBackToPlanner')}
                                        aria-label={t('workout.sessionBackToPlanner')}
                                    >
                                        <ArrowLeft size={18} aria-hidden="true" />
                                    </button>
                                    <div className="session-title-meta">
                                        <span className="session-phase-badge">
                                            {t('workout.sessionPreviewBadge')}
                                        </span>
                                        <h1 className="session-main-title">{session.dayTitle}</h1>
                                        <span className="session-plan-sub">
                                            {session.routineName} ·{' '}
                                            {t('workout.exercisesCount', {
                                                val: session.exercises.length
                                            })}
                                        </span>
                                    </div>
                                </div>

                                <div className="session-header-right">
                                    <button
                                        type="button"
                                        className="btn-session-primary"
                                        onClick={beginActiveSession}
                                        disabled={session.exercises.length === 0}
                                    >
                                        <Play size={15} aria-hidden="true" />
                                        <span>{t('workout.sessionBeginWorkoutBtn')}</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="session-notice-banner" role="note">
                            <Info size={18} aria-hidden="true" />
                            <span>{t('workout.sessionPreviewNote')}</span>
                        </div>

                        <div className="session-exercises-stack">
                            {session.exercises.map((ex, idx) => {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
                                                            reps: e.target.value
                                                        })
                                                    }
                                                    aria-label={t('workout.repsUnit')}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn-session-step"
                                                    onClick={() =>
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                        updatePreviewExercise(ex.id, {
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
                                                onClick={() => removeExerciseFromSession(ex.id)}
                                                title={t('workout.removeExercise')}
                                                aria-label={t('workout.removeExercise')}
                                            >
                                                <Trash2 size={16} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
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

                            <button
                                type="button"
                                className="btn-session-primary"
                                onClick={beginActiveSession}
                                disabled={session.exercises.length === 0}
                            >
                                <Play size={15} aria-hidden="true" />
                                <span>{t('workout.sessionBeginWorkoutBtn')}</span>
                            </button>
                        </div>
                    </>
                ) : session.phase === 'active' ? (
                    <>
                        <div className="session-header-card is-sticky">
                            <div className="session-header-top">
                                <div className="session-header-left">
                                    <button
                                        type="button"
                                        className="btn-session-back"
                                        onClick={() => navigate(PATHS.WORKOUTS)}
                                        title={t('workout.sessionBackToPlanner')}
                                        aria-label={t('workout.sessionBackToPlanner')}
                                    >
                                        <ArrowLeft size={18} aria-hidden="true" />
                                    </button>
                                    <div className="session-title-meta">
                                        <span className="session-phase-badge">
                                            {t('workout.sessionLiveBadge')}
                                        </span>
                                        <h1 className="session-main-title">{session.dayTitle}</h1>
                                        <span className="session-plan-sub">{session.routineName}</span>
                                    </div>
                                </div>

                                <div className="session-header-right">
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
                                        disabled={isFinishing || session.exercises.length === 0}
                                    >
                                        <CheckCircle2 size={16} aria-hidden="true" />
                                        <span>{t('workout.sessionFinishBtn')}</span>
                                    </button>
                                </div>
                            </div>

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
                                    <div className="session-progress-bar" aria-hidden="true">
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

                            <button
                                type="button"
                                className="btn-session-finish"
                                onClick={handleFinishWorkout}
                                disabled={isFinishing || session.exercises.length === 0}
                            >
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>{t('workout.sessionFinishBtn')}</span>
                            </button>
                        </div>
                    </>
                ) : (
                    /* Completed Summary + Optional Plan Update */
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
                                            disabled={isSyncingPlan}
                                        >
                                            <Check size={16} aria-hidden="true" />
                                            <span>
                                                {isSyncingPlan
                                                    ? t('workout.sessionUpdatingPlanBtn')
                                                    : t('workout.sessionUpdatePlanBtn')}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-session-secondary"
                                            onClick={handleKeepOriginalPlan}
                                            disabled={isSyncingPlan}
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
                            {filteredExercises.length === 0 ? (
                                <div className="picker-item-sub">
                                    {t('workout.noMatchingExercises')}
                                </div>
                            ) : (
                                filteredExercises.map((libEx) => (
                                    <div
                                        key={libEx.dbId ?? libEx.id}
                                        className="session-picker-item"
                                        onClick={() => {
                                            addExerciseToSession(libEx);
                                            setShowPickerModal(false);
                                            setSearchQuery('');
                                        }}
                                    >
                                        <div>
                                            <div className="picker-item-name">
                                                {language === 'vi' ? libEx.nameVi : libEx.name}
                                            </div>
                                            <div className="picker-item-sub">
                                                {t(`muscles.${libEx.targetMuscle}`) ||
                                                    libEx.targetMuscle}{' '}
                                                • {libEx.category}
                                            </div>
                                        </div>
                                        <Plus size={16} className="text-primary" aria-hidden="true" />
                                    </div>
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
