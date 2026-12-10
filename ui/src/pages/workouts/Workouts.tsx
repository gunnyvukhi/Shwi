import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './Workouts.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import { getThemeStyles } from '../../config/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useThemeStore } from '../../store/useThemeStore';
import { workoutService } from '../../services/workoutService';
import type {
    ExerciseItem,
    MuscleStatusData,
    PlanCycleProgress,
    WeeklyScheduleDay,
    WorkoutRoutine
} from '../../types/workout';
import { ModernWorkoutPlanner } from '../../components/ui/other/WorkoutPlanner/WorkoutPlanner';
import { NewPlanModal } from './components/NewPlanModal';
import { CheckCircle2 } from 'lucide-react';

interface WorkoutSnapshot {
    routines: WorkoutRoutine[];
    activeRoutineId: string | null;
    schedule: WeeklyScheduleDay[];
    cycleProgressMap: Record<string, PlanCycleProgress>;
    muscleDataList: MuscleStatusData[];
}

function loadWorkoutSnapshot(weekOffset: number = 0): WorkoutSnapshot {
    const routines = workoutService.getAllRoutines();
    const activeRoutineId = workoutService.getActiveRoutineId();
    const schedule = workoutService.getWeeklySchedule(weekOffset);
    const cycleProgressMap = workoutService.getAllCycleProgress();
    const muscleDataList = workoutService.getMuscleAnalysis(schedule);
    return { routines, activeRoutineId, schedule, cycleProgressMap, muscleDataList };
}

export default function Workouts() {
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const { t } = useLanguage();
    const location = useLocation();
    const navigate = useNavigate();

    const [weekOffset, setWeekOffset] = useState<number>(0);
    const weekOffsetRef = useRef<number>(0);
    const [snapshot, setSnapshot] = useState<WorkoutSnapshot>(() => loadWorkoutSnapshot(0));
    const [exerciseCatalog, setExerciseCatalog] = useState<ExerciseItem[]>(() =>
        workoutService.getExerciseLibrary()
    );
    const [newPlanModalOpen, setNewPlanModalOpen] = useState<boolean>(false);
    const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(null);
    const [modalToast, setModalToast] = useState<string | null>(null);
    const toastTimerRef = useRef<number | null>(null);

    const showToast = (msg: string) => {
        setModalToast(msg);
        if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
            setModalToast(null);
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
        const state = location.state as { sessionToast?: string } | null;
        if (state?.sessionToast) {
            showToast(state.sessionToast);
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.state, location.pathname, navigate]);

    useEffect(() => {
        let cancelled = false;
        const syncBackendWorkoutData = async () => {
            const [catalog] = await Promise.all([
                workoutService.fetchExercisesFromApi(),
                workoutService.fetchPlansFromApi(),
                workoutService.fetchWorkoutLogsFromApi()
            ]);
            if (!cancelled) {
                setExerciseCatalog(catalog);
                setSnapshot(loadWorkoutSnapshot(weekOffsetRef.current));
            }
        };
        void syncBackendWorkoutData();
        return () => {
            cancelled = true;
        };
    }, []);

    const refreshData = () => {
        setSnapshot(loadWorkoutSnapshot(weekOffsetRef.current));
    };

    const handleChangeWeekOffset = (nextOffset: number) => {
        weekOffsetRef.current = nextOffset;
        setWeekOffset(nextOffset);
        setSnapshot(loadWorkoutSnapshot(nextOffset));
    };

    const handlePlanApplied = (
        mode?: 'create' | 'edit' | 'duplicate' | 'delete',
        planName?: string
    ) => {
        refreshData();
        const name = planName || '';
        if (mode === 'create') {
            showToast(t('workout.toastPlanCreated', { name }));
        } else if (mode === 'edit') {
            showToast(t('workout.toastPlanUpdated', { name }));
        } else if (mode === 'duplicate') {
            showToast(t('workout.toastPlanDuplicated', { name }));
        } else if (mode === 'delete') {
            showToast(t('workout.toastPlanDeleted', { name }));
        }
    };

    const handleOpenNewPlan = () => {
        setEditingRoutine(null);
        setNewPlanModalOpen(true);
    };

    const handleEditPlan = (routine: WorkoutRoutine) => {
        setEditingRoutine(routine);
        setNewPlanModalOpen(true);
    };

    const handleClosePlanModal = () => {
        setNewPlanModalOpen(false);
        setEditingRoutine(null);
    };

    const handleUpdateSchedule = (newSchedule: WeeklyScheduleDay[]) => {
        setSnapshot({
            routines: workoutService.getAllRoutines(),
            activeRoutineId: workoutService.getActiveRoutineId(),
            schedule: newSchedule,
            cycleProgressMap: workoutService.getAllCycleProgress(),
            muscleDataList: workoutService.getMuscleAnalysis(newSchedule)
        });
    };

    return (
        <div
            className={`app-wrapper workouts-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
        >
            <Header activeNav="exercise" />

            {modalToast && (
                <div className="planner-toast" role="status" aria-live="polite">
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>{modalToast}</span>
                </div>
            )}

            <main className="workouts-main-content">
                {/* Section 1: Modern Workout Planner */}
                <section className="workouts-scroll-section" id="section-workout-planner">
                    <ModernWorkoutPlanner
                        routines={snapshot.routines}
                        activeRoutineId={snapshot.activeRoutineId}
                        schedule={snapshot.schedule}
                        cycleProgressMap={snapshot.cycleProgressMap}
                        exerciseCatalog={exerciseCatalog}
                        weekOffset={weekOffset}
                        onChangeWeekOffset={handleChangeWeekOffset}
                        onOpenNewPlan={handleOpenNewPlan}
                        onEditPlan={handleEditPlan}
                        onUpdateSchedule={handleUpdateSchedule}
                        onRefreshAnalysis={refreshData}
                    />
                </section>

                {/* Đường phân cách giữa 2 section */}
                <div className="workouts-section-divider"></div>
            </main>

            {/* Modal tạo / chỉnh sửa Plan */}
            <NewPlanModal
                isOpen={newPlanModalOpen}
                editingRoutine={editingRoutine}
                exerciseCatalog={exerciseCatalog}
                onClose={handleClosePlanModal}
                onPlanApplied={handlePlanApplied}
            />

            <MobileNav activeNav="exercise" />
        </div>
    );
}
