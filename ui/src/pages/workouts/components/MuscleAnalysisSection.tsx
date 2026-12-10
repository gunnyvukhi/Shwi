import React, { useEffect, useRef, useState } from 'react';
import './MuscleAnalysisSection.css';
import { MuscleHeatmapBody } from './MuscleHeatmapBody';
import type { MuscleKey, MuscleStatusData, RoutineExercise, WeeklyScheduleDay } from '../../../types/workout';
import { useLanguage } from '../../../context/LanguageContext';
import { getExerciseById } from '../../../data/exercisesData';
import { AlertTriangle, Plus, CheckCircle2, Target, Award, ArrowRight } from 'lucide-react';
import { getDayDisplayLabel, hasCustomDayTitle, workoutService } from '../../../services/workoutService';

interface MuscleAnalysisSectionProps {
    muscleDataList: MuscleStatusData[];
    schedule: WeeklyScheduleDay[];
    onUpdateSchedule: (newSchedule: WeeklyScheduleDay[]) => void;
    onRefreshAnalysis: () => void;
}

export const MuscleAnalysisSection: React.FC<MuscleAnalysisSectionProps> = ({
    muscleDataList,
    schedule,
    onUpdateSchedule
}) => {
    const { t, language } = useLanguage();
    const [selectedMuscleKey, setSelectedMuscleKey] = useState<MuscleKey>('chest');
    const [bodyView, setBodyView] = useState<'front' | 'back'>('front');
    const [addToDayModalOpen, setAddToDayModalOpen] = useState(false);
    const [exerciseToAdd, setExerciseToAdd] = useState<{ id: string; name: string; nameVi: string; muscle: MuscleKey } | null>(null);
    const [selectedTargetDay, setSelectedTargetDay] = useState<number>(0);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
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

    const defaultFallbackMuscle: MuscleStatusData = {
        key: 'chest',
        name: 'Ngực',
        nameVi: 'Ngực',
        intensity: 2,
        strength: 2,
        size: 2,
        recoveryStatus: 'ready',
        weeklySets: 0,
        isWeakPoint: false,
        weaknessScore: 0,
        weaknessReasonVi: '',
        weaknessReasonEn: '',
        recommendationVi: '',
        recommendationEn: '',
        recommendedExerciseIds: []
    };

    const selectedMuscle =
        (muscleDataList || []).find((m) => m?.key === selectedMuscleKey) ||
        (muscleDataList && muscleDataList[0]) ||
        defaultFallbackMuscle;
    const weakMuscles = (muscleDataList || []).filter((m) => m?.isWeakPoint);

    const handleSelectMuscle = (key: MuscleKey) => {
        setSelectedMuscleKey(key);
        const backOnlyMuscles: MuscleKey[] = ['rearShoulder', 'back', 'triceps', 'lowerBack', 'glutes', 'hamstrings'];
        if (backOnlyMuscles.includes(key)) {
            setBodyView('back');
        } else if (['chest', 'frontShoulder', 'abs', 'biceps', 'quads'].includes(key)) {
            setBodyView('front');
        }
    };

    const handleOpenAddToDay = (exerciseId: string, muscleKey: MuscleKey) => {
        const ex = getExerciseById(exerciseId);
        if (!ex) return;
        setExerciseToAdd({
            id: ex.id,
            name: ex.name,
            nameVi: ex.nameVi,
            muscle: muscleKey
        });
        setAddToDayModalOpen(true);
    };

    const handleConfirmAddExercise = () => {
        if (!exerciseToAdd) return;
        const exInfo = getExerciseById(exerciseToAdd.id);
        const newRoutineExercise: RoutineExercise = {
            id: `ex-add-${Date.now()}`,
            exerciseId: exerciseToAdd.id,
            name: exerciseToAdd.name,
            nameVi: exerciseToAdd.nameVi,
            targetMuscle: exerciseToAdd.muscle,
            sets: exInfo?.defaultSets || 3,
            reps: exInfo?.defaultReps || '10-12',
            weightKg: 20,
            restSeconds: 60,
            notes: `Added from weak-point focus (${exerciseToAdd.name})`
        };

        const updated = workoutService.addExerciseToDay(selectedTargetDay, newRoutineExercise, 0);
        onUpdateSchedule(updated);
        setAddToDayModalOpen(false);
        const targetDay =
            updated.find((d) => d.dayOfWeek === selectedTargetDay) ||
            schedule.find((d) => d.dayOfWeek === selectedTargetDay) ||
            {};
        const dayLabel = getDayDisplayLabel(
            targetDay,
            t('workout.sessionLabel', { val: selectedTargetDay + 1 })
        );
        const exDisplayName = language === 'vi' ? exerciseToAdd.nameVi : exerciseToAdd.name;
        showToast(t('workout.addedExerciseToast', { name: exDisplayName, day: dayLabel }));
    };

    const handleQuickMetricChange = (
        muscleKey: MuscleKey,
        field: 'strength' | 'intensity' | 'size',
        value: number
    ) => {
        workoutService.updateMuscleMetric(muscleKey, { [field]: value });
        onUpdateSchedule(workoutService.getWeeklySchedule(0));
    };

    return (
        <div className="muscle-analysis-wrapper">
            {toastMessage && (
                <div className="workout-toast">
                    <CheckCircle2 size={18} />
                    <span>{toastMessage}</span>
                </div>
            )}

            {/* Banner Cảnh Báo Nhóm Cơ Yếu */}
            <div className="weak-points-banner card-panel">
                <div className="banner-header">
                    <div className="banner-title-wrap">
                        <div className="alert-badge">
                            <AlertTriangle size={20} className="text-warning" />
                        </div>
                        <div>
                            <h2 className="banner-title">
                                {t('workout.weakPointsTitle')}
                            </h2>
                            <p className="banner-subtitle">
                                {t('workout.weakPointsSubtitle', { count: weakMuscles.length })}
                            </p>
                        </div>
                    </div>
                </div>

                {weakMuscles.length > 0 ? (
                    <div className="weak-muscles-grid">
                        {weakMuscles.slice(0, 4).map((m) => {
                            const translatedName = t(`muscles.${m.key}`) || m.nameVi;
                            const topEx = m.recommendedExerciseIds[0] ? getExerciseById(m.recommendedExerciseIds[0]) : null;

                            return (
                                <div
                                    key={m.key}
                                    className={`weak-muscle-card ${selectedMuscleKey === m.key ? 'active-weak-card' : ''}`}
                                    onClick={() => handleSelectMuscle(m.key)}
                                >
                                    <div className="weak-card-top">
                                        <span className="weak-name">{translatedName}</span>
                                        <span className="weak-pill">
                                            {m.weeklySets === 0
                                                ? t('workout.zeroSetsWeek')
                                                : t('workout.weakSetsCount', { count: m.weeklySets })}
                                        </span>
                                    </div>
                                    <p className="weak-reason">
                                        {language === 'vi' ? m.weaknessReasonVi : m.weaknessReasonEn}
                                    </p>
                                    {topEx && (
                                        <div className="weak-action-row">
                                            <div className="suggested-ex-info">
                                                <Target size={14} className="text-primary" />
                                                <span className="suggested-name">
                                                    {language === 'vi' ? topEx.nameVi : topEx.name}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                className="btn-add-weak-ex"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleOpenAddToDay(topEx.id, m.key);
                                                }}
                                                title={t('workout.addToScheduleTitle')}
                                            >
                                                <Plus size={14} />
                                                <span>{t('workout.addSetBtn')}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="balanced-celebration">
                        <Award size={28} className="text-success" />
                        <div>
                            <h4>{t('workout.balancedTitle')}</h4>
                            <p>{t('workout.balancedSubtitle')}</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Bố cục chính */}
            <div className="muscle-main-grid">
                {/* Cột Trái: Mô Hình Cơ Thể */}
                <div className="card-panel heatmap-panel">
                    <div className="panel-header-simple">
                        <h3 className="panel-title-text">
                            {t('workout.heatmapTitle')}
                        </h3>
                        <span className="click-tip-badge">
                            {t('workout.heatmapTip')}
                        </span>
                    </div>

                    <MuscleHeatmapBody
                        muscleDataList={muscleDataList}
                        selectedMuscleKey={selectedMuscleKey}
                        onSelectMuscle={handleSelectMuscle}
                        view={bodyView}
                        onChangeView={setBodyView}
                    />
                </div>

                {/* Cột Phải: Đánh Giá Chi Tiết Nhóm Cơ */}
                <div className="card-panel muscle-detail-panel">
                    <div className="detail-top-banner">
                        <div className="muscle-title-group">
                            <span className="badge-tag">
                                {selectedMuscle.isWeakPoint ? (
                                    <span className="tag-weak">⚠️ {t('workout.tagNeedsFocus')}</span>
                                ) : selectedMuscle.weeklySets >= 8 ? (
                                    <span className="tag-optimal">✓ {t('workout.tagOptimal')}</span>
                                ) : (
                                    <span className="tag-active">● {t('workout.tagActive')}</span>
                                )}
                            </span>
                            <h2 className="detail-muscle-name">
                                {t(`muscles.${selectedMuscle.key}`) || selectedMuscle.nameVi}
                            </h2>
                        </div>
                        <div className="weekly-sets-stat">
                            <span className="stat-num">{selectedMuscle.weeklySets}</span>
                            <span className="stat-unit">{t('workout.setsPerWeek')}</span>
                        </div>
                    </div>

                    {/* Chỉ số đánh giá Strength, Size, Intensity */}
                    <div className="metric-bars-wrap">
                        <div className="metric-item">
                            <div className="metric-label-row">
                                <span className="metric-title">{t('workout.strengthLabel')}</span>
                                <span className="metric-val-text">
                                    {selectedMuscle.strength === 1
                                        ? t('workout.strengthPoor')
                                        : selectedMuscle.strength === 2
                                        ? t('workout.strengthGood')
                                        : t('workout.strengthExcellent')}
                                </span>
                            </div>
                            <div className="metric-selector">
                                {[1, 2, 3].map((val) => (
                                    <button
                                        key={val}
                                        type="button"
                                        className={`metric-btn ${selectedMuscle.strength === val ? 'active' : ''}`}
                                        onClick={() => handleQuickMetricChange(selectedMuscle.key, 'strength', val)}
                                    >
                                        {val}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="metric-item">
                            <div className="metric-label-row">
                                <span className="metric-title">{t('workout.sizeLabel')}</span>
                                <span className="metric-val-text">
                                    {selectedMuscle.size === 1
                                        ? t('workout.sizeSmall')
                                        : selectedMuscle.size === 2
                                        ? t('workout.sizeMedium')
                                        : t('workout.sizeLarge')}
                                </span>
                            </div>
                            <div className="metric-selector">
                                {[1, 2, 3].map((val) => (
                                    <button
                                        key={val}
                                        type="button"
                                        className={`metric-btn ${selectedMuscle.size === val ? 'active' : ''}`}
                                        onClick={() => handleQuickMetricChange(selectedMuscle.key, 'size', val)}
                                    >
                                        {val}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="metric-item">
                            <div className="metric-label-row">
                                <span className="metric-title">{t('workout.intensityLabel')}</span>
                                <span className="metric-val-text">
                                    {selectedMuscle.intensity === 1
                                        ? t('workout.intensityLow')
                                        : selectedMuscle.intensity === 2
                                        ? t('workout.intensityMedium')
                                        : t('workout.intensityHigh')}
                                </span>
                            </div>
                            <div className="metric-selector">
                                {[1, 2, 3].map((val) => (
                                    <button
                                        key={val}
                                        type="button"
                                        className={`metric-btn ${selectedMuscle.intensity === val ? 'active' : ''}`}
                                        onClick={() => handleQuickMetricChange(selectedMuscle.key, 'intensity', val)}
                                    >
                                        {val}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Lời khuyên HLV */}
                    <div className="coach-advice-box">
                        <h4 className="advice-title">
                            💡 {t('workout.coachRecommendationTitle')}
                        </h4>
                        <p className="advice-desc">
                            {language === 'vi' ? selectedMuscle.recommendationVi : selectedMuscle.recommendationEn}
                        </p>
                    </div>

                    {/* Danh sách bài tập tối ưu nhất */}
                    <div className="recommended-exercises-block">
                        <h4 className="rec-title">
                            {t('workout.bestTargetExercisesTitle')}
                        </h4>

                        <div className="rec-list">
                            {selectedMuscle.recommendedExerciseIds.map((exId) => {
                                const exercise = getExerciseById(exId);
                                if (!exercise) return null;

                                return (
                                    <div key={exercise.id} className="rec-exercise-card">
                                        <div className="rec-card-body">
                                            <div className="rec-card-header">
                                                <span className="rec-name">
                                                    {language === 'vi' ? exercise.nameVi : exercise.name}
                                                </span>
                                                <span className="rec-badge">{exercise.category}</span>
                                            </div>
                                            <p className="rec-benefits">
                                                {language === 'vi' ? exercise.weakPointBenefitsVi : exercise.weakPointBenefitsEn}
                                            </p>
                                            <div className="rec-meta">
                                                <span>
                                                    🎯 {exercise.defaultSets} {t('workout.setsUnit')} × {exercise.defaultReps} {t('workout.repsUnit')}
                                                </span>
                                                <span>⚙️ {exercise.equipment}</span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn-add-to-plan"
                                            onClick={() => handleOpenAddToDay(exercise.id, selectedMuscle.key)}
                                            title={t('workout.addToScheduleTitle')}
                                        >
                                            <Plus size={16} />
                                            <span>{t('workout.addToPlanBtn')}</span>
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>

            {/* Modal Chọn Ngày Đưa Bài Tập Vào Lịch Tập */}
            {addToDayModalOpen && exerciseToAdd && (
                <div className="modal-backdrop" onClick={() => setAddToDayModalOpen(false)}>
                    <div className="modal-content-card" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3>{t('workout.addToScheduleModalTitle')}</h3>
                            <button className="modal-close-btn" onClick={() => setAddToDayModalOpen(false)}>×</button>
                        </div>
                        <div className="modal-body">
                            <p className="modal-hint">
                                {t('workout.addToScheduleModalHint', {
                                    name: language === 'vi' ? exerciseToAdd.nameVi : exerciseToAdd.name
                                })}
                            </p>

                            <div className="days-selection-grid">
                                {schedule.map((day) => (
                                    <button
                                        key={day.dayOfWeek}
                                        type="button"
                                        className={`day-select-card ${selectedTargetDay === day.dayOfWeek ? 'selected' : ''}`}
                                        onClick={() => setSelectedTargetDay(day.dayOfWeek)}
                                    >
                                        <span className="day-select-label">
                                            {t('workout.sessionLabel', { val: (day.dayOfWeek ?? 0) + 1 })}
                                        </span>
                                        <span className="day-select-title">
                                            {hasCustomDayTitle(day)
                                                ? day.title
                                                : t(day.isRestDay ? 'workout.dayTypeRestLabel' : 'workout.dayTypeWorkoutLabel')}
                                        </span>
                                        <span className="day-select-count">
                                            {t('workout.exercisesCount', { val: day.exercises.length })}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button
                                type="button"
                                className="btn-cancel"
                                onClick={() => setAddToDayModalOpen(false)}
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                className="btn-confirm-primary"
                                onClick={handleConfirmAddExercise}
                            >
                                <ArrowRight size={16} />
                                <span>{t('workout.confirmAddBtn')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
