import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import './Workouts.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import { ModernWorkoutPlanner } from '../../components/ui/other/WorkoutPlanner/WorkoutPlanner';
import { getThemeStyles } from '../../config/theme';
import { workoutService } from '../../services/workoutService';
import { useThemeStore } from '../../store/useThemeStore';
import { useWorkoutStore } from '../../store/useWorkoutStore';
import { NewPlanModal } from './components/NewPlanModal';

/**
 * Trang quản lý lịch tập luyện, hiển thị bảng lập kế hoạch tuần và modal tạo hoặc chỉnh sửa kế hoạch.
 * - Input: Không có (đồng bộ trực tiếp với `useWorkoutStore`, `sessionStorage`/`localStorage` và router state).
 * - Output: Giao diện trang Workouts gồm phần đầu trang, thông báo nổi, bảng lập kế hoạch, modal kế hoạch và thanh điều hướng di động.
 */
export default function Workouts() {
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const toast = useWorkoutStore((s) => s.toast);
    const location = useLocation();
    const navigate = useNavigate();

    const routeState = location.state as {
        sessionToast?: string;
        returnWeekOffset?: number;
        returnDayIndex?: number;
    } | null;
    const initialReturnWeekOffsetRef = useRef<number | undefined>(
        typeof routeState?.returnWeekOffset === 'number'
            ? routeState.returnWeekOffset
            : undefined
    );

    useEffect(() => {
        const state = location.state as {
            sessionToast?: string;
            returnWeekOffset?: number;
            returnDayIndex?: number;
        } | null;
        if (
            !state?.sessionToast &&
            state?.returnWeekOffset === undefined &&
            state?.returnDayIndex === undefined
        ) {
            return;
        }
        useWorkoutStore.getState().applyRouteReturnState(state);
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state, location.pathname, navigate]);

    useEffect(() => {
        void useWorkoutStore.getState().syncInitialData(initialReturnWeekOffsetRef.current);
        return () => {
            void workoutService.flushPendingDaySaves();
        };
    }, []);

    return (
        <div
            className={`app-wrapper workouts-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
        >
            <Header activeNav="exercise" />

            {toast && (
                <div
                    className={`planner-toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}
                    role={toast.type === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                >
                    {toast.type === 'error' ? (
                        <AlertCircle size={18} aria-hidden="true" />
                    ) : (
                        <CheckCircle2 size={18} aria-hidden="true" />
                    )}
                    <span>{toast.text}</span>
                </div>
            )}

            <main className="workouts-main-content">
                {/* Phần 1: Bảng lập kế hoạch tập luyện */}
                <section className="workouts-scroll-section" id="section-workout-planner">
                    <ModernWorkoutPlanner />
                </section>
            </main>

            {/* Modal tạo / chỉnh sửa kế hoạch tập */}
            <NewPlanModal />

            <MobileNav activeNav="exercise" />
        </div>
    );
}
