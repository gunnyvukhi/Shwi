/**
 * Thành phần điều phối gốc của bảng lập kế hoạch tập luyện theo tuần (`ModernWorkoutPlanner`).
 * - Đầu vào: Không có (đọc và đồng bộ state tập luyện trực tiếp qua `useWorkoutStore`).
 * - Đầu ra: Khung giao diện hoàn chỉnh kết nối sidebar kế hoạch, lịch tuần 7 ngày, chi tiết ngày và modal xác nhận.
 */
import React from 'react';
import { useLanguage } from '../../../../context/LanguageContext';
import { ActivatePlanModal } from './components/ActivatePlanModal';
import { DayDetailCard } from './components/DayDetailCard';
import { PlanSummaryCard } from './components/PlanSummaryCard';
import { PlansSidebar } from './components/PlansSidebar';
import { WeeklyScheduleGrid } from './components/WeeklyScheduleGrid';
import { useWorkoutPlannerState } from './hooks/useWorkoutPlannerState';
import './WorkoutPlanner.css';

export const ModernWorkoutPlanner: React.FC = () => {
    const { t } = useLanguage();
    useWorkoutPlannerState({ syncLabel: true });

    return (
        <div className="modern-workout-planner-wrapper">
            <div className="planner-top-header">
                <div className="planner-header-left">
                    <h1 className="planner-main-title">
                        <span className="title-white">{t('workout.plannerTitle')}</span>{' '}
                        <span className="title-cyan">{t('workout.plannerHighlight')}</span>
                    </h1>
                </div>
            </div>

            <div className="planner-main-grid">
                <PlansSidebar />

                <div className="planner-right-content">
                    <PlanSummaryCard />
                    <WeeklyScheduleGrid />
                    <DayDetailCard />
                </div>
            </div>

            <ActivatePlanModal />
        </div>
    );
};
