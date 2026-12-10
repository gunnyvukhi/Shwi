import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewPlanModal.css';
import type {
    ExerciseItem,
    MuscleKey,
    WorkoutDayType,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine
} from '../../../types/workout';
import { useLanguage } from '../../../context/LanguageContext';
import {
    buildPlanUpsertPayload,
    DEFAULT_REST_SECONDS,
    getDayDisplayLabel,
    hasCustomDayTitle,
    inferDayType,
    mapApiExerciseToExerciseItem,
    stepRepsValue,
    workoutService
} from '../../../services/workoutService';
import {
    X,
    Plus,
    Minus,
    Trash2,
    Copy,
    Sparkles,
    Check,
    Dumbbell,
    Search,
    Timer,
    AlertCircle
} from 'lucide-react';

interface NewPlanModalProps {
    isOpen: boolean;
    editingRoutine?: WorkoutRoutine | null;
    exerciseCatalog?: ExerciseItem[];
    onClose: () => void;
    onPlanApplied: (mode?: 'create' | 'edit' | 'duplicate' | 'delete', planName?: string) => void;
}

interface PlanDetailExDraft {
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

interface PlanDetailDraft {
    id?: number;
    dayOrder: number;
    title: string;
    dayType: WorkoutDayType;
    exercises: PlanDetailExDraft[];
}

const MIN_PLAN_DAYS = 1;
const MAX_PLAN_DAYS = 14;
const DEFAULT_PLAN_DAYS = 5;

function createDetailsWithLength(numDays: number): PlanDetailDraft[] {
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

function matchCatalogExercise(
    ref: { dbExerciseId?: number; slug?: string; exerciseId?: string; name?: string },
    catalog: ExerciseItem[]
): ExerciseItem | undefined {
    if (typeof ref.dbExerciseId === 'number') {
        const byDbId = catalog.find((item) => item.dbId === ref.dbExerciseId);
        if (byDbId) return byDbId;
    }
    const slugKey = (ref.slug || ref.exerciseId || '').trim();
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

function normalizeEditingDetails(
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
                              : matchCatalogExercise({ dbExerciseId: exEntry.exerciseId }, catalog);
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
                          const matched = matchCatalogExercise(
                              {
                                  dbExerciseId: ex.dbExerciseId,
                                  slug: ex.slug,
                                  exerciseId: ex.exerciseId,
                                  name: ex.name
                              },
                              catalog
                          );
                          return {
                              localKey:
                                  ex.id || `plan-ex-${idx}-${exIdx}-${Date.now()}`,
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

export const NewPlanModal: React.FC<NewPlanModalProps> = ({
    isOpen,
    editingRoutine = null,
    exerciseCatalog,
    onClose,
    onPlanApplied
}) => {
    const { t, language } = useLanguage();

    const activeCatalog = useMemo(
        () =>
            exerciseCatalog && exerciseCatalog.length > 0
                ? exerciseCatalog
                : workoutService.getExerciseLibrary(),
        [exerciseCatalog]
    );

    const [planName, setPlanName] = useState('');
    const [details, setDetails] = useState<PlanDetailDraft[]>(() =>
        createDetailsWithLength(DEFAULT_PLAN_DAYS)
    );
    const [activeDayIdx, setActiveDayIdx] = useState<number>(0);
    const [showAddEx, setShowAddEx] = useState(false);
    const [exerciseSearch, setExerciseSearch] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const errorBannerRef = useRef<HTMLDivElement>(null);

    const isEditing = Boolean(editingRoutine);

    useEffect(() => {
        if (isOpen) {
            if (editingRoutine) {
                setPlanName(editingRoutine.name);
                const normalized = normalizeEditingDetails(editingRoutine, activeCatalog);
                setDetails(normalized);
                const firstActive = normalized.findIndex((d) => d.dayType !== 'REST');
                setActiveDayIdx(firstActive >= 0 ? firstActive : 0);
            } else {
                setPlanName(t('workout.defaultCustomPlanName'));
                setDetails(createDetailsWithLength(DEFAULT_PLAN_DAYS));
                setActiveDayIdx(0);
            }
            setShowAddEx(false);
            setExerciseSearch('');
            setFormError(null);
            setConfirmingDelete(false);
            setIsSubmitting(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, editingRoutine]);

    useEffect(() => {
        if (formError) {
            errorBannerRef.current?.focus();
        }
    }, [formError]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) {
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isSubmitting, onClose]);

    const filteredExercises = useMemo(() => {
        const q = exerciseSearch.trim().toLowerCase();
        const matches = !q
            ? activeCatalog
            : activeCatalog.filter((ex) => {
                  const muscleName = (t(`muscles.${ex.targetMuscle}`) || '').toLowerCase();
                  return (
                      ex.name.toLowerCase().includes(q) ||
                      ex.nameVi.toLowerCase().includes(q) ||
                      (ex.slug || '').toLowerCase().includes(q) ||
                      String(ex.equipment || '').toLowerCase().includes(q) ||
                      ex.targetMuscle.toLowerCase().includes(q) ||
                      muscleName.includes(q)
                  );
              });
        return matches.slice(0, 80);
    }, [activeCatalog, exerciseSearch, t]);

    if (!isOpen) return null;

    const safeActiveIdx = Math.min(activeDayIdx, Math.max(0, details.length - 1));
    const currentDay = details[safeActiveIdx] || details[0];
    const currentIsRest = currentDay?.dayType === 'REST';

    const handleChangeDaysCount = (delta: number) => {
        const nextLen = Math.min(MAX_PLAN_DAYS, Math.max(MIN_PLAN_DAYS, details.length + delta));
        if (nextLen === details.length) return;

        if (nextLen > details.length) {
            const added: PlanDetailDraft[] = [];
            for (let i = details.length; i < nextLen; i++) {
                added.push({
                    dayOrder: i + 1,
                    title: '',
                    dayType: 'WORKOUT',
                    exercises: []
                });
            }
            setDetails([...details, ...added]);
        } else {
            const trimmed = details.slice(0, nextLen).map((d, idx) => ({
                ...d,
                dayOrder: idx + 1
            }));
            setDetails(trimmed);
            if (activeDayIdx >= nextLen) {
                setActiveDayIdx(nextLen - 1);
            }
        }
        setShowAddEx(false);
        setFormError(null);
    };

    const handleToggleRestDay = (dayIdx: number) => {
        setDetails((prev) =>
            prev.map((day, idx) => {
                if (idx !== dayIdx) return day;
                const nextIsRest = day.dayType !== 'REST';
                if (nextIsRest) {
                    return {
                        ...day,
                        dayType: 'REST',
                        title: '',
                        exercises: []
                    };
                }
                setFormError(null);
                return {
                    ...day,
                    dayType: 'WORKOUT',
                    title: hasCustomDayTitle({ title: day.title, isRestDay: true }) ? day.title : ''
                };
            })
        );
    };

    const handleAddExercise = (exerciseTemplate: ExerciseItem) => {
        setDetails((prev) =>
            prev.map((day, idx) => {
                if (idx !== safeActiveIdx) return day;
                const newEx: PlanDetailExDraft = {
                    localKey: `plan-ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    exerciseId: exerciseTemplate.dbId,
                    slug: exerciseTemplate.slug || exerciseTemplate.id,
                    fallbackExerciseId: exerciseTemplate.id,
                    exerciseOrder: day.exercises.length + 1,
                    sets: exerciseTemplate.defaultSets || 4,
                    reps: exerciseTemplate.defaultReps || '10',
                    weightKg: 0,
                    restSeconds: DEFAULT_REST_SECONDS,
                    name: exerciseTemplate.name,
                    nameVi: exerciseTemplate.nameVi,
                    targetMuscle: exerciseTemplate.targetMuscle
                };
                return {
                    ...day,
                    exercises: [...day.exercises, newEx]
                };
            })
        );
        setShowAddEx(false);
        setExerciseSearch('');
    };

    const handleRemoveExercise = (localKey: string) => {
        setDetails((prev) =>
            prev.map((day, idx) => {
                if (idx !== safeActiveIdx) return day;
                const remaining = day.exercises
                    .filter((e) => e.localKey !== localKey)
                    .map((e, exIdx) => ({ ...e, exerciseOrder: exIdx + 1 }));
                return { ...day, exercises: remaining };
            })
        );
    };

    const handleUpdateExercise = (
        localKey: string,
        patch: Partial<Pick<PlanDetailExDraft, 'sets' | 'reps' | 'weightKg' | 'restSeconds'>>
    ) => {
        setDetails((prev) =>
            prev.map((day, idx) => {
                if (idx !== safeActiveIdx) return day;
                return {
                    ...day,
                    exercises: day.exercises.map((ex) =>
                        ex.localKey === localKey ? { ...ex, ...patch } : ex
                    )
                };
            })
        );
    };

    const buildPayloadForSubmit = (): WorkoutPlanUpsertPayload => {
        const finalName = planName.trim() || t('workout.fallbackPlanName');
        return buildPlanUpsertPayload({
            name: finalName,
            priority: editingRoutine?.priority,
            details: details.map((d, idx) => {
                const cleanTitle = (d.title || '').trim();
                const dayType: WorkoutDayType = d.dayType === 'REST' ? 'REST' : 'WORKOUT';
                return {
                    ...(d.id !== undefined ? { id: d.id } : {}),
                    dayOrder: idx + 1,
                    title: cleanTitle,
                    dayType,
                    exercises:
                        dayType === 'REST'
                            ? []
                            : d.exercises.map((ex, exIdx) => {
                                  const matched = matchCatalogExercise(
                                      {
                                          dbExerciseId: ex.exerciseId,
                                          slug: ex.slug,
                                          exerciseId: ex.fallbackExerciseId,
                                          name: ex.name
                                      },
                                      activeCatalog
                                  );
                                  const resolvedId = ex.exerciseId ?? matched?.dbId;
                                  const resolvedSlug =
                                      ex.slug || matched?.slug || ex.fallbackExerciseId;
                                  return {
                                      ...(ex.id !== undefined ? { id: ex.id } : {}),
                                      ...(resolvedId !== undefined ? { exerciseId: resolvedId } : {}),
                                      ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                                      exerciseOrder: exIdx + 1,
                                      sets: Math.max(1, ex.sets || 4),
                                      reps: String(ex.reps || '10').trim() || '10',
                                      weightKg: Math.max(0, Number(ex.weightKg) || 0),
                                      restSeconds: Math.min(
                                          600,
                                          Math.max(0, Math.round(Number(ex.restSeconds ?? DEFAULT_REST_SECONDS)))
                                      )
                                  };
                              })
                };
            })
        });
    };

    const handleSavePlan = async () => {
        if (isSubmitting) return;
        const activeDaysCount = details.filter((d) => d.dayType !== 'REST').length;
        if (activeDaysCount === 0) {
            setFormError(t('workout.minOneWorkoutDayError'));
            return;
        }

        const payload = buildPayloadForSubmit();
        setFormError(null);
        setIsSubmitting(true);
        try {
            if (editingRoutine) {
                await workoutService.updatePlan(editingRoutine, payload);
                onPlanApplied('edit', payload.name);
            } else {
                await workoutService.createPlan(payload, { activate: false });
                onPlanApplied('create', payload.name);
            }
            onClose();
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Failed to save workout plan');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDuplicatePlan = async () => {
        if (!editingRoutine || isSubmitting) return;
        setFormError(null);
        setIsSubmitting(true);
        try {
            const duplicated = await workoutService.duplicatePlan(
                editingRoutine,
                t('workout.copySuffix')
            );
            if (duplicated) {
                onPlanApplied('duplicate', editingRoutine.name);
                onClose();
            }
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Failed to duplicate workout plan');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleConfirmDeletePlan = async () => {
        if (!editingRoutine || isSubmitting) return;
        setFormError(null);
        setIsSubmitting(true);
        try {
            await workoutService.deletePlan(editingRoutine);
            onPlanApplied('delete', editingRoutine.name);
            onClose();
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Failed to delete workout plan');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="new-plan-modal-overlay" onClick={() => !isSubmitting && onClose()}>
            <div
                className="new-plan-modal-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="new-plan-modal-title"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header Modal */}
                <div className="new-plan-modal-header">
                    <div className="header-title-box">
                        <div className="header-icon-wrap">
                            <Sparkles size={20} className="text-primary" aria-hidden="true" />
                        </div>
                        <div>
                            <h3 id="new-plan-modal-title" className="new-plan-title">
                                {isEditing ? t('workout.editPlanModalTitle') : t('workout.newPlanModalTitle')}
                            </h3>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn-close-modal"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label={t('common.cancel')}
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>

                {/* Body Modal */}
                <div className="new-plan-modal-body">
                    <div className="customize-plan-view">
                        {formError && (
                            <div
                                ref={errorBannerRef}
                                className="plan-form-error"
                                role="alert"
                                tabIndex={-1}
                            >
                                <AlertCircle size={16} aria-hidden="true" />
                                <span>{formError}</span>
                            </div>
                        )}

                        {/* Tên kế hoạch + Bộ chỉnh số ngày */}
                        <div className="plan-meta-row">
                            <div className="input-group-name">
                                <label htmlFor="plan-name-input">{t('workout.planNameLabel')}</label>
                                <input
                                    id="plan-name-input"
                                    type="text"
                                    value={planName}
                                    onChange={(e) => setPlanName(e.target.value)}
                                    placeholder={t('workout.planNamePlaceholder')}
                                    className="plan-name-input"
                                />
                            </div>

                            <div className="input-group-days">
                                <label>{t('workout.planDaysLabel')}</label>
                                <div className="plan-days-stepper">
                                    <button
                                        type="button"
                                        className="btn-step-day"
                                        onClick={() => handleChangeDaysCount(-1)}
                                        disabled={details.length <= MIN_PLAN_DAYS}
                                        aria-label="Decrease plan days"
                                    >
                                        <Minus size={14} aria-hidden="true" />
                                    </button>
                                    <span className="step-days-value">
                                        {t('workout.planDaysCount', { val: details.length })}
                                    </span>
                                    <button
                                        type="button"
                                        className="btn-step-day"
                                        onClick={() => handleChangeDaysCount(1)}
                                        disabled={details.length >= MAX_PLAN_DAYS}
                                        aria-label="Increase plan days"
                                    >
                                        <Plus size={14} aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Tabs Buổi Tập Linh Hoạt */}
                        <div className="modal-day-tabs">
                            {details.map((day, idx) => {
                                const isRest = day.dayType === 'REST';
                                const fallbackLabel = t('workout.sessionLabel', { val: idx + 1 });
                                const tabLabel = getDayDisplayLabel(
                                    { title: day.title, isRestDay: isRest },
                                    fallbackLabel
                                );

                                return (
                                    <button
                                        key={`day-${day.id ?? idx}`}
                                        type="button"
                                        className={`modal-day-tab ${safeActiveIdx === idx ? 'active' : ''} ${isRest ? 'is-rest' : ''}`}
                                        title={tabLabel}
                                        onClick={() => {
                                            setActiveDayIdx(idx);
                                            setShowAddEx(false);
                                        }}
                                    >
                                        <span className="tab-day-label">{tabLabel}</span>
                                        <span className="tab-day-status">
                                            {isRest
                                                ? t('workout.dayTypeRestLabel')
                                                : t('workout.exShort', { val: day.exercises.length })}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Chi tiết buổi đang chọn */}
                        {currentDay && (
                            <div className="modal-day-content">
                                <div className="day-control-bar">
                                    <div className="day-info-left">
                                        <input
                                            type="text"
                                            value={currentDay.title}
                                            onChange={(e) => {
                                                const nextTitle = e.target.value;
                                                setDetails((prev) =>
                                                    prev.map((d, idx) =>
                                                        idx === safeActiveIdx
                                                            ? { ...d, title: nextTitle }
                                                            : d
                                                    )
                                                );
                                            }}
                                            className="day-title-input"
                                            placeholder={
                                                currentIsRest
                                                    ? `${t('workout.sessionLabel', { val: safeActiveIdx + 1 })} (${t('workout.dayTypeRestLabel')})`
                                                    : `${t('workout.sessionLabel', { val: safeActiveIdx + 1 })} (${t('workout.sessionTitlePlaceholder')})`
                                            }
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        className={`btn-toggle-rest ${currentIsRest ? 'is-rest' : ''}`}
                                        onClick={() => handleToggleRestDay(safeActiveIdx)}
                                    >
                                        {currentIsRest
                                            ? t('workout.restStatusBtnActive')
                                            : t('workout.restStatusBtnInactive')}
                                    </button>
                                </div>

                                {!currentIsRest ? (
                                    <div className="day-exercises-container">
                                        <div className="ex-list">
                                            {currentDay.exercises.length === 0 ? (
                                                <div className="empty-ex-state">
                                                    <Dumbbell size={28} className="text-muted" />
                                                    <p>{t('workout.noExercisesYet')}</p>
                                                </div>
                                            ) : (
                                                currentDay.exercises.map((ex, exIdx) => (
                                                    <div key={ex.localKey || exIdx} className="ex-item-card">
                                                        <div className="ex-num">{exIdx + 1}</div>
                                                        <div className="ex-info-col">
                                                            <span className="ex-name">
                                                                {language === 'vi' ? (ex.nameVi || ex.name) : ex.name}
                                                            </span>
                                                            <span className="ex-muscle-sub">
                                                                {t(`muscles.${ex.targetMuscle}`) || ex.targetMuscle}
                                                            </span>
                                                        </div>

                                                        <div className="ex-controls-group">
                                                            <div className="ex-stepper-field">
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            sets: Math.max(1, (ex.sets || 1) - 1)
                                                                        })
                                                                    }
                                                                    disabled={(ex.sets || 1) <= 1}
                                                                    aria-label="Decrease sets"
                                                                >
                                                                    <Minus size={12} aria-hidden="true" />
                                                                </button>
                                                                <input
                                                                    id={`modal-sets-${ex.localKey}`}
                                                                    type="number"
                                                                    className="ex-step-input"
                                                                    min={1}
                                                                    max={20}
                                                                    value={ex.sets}
                                                                    onChange={(e) => {
                                                                        const val = Math.min(
                                                                            20,
                                                                            Math.max(1, Number(e.target.value) || 1)
                                                                        );
                                                                        handleUpdateExercise(ex.localKey, { sets: val });
                                                                    }}
                                                                    aria-label={t('workout.setsUnit')}
                                                                />
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            sets: Math.min(20, (ex.sets || 1) + 1)
                                                                        })
                                                                    }
                                                                    disabled={(ex.sets || 1) >= 20}
                                                                    aria-label="Increase sets"
                                                                >
                                                                    <Plus size={12} aria-hidden="true" />
                                                                </button>
                                                                <label
                                                                    htmlFor={`modal-sets-${ex.localKey}`}
                                                                    className="ex-step-unit"
                                                                >
                                                                    {t('workout.setsUnit')}
                                                                </label>
                                                            </div>

                                                            <div className="ex-stepper-field ex-stepper-reps">
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            reps: stepRepsValue(ex.reps, -1)
                                                                        })
                                                                    }
                                                                    aria-label="Decrease reps"
                                                                >
                                                                    <Minus size={12} aria-hidden="true" />
                                                                </button>
                                                                <input
                                                                    id={`modal-reps-${ex.localKey}`}
                                                                    type="text"
                                                                    inputMode="numeric"
                                                                    className="ex-step-input ex-step-input-reps"
                                                                    value={ex.reps}
                                                                    onChange={(e) =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            reps: e.target.value
                                                                        })
                                                                    }
                                                                    aria-label={t('workout.repsUnit')}
                                                                />
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            reps: stepRepsValue(ex.reps, 1)
                                                                        })
                                                                    }
                                                                    aria-label="Increase reps"
                                                                >
                                                                    <Plus size={12} aria-hidden="true" />
                                                                </button>
                                                                <label
                                                                    htmlFor={`modal-reps-${ex.localKey}`}
                                                                    className="ex-step-unit"
                                                                >
                                                                    {t('workout.repsUnit')}
                                                                </label>
                                                            </div>

                                                            <label className="ex-stepper-field ex-stepper-weight">
                                                                <input
                                                                    id={`modal-weight-${ex.localKey}`}
                                                                    type="number"
                                                                    className="ex-step-input ex-step-input-weight"
                                                                    min={0}
                                                                    max={500}
                                                                    step="any"
                                                                    value={ex.weightKg ?? 0}
                                                                    onChange={(e) => {
                                                                        const val = Math.max(0, Number(e.target.value) || 0);
                                                                        handleUpdateExercise(ex.localKey, { weightKg: val });
                                                                    }}
                                                                    aria-label={t('workout.kgUnit')}
                                                                />
                                                                <span className="ex-step-unit">
                                                                    {t('workout.kgUnit')}
                                                                </span>
                                                            </label>

                                                            <div className="ex-stepper-field ex-stepper-rest">
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            restSeconds: Math.max(
                                                                                0,
                                                                                (ex.restSeconds ?? DEFAULT_REST_SECONDS) - 15
                                                                            )
                                                                        })
                                                                    }
                                                                    disabled={(ex.restSeconds ?? DEFAULT_REST_SECONDS) <= 0}
                                                                    aria-label="Decrease rest seconds"
                                                                >
                                                                    <Minus size={12} aria-hidden="true" />
                                                                </button>
                                                                <input
                                                                    id={`modal-rest-${ex.localKey}`}
                                                                    type="number"
                                                                    className="ex-step-input ex-step-input-rest"
                                                                    min={0}
                                                                    max={600}
                                                                    step={15}
                                                                    value={ex.restSeconds ?? DEFAULT_REST_SECONDS}
                                                                    onChange={(e) => {
                                                                        const raw = Number(e.target.value);
                                                                        const val = Number.isNaN(raw)
                                                                            ? DEFAULT_REST_SECONDS
                                                                            : Math.min(600, Math.max(0, Math.round(raw)));
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            restSeconds: val
                                                                        });
                                                                    }}
                                                                    aria-label={t('workout.restTimeLabel')}
                                                                />
                                                                <button
                                                                    type="button"
                                                                    className="btn-ex-step"
                                                                    onClick={() =>
                                                                        handleUpdateExercise(ex.localKey, {
                                                                            restSeconds: Math.min(
                                                                                600,
                                                                                (ex.restSeconds ?? DEFAULT_REST_SECONDS) + 15
                                                                            )
                                                                        })
                                                                    }
                                                                    disabled={(ex.restSeconds ?? DEFAULT_REST_SECONDS) >= 600}
                                                                    aria-label="Increase rest seconds"
                                                                >
                                                                    <Plus size={12} aria-hidden="true" />
                                                                </button>
                                                                <label
                                                                    htmlFor={`modal-rest-${ex.localKey}`}
                                                                    className="ex-step-unit ex-step-unit-rest"
                                                                    title={t('workout.restTimeLabel')}
                                                                >
                                                                    <Timer size={11} aria-hidden="true" />
                                                                    <span>{t('workout.restUnit')}</span>
                                                                </label>
                                                            </div>
                                                        </div>

                                                        <button
                                                            type="button"
                                                            className="btn-del-ex"
                                                            onClick={() => handleRemoveExercise(ex.localKey)}
                                                            title={t('workout.removeExercise')}
                                                            aria-label={t('workout.removeExercise')}
                                                        >
                                                            <Trash2 size={16} aria-hidden="true" />
                                                        </button>
                                                    </div>
                                                ))
                                            )}
                                        </div>

                                        {!showAddEx ? (
                                            <button
                                                type="button"
                                                className="btn-open-add-ex"
                                                onClick={() => {
                                                    setExerciseSearch('');
                                                    setShowAddEx(true);
                                                }}
                                            >
                                                <Plus size={16} />
                                                <span>{t('workout.addExerciseToThisDay')}</span>
                                            </button>
                                        ) : (
                                            <div className="add-ex-picker-box">
                                                <div className="add-ex-picker-header">
                                                    <span>{t('workout.selectExerciseLabel')}</span>
                                                    <button
                                                        type="button"
                                                        className="btn-close-picker"
                                                        onClick={() => setShowAddEx(false)}
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>

                                                <div className="modal-ex-search-wrap">
                                                    <Search size={14} className="text-muted" />
                                                    <input
                                                        type="text"
                                                        value={exerciseSearch}
                                                        onChange={(e) => setExerciseSearch(e.target.value)}
                                                        placeholder={t('workout.filterExercisesPlaceholder')}
                                                        autoFocus
                                                    />
                                                </div>

                                                <div className="ex-quick-scroll-list">
                                                    {filteredExercises.map((libEx) => (
                                                        <div
                                                            key={libEx.dbId ?? libEx.id}
                                                            className="lib-ex-row"
                                                            onClick={() => handleAddExercise(libEx)}
                                                        >
                                                            <div className="lib-ex-info">
                                                                <span className="lib-ex-name">
                                                                    {language === 'vi' ? libEx.nameVi : libEx.name}
                                                                </span>
                                                                <span className="lib-ex-muscle">
                                                                    {t(`muscles.${libEx.targetMuscle}`) || libEx.targetMuscle} • {libEx.category}
                                                                </span>
                                                            </div>
                                                            <Plus size={16} className="text-primary" />
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="rest-day-message">
                                        <span>{t('workout.restRecoveryMsg')}</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer Modal */}
                <div className="new-plan-modal-footer">
                    {isEditing && (
                        <div className="modal-footer-secondary-actions">
                            {confirmingDelete ? (
                                <div
                                    className="modal-delete-confirm-bar"
                                    role="group"
                                    aria-label={t('workout.deletePlanTitle')}
                                >
                                    <span className="modal-delete-confirm-text">
                                        {t('workout.confirmDeletePrompt')}
                                    </span>
                                    <button
                                        type="button"
                                        className="btn-modal-confirm-delete"
                                        onClick={handleConfirmDeletePlan}
                                        disabled={isSubmitting}
                                    >
                                        <Check size={14} strokeWidth={2.75} aria-hidden="true" />
                                        <span>{t('workout.confirmYes')}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-modal-cancel-delete"
                                        onClick={() => setConfirmingDelete(false)}
                                        disabled={isSubmitting}
                                    >
                                        <X size={14} strokeWidth={2.5} aria-hidden="true" />
                                        <span>{t('workout.confirmNo')}</span>
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        className="btn-modal-secondary-action"
                                        onClick={handleDuplicatePlan}
                                        disabled={isSubmitting}
                                        title={t('workout.duplicatePlanTitle')}
                                        aria-label={t('workout.duplicatePlanTitle')}
                                    >
                                        <Copy size={15} aria-hidden="true" />
                                        <span>{t('workout.duplicatePlanTitle')}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-modal-danger-action"
                                        onClick={() => setConfirmingDelete(true)}
                                        disabled={isSubmitting}
                                        title={t('workout.deletePlanTitle')}
                                        aria-label={t('workout.deletePlanTitle')}
                                    >
                                        <Trash2 size={15} aria-hidden="true" />
                                        <span>{t('workout.deletePlanTitle')}</span>
                                    </button>
                                </>
                            )}
                        </div>
                    )}

                    <div className="modal-footer-primary-actions">
                        <button
                            type="button"
                            className="btn-modal-cancel"
                            onClick={onClose}
                            disabled={isSubmitting}
                        >
                            {t('common.cancel')}
                        </button>

                        <button
                            type="button"
                            className="btn-modal-apply"
                            onClick={handleSavePlan}
                            disabled={isSubmitting}
                        >
                            <Check size={18} aria-hidden="true" />
                            <span>{isEditing ? t('workout.savePlanChangesBtn') : t('workout.applyPlanBtn')}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
