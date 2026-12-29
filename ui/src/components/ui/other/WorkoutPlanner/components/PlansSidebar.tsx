/**
 * Thanh bên trái hiển thị danh sách kế hoạch tập luyện cá nhân và các nút tạo/lưu kế hoạch.
 * - Đầu vào: Không có (đọc danh sách kế hoạch và thao tác từ `useWorkoutStore` và các hook Planner).
 * - Đầu ra: Khối `<aside className="planner-left-sidebar">` gồm skeleton, empty state hoặc list `PlanCard`.
 */
import React from 'react';
import { BookmarkPlus, Dumbbell, Plus } from 'lucide-react';
import { useLanguage } from '../../../../../context/LanguageContext';
import { useWorkoutStore } from '../../../../../store/useWorkoutStore';
import { WorkoutPlanCardsSkeleton } from '../../../../ui/skeleton/PageSkeletons';
import { usePlanActions } from '../hooks/usePlanActions';
import { useWorkoutPlannerState } from '../hooks/useWorkoutPlannerState';
import { PlanCard } from './PlanCard';

export const PlansSidebar: React.FC = () => {
    const { t } = useLanguage();
    const routines = useWorkoutStore((s) => s.routines);
    const activeRoutineId = useWorkoutStore((s) => s.activeRoutineId);
    const cycleProgressMap = useWorkoutStore((s) => s.cycleProgressMap);
    const isInitialLoading = useWorkoutStore((s) => s.isInitialLoading);
    const openEditPlanModal = useWorkoutStore((s) => s.openEditPlanModal);

    const {
        activeRoutine,
        resolvedViewingId,
        selectedPlanDayIndex,
        trainingDaysCount
    } = useWorkoutPlannerState();

    const {
        handleOpenNewPlanClick,
        handlePreviewPlan,
        handleRequestActivatePlan,
        handleSelectPlanPill,
        handleSaveWeekAsPlan
    } = usePlanActions();

    const showSaveWeekBtn = activeRoutine === null && trainingDaysCount > 0;
    const showAddPlanBtn = routines.length > 0;

    return (
        <aside className="planner-left-sidebar">
            <div className="sidebar-section-heading">
                <span className="sidebar-title">{t('workout.myPlans')}</span>
            </div>

            <div className="plans-stack">
                {isInitialLoading && routines.length === 0 ? (
                    <WorkoutPlanCardsSkeleton />
                ) : routines.length === 0 ? (
                    <button
                        type="button"
                        className="empty-plans-card"
                        onClick={handleOpenNewPlanClick}
                    >
                        <span className="empty-plans-icon">
                            <Dumbbell size={22} aria-hidden="true" />
                        </span>
                        <span className="empty-plans-title">{t('workout.noPlansTitle')}</span>
                        <span className="empty-plans-subtitle">{t('workout.noPlansSubtitle')}</span>
                        <span className="empty-plans-cta">
                            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                            <span>{t('workout.createFirstPlan')}</span>
                        </span>
                    </button>
                ) : (
                    routines.map((routine) => (
                        <PlanCard
                            key={routine.id}
                            routine={routine}
                            isActive={routine.id === activeRoutineId}
                            isViewing={routine.id === resolvedViewingId}
                            selectedPlanDayIndex={selectedPlanDayIndex}
                            routineProgress={cycleProgressMap[routine.id] || null}
                            onPreview={handlePreviewPlan}
                            onEdit={openEditPlanModal}
                            onRequestActivate={handleRequestActivatePlan}
                            onSelectPill={handleSelectPlanPill}
                        />
                    ))
                )}
            </div>

            {(showSaveWeekBtn || showAddPlanBtn) && (
                <div className="sidebar-footer-actions">
                    {showSaveWeekBtn && (
                        <button
                            type="button"
                            className="save-week-plan-btn"
                            onClick={() => {
                                void handleSaveWeekAsPlan();
                            }}
                        >
                            <BookmarkPlus size={15} aria-hidden="true" />
                            <span>{t('workout.saveWeekAsPlanBtn')}</span>
                        </button>
                    )}

                    {showAddPlanBtn && (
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
            )}
        </aside>
    );
};
