/**
 * Thẻ hiển thị một kế hoạch tập luyện trong thanh bên trái.
 * - Đầu vào: Dữ liệu `routine`, trạng thái active/viewing, tiến độ chu kỳ và các callback thao tác.
 * - Đầu ra: Card `.plan-card` gồm tên kế hoạch, nút chỉnh sửa, hàng mini pills và nút kích hoạt.
 */
import React from 'react';
import { Pencil } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import type { PlanCycleProgress, WorkoutRoutine } from '../../../../../types/workout';
import { PlanMiniDayPills } from './PlanMiniDayPills';

interface PlanCardProps {
    routine: WorkoutRoutine;
    isActive: boolean;
    isViewing: boolean;
    selectedPlanDayIndex: number;
    routineProgress: PlanCycleProgress | null;
    onPreview: (routine: WorkoutRoutine) => void;
    onEdit: (routine: WorkoutRoutine) => void;
    onRequestActivate: (routine: WorkoutRoutine) => void;
    onSelectPill: (routine: WorkoutRoutine, dayIndex: number) => void;
}

export const PlanCard: React.FC<PlanCardProps> = ({
    routine,
    isActive,
    isViewing,
    selectedPlanDayIndex,
    routineProgress,
    onPreview,
    onEdit,
    onRequestActivate,
    onSelectPill
}) => {
    const { t } = useLanguage();
    const routineTotalDays = (routine.schedule || []).length || routine.daysPerWeek || 7;

    return (
        <div
            role="button"
            tabIndex={0}
            aria-pressed={isViewing}
            className={`plan-card ${isActive ? 'active-plan' : ''} ${!isActive && isViewing ? 'viewing-plan' : ''}`}
            onClick={() => onPreview(routine)}
            onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onPreview(routine);
                }
            }}
        >
            <div className="plan-card-top">
                <div className="plan-card-info">
                    <h3 className="plan-name" title={routine.name}>
                        {routine.name}
                    </h3>
                    <div className="plan-meta-inline">
                        <span>{t('workout.daysPerWeek', { val: routineTotalDays })}</span>
                    </div>
                </div>

                <div className="plan-card-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                        type="button"
                        className="btn-plan-action"
                        onClick={() => onEdit(routine)}
                        title={t('workout.editPlanTitle')}
                        aria-label={`${t('workout.editPlanTitle')}: ${routine.name}`}
                    >
                        <Pencil size={13} aria-hidden="true" />
                    </button>
                </div>
            </div>

            <PlanMiniDayPills
                routine={routine}
                isActive={isActive}
                isViewing={isViewing}
                selectedPlanDayIndex={selectedPlanDayIndex}
                routineProgress={routineProgress}
                onSelectPill={onSelectPill}
            />

            <div className="plan-card-footer" onClick={(e) => e.stopPropagation()}>
                <button
                    type="button"
                    className={`btn-plan-activate ${isActive ? 'is-active' : ''}`}
                    onClick={() => onRequestActivate(routine)}
                    disabled={isActive}
                    title={
                        isActive
                            ? t('workout.activePlanTooltip')
                            : t('workout.activatePlanTitle')
                    }
                    aria-label={`${
                        isActive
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
};
