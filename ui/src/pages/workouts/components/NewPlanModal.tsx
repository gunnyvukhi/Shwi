import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewPlanModal.css';
import type {
    ExerciseItem,
    PlanDetailDraft,
    PlanDetailExDraft,
    WorkoutDayType,
    WorkoutPlanUpsertPayload,
    WorkoutRoutine
} from '../../../types/workout';
import { useLanguage } from '../../../context/LanguageContext';
import { ExercisePickerSkeleton } from '../../../components/ui/skeleton/PageSkeletons';
import { workoutService } from '../../../services/workoutService';
import { useWorkoutStore } from '../../../store/useWorkoutStore';
import {
    DEFAULT_PLAN_DAYS,
    DEFAULT_REST_SECONDS,
    filterExerciseCatalog,
    getDayDisplayLabel,
    getTotalSets,
    hasCustomDayTitle,
    MAX_PLAN_DAYS,
    MIN_PLAN_DAYS,
    resolveCatalogExercise,
    stepRepsValue
} from '../../../utils/workoutUtils';
import {
    buildPlanUpsertPayload,
    createDetailsWithLength,
    normalizeEditingDetails
} from '../../../utils/workoutDataConverter';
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

/**
 * Hộp thoại tạo mới hoặc chỉnh sửa kế hoạch tập luyện, đọc trực tiếp trạng thái mở/kế hoạch từ `useWorkoutStore`.
 * - Input: Không có.
 * - Output: Giao diện hộp thoại hoặc `null` khi đang đóng.
 */
export const NewPlanModal: React.FC = () => {
    const isOpen = useWorkoutStore((s) => s.planModalOpen);
    const editingRoutine = useWorkoutStore((s) => s.editingRoutine);
    const exerciseCatalog = useWorkoutStore((s) => s.exerciseCatalog);
    const closePlanModal = useWorkoutStore((s) => s.closePlanModal);

    if (!isOpen) return null;
    return (
        <NewPlanModalContent
            key={editingRoutine?.id ?? 'new'}
            editingRoutine={editingRoutine}
            exerciseCatalog={exerciseCatalog}
            onClose={closePlanModal}
        />
    );
};

interface NewPlanModalContentProps {
    editingRoutine: WorkoutRoutine | null;
    exerciseCatalog: ExerciseItem[];
    onClose: () => void;
}

/**
 * Nội dung chi tiết của hộp thoại cấu hình số ngày tập, bài tập từng ngày và các thao tác lưu, nhân bản, xóa kế hoạch.
 * - Input: props chính gồm kế hoạch đang chỉnh sửa (hoặc `null`), danh mục bài tập và hàm đóng.
 * - Output: Giao diện hộp thoại chỉnh sửa lịch tập hoàn chỉnh.
 */
const NewPlanModalContent: React.FC<NewPlanModalContentProps> = ({
    editingRoutine,
    exerciseCatalog,
    onClose
}) => {
    const { t, language } = useLanguage();
    const hasLoadedExerciseCatalog = useWorkoutStore((s) => s.hasLoadedExerciseCatalog);

    const activeCatalog = useMemo(
        () =>
            exerciseCatalog.length > 0
                ? exerciseCatalog
                : workoutService.getExerciseLibrary(),
        [exerciseCatalog]
    );

    const initialDetails = useMemo(
        () =>
            editingRoutine
                ? normalizeEditingDetails(editingRoutine, activeCatalog)
                : createDetailsWithLength(DEFAULT_PLAN_DAYS),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );

    const [planName, setPlanName] = useState(() =>
        editingRoutine ? editingRoutine.name : t('workout.defaultCustomPlanName')
    );
    const [details, setDetails] = useState<PlanDetailDraft[]>(initialDetails);
    const [activeDayIdx, setActiveDayIdx] = useState<number>(() => {
        if (!editingRoutine) return 0;
        const firstActive = initialDetails.findIndex((d) => d.dayType !== 'REST');
        return firstActive >= 0 ? firstActive : 0;
    });
    const [showAddEx, setShowAddEx] = useState(false);
    const [exerciseSearch, setExerciseSearch] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    const errorBannerRef = useRef<HTMLDivElement>(null);

    const isEditing = Boolean(editingRoutine);

    useEffect(() => {
        if (formError) {
            errorBannerRef.current?.focus();
        }
    }, [formError]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    const filteredExercises = useMemo(
        () =>
            filterExerciseCatalog(
                activeCatalog,
                exerciseSearch,
                (muscle) => t(`muscles.${muscle}`),
                { includeCategory: false }
            ),
        [activeCatalog, exerciseSearch, t]
    );

    const safeActiveIdx = Math.min(activeDayIdx, Math.max(0, details.length - 1));
    const currentDay = details[safeActiveIdx] || details[0];
    const currentIsRest = currentDay?.dayType === 'REST';

    /**
     * Tăng hoặc giảm số ngày trong bản nháp kế hoạch, giới hạn trong khoảng cho phép và cập nhật ngày đang chọn.
     * - Input: `delta` (số ngày thay đổi, âm hoặc dương).
     * - Output: Không trả về.
     */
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

    /**
     * Chuyển đổi trạng thái ngày đang chọn giữa ngày nghỉ (`REST`) và ngày tập (`WORKOUT`).
     * - Input: `dayIdx` (chỉ số của ngày trong danh sách).
     * - Output: Không trả về.
     */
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

    /**
     * Thêm một bài tập mới từ danh mục mẫu vào cuối buổi tập đang chọn và đóng khung tìm kiếm.
     * - Input: `exerciseTemplate` (mẫu bài tập được chọn).
     * - Output: Không trả về.
     */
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

    /**
     * Xóa bài tập khỏi buổi đang chọn và đánh lại số thứ tự các bài tập còn lại.
     * - Input: `localKey` (khóa tạm nhận diện bài tập cần xóa).
     * - Output: Không trả về.
     */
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

    /**
     * Cập nhật các thông số (`sets`, `reps`, `weightKg`, `restSeconds`) của một bài tập trong buổi đang chọn.
     * - Input: `localKey` (khóa tạm của bài tập) và `patch` (đối tượng chứa các trường cần sửa).
     * - Output: Không trả về.
     */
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

    /**
     * Chuẩn hóa bản nháp kế hoạch thành dữ liệu gửi lên để lưu, tự khớp bài tập với danh mục và giới hạn các chỉ số hợp lệ.
     * - Input: Không có (lấy từ state hiện tại và `activeCatalog`).
     * - Output: Đối tượng `WorkoutPlanUpsertPayload` sẵn sàng gửi lên API.
     */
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
                                  const matched = resolveCatalogExercise(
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

    /**
     * Kiểm tra điều kiện tối thiểu một ngày tập, cập nhật lạc quan ngay vào store/storage rồi đóng hộp thoại.
     */
    const handleSavePlan = () => {
        const activeDaysCount = details.filter((d) => d.dayType !== 'REST').length;
        if (activeDaysCount === 0) {
            setFormError(t('workout.minOneWorkoutDayError'));
            return;
        }

        const payload = buildPayloadForSubmit();
        const store = useWorkoutStore.getState();
        setFormError(null);

        if (editingRoutine) {
            store.updatePlanOptimistic(editingRoutine, payload, {
                success: t('workout.toastPlanUpdated', { name: payload.name }),
                error: t('workout.toastActionError')
            });
        } else {
            store.createPlanOptimistic(payload, {
                success: t('workout.toastPlanCreated', { name: payload.name }),
                error: t('workout.toastActionError')
            }, { activate: false });
        }
        onClose();
    };

    /**
     * Nhân bản kế hoạch đang chỉnh sửa theo chế độ lạc quan rồi đóng hộp thoại ngay.
     */
    const handleDuplicatePlan = () => {
        if (!editingRoutine) return;
        setFormError(null);
        useWorkoutStore.getState().duplicatePlanOptimistic(
            editingRoutine,
            t('workout.copySuffix'),
            {
                success: t('workout.toastPlanDuplicated', { name: editingRoutine.name }),
                error: t('workout.toastActionError')
            }
        );
        onClose();
    };

    /**
     * Xóa kế hoạch đang chỉnh sửa theo chế độ lạc quan rồi đóng hộp thoại ngay.
     */
    const handleConfirmDeletePlan = () => {
        if (!editingRoutine) return;
        setFormError(null);
        useWorkoutStore.getState().deletePlanOptimistic(editingRoutine, {
            success: t('workout.toastPlanDeleted', { name: editingRoutine.name }),
            error: t('workout.toastActionError')
        });
        onClose();
    };

    return (
        <div className="new-plan-modal-overlay" onClick={onClose}>
            <div
                className="new-plan-modal-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="new-plan-modal-title"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Phần đầu hộp thoại */}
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
                        aria-label={t('common.cancel')}
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>

                {/* Phần nội dung hộp thoại */}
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

                        {/* Thanh chọn từng buổi tập linh hoạt */}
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
                                                : t('workout.setsShort', { val: getTotalSets(day.exercises) })}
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
                                                        aria-label={t('common.cancel')}
                                                        onClick={() => setShowAddEx(false)}
                                                    >
                                                        <X size={14} aria-hidden="true" />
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
                                                    {!hasLoadedExerciseCatalog && activeCatalog.length === 0 ? (
                                                        <ExercisePickerSkeleton />
                                                    ) : (
                                                        filteredExercises.map((libEx) => (
                                                            <button
                                                                key={libEx.dbId ?? libEx.id}
                                                                type="button"
                                                                className="lib-ex-row"
                                                                onClick={() => handleAddExercise(libEx)}
                                                            >
                                                                <span className="lib-ex-info">
                                                                    <span className="lib-ex-name">
                                                                        {language === 'vi' ? libEx.nameVi : libEx.name}
                                                                    </span>
                                                                    <span className="lib-ex-muscle">
                                                                        {t(`muscles.${libEx.targetMuscle}`) || libEx.targetMuscle} • {libEx.category}
                                                                    </span>
                                                                </span>
                                                                <Plus size={16} className="text-primary" aria-hidden="true" />
                                                            </button>
                                                        ))
                                                    )}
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

                {/* Phần chân hộp thoại */}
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
                                    >
                                        <Check size={14} strokeWidth={2.75} aria-hidden="true" />
                                        <span>{t('workout.confirmYes')}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-modal-cancel-delete"
                                        onClick={() => setConfirmingDelete(false)}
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
                        >
                            {t('common.cancel')}
                        </button>

                        <button
                            type="button"
                            className="btn-modal-apply"
                            onClick={handleSavePlan}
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
