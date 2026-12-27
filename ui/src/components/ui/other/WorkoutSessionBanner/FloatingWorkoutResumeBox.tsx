import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './FloatingWorkoutResumeBox.css';
import { getThemeStyles } from '../../../../config/theme';
import { useLanguage } from '../../../../context/LanguageContext';
import { PATHS } from '../../../../routes/paths';
import { formatDurationClock } from '../../../../utils/timeUtils';
import { useThemeStore } from '../../../../store/useThemeStore';
import { useWorkoutSessionStore } from '../../../../store/useWorkoutSessionStore';
import { ArrowRight, Timer } from 'lucide-react';

/**
 * Hộp nổi hiển thị buổi tập đang diễn ra khi người dùng chuyển sang trang khác, cho phép quay lại nhanh.
 * - Input: Không có (lấy state buổi tập và giao diện từ store).
 * - Output: Giao diện hộp nổi kèm thời gian đã tập, số set hoàn thành và nút tiếp tục buổi tập, hoặc null khi ẩn.
 */
export function FloatingWorkoutResumeBox() {
    const session = useWorkoutSessionStore((state) => state.session);
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const location = useLocation();
    const navigate = useNavigate();
    const { t } = useLanguage();
    const [nowMs, setNowMs] = useState<number>(() => Date.now());

    const shouldShow = Boolean(
        session &&
        session.phase === 'active' &&
        location.pathname !== PATHS.WORKOUT_SESSION
    );

    useEffect(() => {
        if (!shouldShow) return;
        const rafId = window.requestAnimationFrame(() => {
            setNowMs(Date.now());
        });
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 1000);
        return () => {
            window.cancelAnimationFrame(rafId);
            window.clearInterval(intervalId);
        };
    }, [shouldShow, session?.sessionId]);

    if (!shouldShow || !session) return null;

    const totalSets = session.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
    const doneSets = session.exercises.reduce(
        (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
        0
    );
    const elapsedSeconds = session.startedAt
        ? Math.max(0, Math.floor((nowMs - session.startedAt) / 1000))
        : 0;
    const restRemainingSec =
        session.restTimer.isRunning && session.restTimer.endAt
            ? Math.max(0, Math.ceil((session.restTimer.endAt - nowMs) / 1000))
            : 0;

    return (
        <aside
            className={`floating-workout-resume-box ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
            style={getThemeStyles(isDarkTheme)}
            aria-label={t('workout.floatingResumeCta')}
        >
            <div className="floating-resume-top">
                <div className="floating-resume-info">
                    <span className="floating-status-dot" aria-hidden="true" />
                    <div className="floating-resume-text">
                        <span className="floating-resume-title" title={session.dayTitle}>
                            {session.dayTitle}
                        </span>
                        <div className="floating-resume-meta">
                            <span>{formatDurationClock(elapsedSeconds)}</span>
                            <span>·</span>
                            <span>
                                {t('workout.sessionSetsCount', {
                                    done: doneSets,
                                    total: totalSets
                                })}
                            </span>
                            {restRemainingSec > 0 && (
                                <span className="floating-rest-pill">
                                    <Timer size={11} aria-hidden="true" />
                                    <span>
                                        {t('workout.floatingRestingPrefix')}{' '}
                                        {formatDurationClock(restRemainingSec)}
                                    </span>
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <button
                type="button"
                className="btn-floating-resume-cta"
                onClick={() => navigate(PATHS.WORKOUT_SESSION)}
            >
                <span>{t('workout.floatingResumeCta')}</span>
                <ArrowRight size={15} aria-hidden="true" />
            </button>
        </aside>
    );
}

export default FloatingWorkoutResumeBox;
