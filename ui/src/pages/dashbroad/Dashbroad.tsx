import { useEffect, useMemo, useState } from 'react';
import { Calendar } from 'lucide-react';
import './Dashbroad.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import { getThemeStyles } from '../../config/theme';
import FullBodyMuscles from '../../components/ui/other/FullBodyMuscles/FullBodyMuscles';
import { useLanguage } from '../../context/LanguageContext';
import MovementCard from '../../components/ui/card/MovementCard';
import SleepCard from '../../components/ui/card/SleepCard';
import HeartRateCard from '../../components/ui/card/HeartRateCard';
import NutritionMiniCard from '../../components/ui/card/NutritionMiniCard';
import PRChart from '../../components/ui/chart/PRChart';
import WeightCard from '../../components/ui/card/WeightCard';
import {
    DashboardSkeleton,
    FullBodyMusclesSkeleton,
    MovementCardSkeleton,
    PRChartSkeleton
} from '../../components/ui/skeleton/PageSkeletons';
import { prefetchFromDashboard } from '../../services/appPrefetch';
import { useAuthStore } from '../../store/useAuthStore';
import { useNutritionStore } from '../../store/useNutritionStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useWorkoutStore } from '../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek, getTodayIso } from '../../utils/dateUtils';
import { computeProfileMacroTargets } from '../../utils/nutritionEstimator';

/**
 * Trang tổng quan (Dashboard) hiển thị các thẻ chỉ số vận động, sức khỏe, dinh dưỡng và biểu đồ tập luyện.
 * Khi mở trang, tự động tải trước dữ liệu cốt lõi và tải ngầm dữ liệu các trang còn lại.
 * - Input: Không có
 * - Output: Giao diện trang tổng quan hoặc Skeleton trong lúc chờ dữ liệu cốt lõi lần đầu
 */
export default function Dashboard() {
    const { t } = useLanguage();
    const user = useAuthStore((state) => state.user);
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const todayIso = getTodayIso();
    const liveDailyNutrition = useNutritionStore((s) => s.dailyByDate[todayIso]);
    const liveNutritionTargets = useNutritionStore((s) => s.targets);

    const currentMondayIso = formatDateIso(getMondayOfWeek(0));
    const hasWeek0Cache = useWorkoutStore((s) => Boolean(s.schedulesByWeek[currentMondayIso]));
    const hasLoadedCompleted = useWorkoutStore((s) => s.hasLoadedCompletedWorkouts);

    const isCriticalReady = Boolean(user && hasWeek0Cache && hasLoadedCompleted);
    const [criticalSettled, setCriticalSettled] = useState<boolean>(isCriticalReady);

    useEffect(() => {
        let cancelled = false;
        void prefetchFromDashboard().finally(() => {
            if (!cancelled) {
                setCriticalSettled(true);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const showSkeleton = !user && !criticalSettled;
    const showWorkoutPartsSkeleton = (!hasWeek0Cache || !hasLoadedCompleted) && !criticalSettled;

    const dateLocale = t('dashboard.dateLocale') || 'vi-VN';
    const rawCurrentDate = new Intl.DateTimeFormat(dateLocale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    }).format(new Date()).replace('tháng', 'Tháng');
    const currentDate = rawCurrentDate
        ? rawCurrentDate.charAt(0).toUpperCase() + rawCurrentDate.slice(1)
        : '';

    /**
     * Lấy lời chào theo khung giờ hiện tại trong ngày.
     * - Input: Không có
     * - Output: Chuỗi lời chào đã dịch theo ngôn ngữ đang chọn
     */
    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 12) return t('dashboard.greetingMorning');
        if (hour >= 12 && hour < 17) return t('dashboard.greetingAfternoon');
        if (hour >= 17 && hour < 22) return t('dashboard.greetingEvening');
        return t('dashboard.greetingNight');
    };
    const greetingText = getGreeting();
    const displayName = user?.profile?.name?.trim().split(/\s+/).filter(Boolean).pop() || '';

    const profileNutritionTargets = useMemo(() => computeProfileMacroTargets(user), [user]);
    const nutritionTargets = useMemo(
        () => liveNutritionTargets ?? liveDailyNutrition?.targets ?? profileNutritionTargets,
        [liveNutritionTargets, liveDailyNutrition?.targets, profileNutritionTargets]
    );
    const liveNutrition = liveDailyNutrition ?? user?.nutrition;

    return (
        <div
            className={`app-wrapper dashboard-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
        >
            <Header activeNav="dashboard" />

            <main>
                {showSkeleton ? (
                    <DashboardSkeleton />
                ) : (
                    <>
                        <div className="page-header">
                            {/* Bên trái: Lời chào hai tông màu đồng bộ Workouts & Nutrition */}
                            <div className="greeting-banner">
                                <h1 className="greeting-heading">
                                    <span className="greeting-prefix">
                                        {greetingText}{displayName ? ',' : ''}
                                    </span>
                                    {displayName && (
                                        <>
                                            {' '}
                                            <span className="greeting-name">{displayName}</span>
                                        </>
                                    )}
                                </h1>
                                <p className="greeting-subtitle">{t('dashboard.overviewSubtitle')}</p>
                            </div>

                            {/* Bên phải: Huy hiệu ngày hiện tại */}
                            <p className="page-date page-date--right">
                                <Calendar size={14} className="page-date-icon" aria-hidden="true" />
                                <span>{currentDate}</span>
                            </p>
                        </div>

                        {/* Lưới thẻ thống kê */}
                        <div className="dashboard-stats-grid">
                            {/* Thẻ vận động — chiếm 3/5 chiều rộng */}
                            <div className="stats-grid-movement">
                                {showWorkoutPartsSkeleton ? <MovementCardSkeleton /> : <MovementCard />}
                            </div>
                            {/* Cột thẻ bên phải — chiếm 2/5 chiều rộng */}
                            <div className="stats-grid-side">
                                <HeartRateCard UserID={user?.id} />
                                <SleepCard sleep={user?.sleep} />
                                <NutritionMiniCard
                                    nutrition={liveNutrition}
                                    caloriesGoal={nutritionTargets.calories}
                                    proteinGoal={nutritionTargets.protein}
                                    carbsGoal={nutritionTargets.carbs}
                                    fatGoal={nutritionTargets.fat}
                                />
                            </div>
                        </div>

                        {/* Bố cục biểu đồ và sơ đồ cơ thể */}
                        <div className="main-grid">
                            <div className="charts-col">
                                {/* Biểu đồ kỷ lục sức mạnh (PR) */}
                                {showWorkoutPartsSkeleton ? <PRChartSkeleton /> : <PRChart />}

                                {/* Thẻ theo dõi cân nặng */}
                                <WeightCard />
                            </div>

                            {/* Khung tương tác nhóm cơ trên cơ thể */}
                            {showWorkoutPartsSkeleton ? (
                                <FullBodyMusclesSkeleton />
                            ) : (
                                <div className="card-panel body-schema-panel">
                                    <div className="card-header" style={{ width: '100%', justifyContent: 'center', textAlign: 'center', marginBottom: '1rem' }}>
                                        <h2 className="card-title" style={{ textAlign: 'center' }}>
                                            {t('dashboard.bodyConditionTitle')} <span className="text-primary">{t('dashboard.bodyConditionHighlight')}</span>
                                        </h2>
                                    </div>
                                    <FullBodyMuscles />
                                </div>
                            )}
                        </div>
                    </>
                )}
            </main>

            {/* Thanh điều hướng dưới cùng trên mobile */}
            <MobileNav activeNav="dashboard" />
        </div>
    );
}
