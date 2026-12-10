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
import { useAuthStore } from '../../store/useAuthStore';
import { useThemeStore } from '../../store/useThemeStore';

export default function Dashboard() {
    const { t } = useLanguage();
    const user = useAuthStore((state: any) => state.user);

    const dateLocale = t('dashbroad.dateLocale') || 'vi-VN';
    const currentDate = new Intl.DateTimeFormat(dateLocale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    }).format(new Date()).replace('tháng', 'Tháng');

    // Greeting helper
    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 12) return t('dashbroad.greetingMorning');
        if (hour >= 12 && hour < 17) return t('dashbroad.greetingAfternoon');
        if (hour >= 17 && hour < 22) return t('dashbroad.greetingEvening');
        return t('dashbroad.greetingNight');
    };
    const greetingText = getGreeting();
    const displayName = user?.profile?.name?.split(' ').pop() || '';

    // theme
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);

    return (
        <div
            className={`app-wrapper dashboard-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
        >
            <Header />

            {/* Main Content */}
            <main>
                <div className="page-header">
                    {/* Left: Greeting */}
                    <div className="greeting-banner">
                        <h1 className="greeting-heading">
                            {greetingText}{displayName ? `, ${displayName}` : ''}!
                        </h1>
                    </div>

                    {/* Right: Date */}
                    <p className="page-date page-date--right">{currentDate}</p>
                </div>

                {/* Stats Grid */}
                <div className="dashboard-stats-grid">
                    {/* Movement card — 3/5 width */}
                    <div className="stats-grid-movement">
                        <MovementCard />
                    </div>
                    {/* Right stacked — 2/5 width */}
                    <div className="stats-grid-side">
                        <HeartRateCard UserID={user?.id} />
                        <SleepCard sleep={user?.sleep} />
                        <NutritionMiniCard nutrition={user?.nutrition} />
                    </div>
                </div>

                {/* Charts & Body Layout */}
                <div className="main-grid">
                    <div className="charts-col">

                        {/* PR Strength Chart */}
                        <PRChart />

                        {/* Weight Progress Card */}
                        <WeightCard />

                    </div>

                    {/* Body Muscle Interactive Panel */}
                    <div className="card-panel body-schema-panel">
                        <div className="card-header" style={{ width: '100%', justifyContent: 'center', textAlign: 'center', marginBottom: '1rem' }}>
                            <h2 className="card-title" style={{ textAlign: 'center' }}>
                                {t('dashbroad.bodyConditionTitle')} <span className="text-primary">{t('dashbroad.bodyConditionHighlight')}</span>
                            </h2>
                        </div>
                        <FullBodyMuscles />
                    </div>
                </div>
            </main>

            {/* Mobile Bottom Nav */}
            <MobileNav activeNav="dashboard" />
        </div>
    );
}
