import './SleepCard.css';
import { Moon, Sparkles } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { formatMinutesToHhMm } from '../../../utils/timeUtils';

export interface SleepCardProps {
    sleep?: {
        id?: number | null;
        durationDisplay?: string | null;
        durationMinutes?: number;
        sleepEfficiency?: number | null;
        sleepLatencyMinutes?: number | null;
        wasoMinutes?: number | null;
        deepSleepMinutes?: number | null;
        remSleepMinutes?: number | null;
        lightSleepMinutes?: number | null;
        timeLabel?: string | null;
        logCount?: number;
    } | null;
    className?: string;
}

/**
 * Thẻ hiển thị tổng thời lượng giấc ngủ, hiệu suất ngủ và tỷ lệ các giai đoạn giấc ngủ.
 * - Input: props chính gồm sleep (dữ liệu giấc ngủ trong ngày) và className (tùy chọn).
 * - Output: Giao diện thẻ giấc ngủ kèm đánh giá chất lượng, thanh tỷ lệ và chi tiết từng giai đoạn.
 */
export default function SleepCard({
    sleep,
    className = ''
}: SleepCardProps) {
    const { t } = useLanguage();

    // Chuỗi hiển thị thời lượng ngủ
    const durationDisplay = sleep?.durationDisplay || '--h --m';

    // Điểm hiệu suất giấc ngủ
    const efficiency = sleep?.sleepEfficiency && sleep.sleepEfficiency > 0
        ? Math.min(100, Math.round(sleep.sleepEfficiency))
        : 0;

    // Phân loại chất lượng giấc ngủ
    let quality: { label: string; colorClass: string };

    if (efficiency >= 90) {
        quality = {
            label: t('dashboard.sleepOptimal'),
            colorClass: 'sleep-quality-optimal'
        };
    } else if (efficiency >= 80) {
        quality = {
            label: t('dashboard.sleepGood'),
            colorClass: 'sleep-quality-good'
        };
    } else if (efficiency >= 70) {
        quality = {
            label: t('dashboard.sleepFair'),
            colorClass: 'sleep-quality-fair'
        };
    } else {
        quality = {
            label: t('dashboard.sleepPoor'),
            colorClass: 'sleep-quality-poor'
        };
    }

    // Các giai đoạn giấc ngủ (dùng giá trị mặc định nếu thiếu dữ liệu)
    const deepMins = sleep?.deepSleepMinutes ?? 0;
    const remMins = sleep?.remSleepMinutes ?? 0;
    const lightMins = sleep?.lightSleepMinutes ?? 0;
    const awakeMins = sleep?.wasoMinutes ?? 0;

    const totalStageMins = Math.max(1, deepMins + remMins + lightMins + awakeMins);
    const deepPct = Math.max(8, Math.round((deepMins / totalStageMins) * 100));
    const remPct = Math.max(8, Math.round((remMins / totalStageMins) * 100));
    const awakePct = Math.max(4, Math.round((awakeMins / totalStageMins) * 100));
    const lightPct = Math.max(15, 100 - deepPct - remPct - awakePct);

    return (
        <div className={`sleep-card ${className}`}>
            {/* Phần đầu thẻ */}
            <div className="sleep-header">
                <div className="sleep-header-main">
                    <div className="sleep-icon-badge">
                        <Moon size={20} strokeWidth={2.2} className="sleep-icon-moon" aria-hidden="true" />
                    </div>
                    <div className="sleep-title-wrap">
                        <span className="sleep-title">{t('dashboard.sleep')}</span>
                    </div>
                </div>

                <span className={`sleep-quality-tag ${quality.colorClass}`}>
                    {quality.label}
                </span>
            </div>

            {/* Hàng hiển thị thời lượng ngủ và hiệu suất */}
            <div className="sleep-metric-row">
                <div className="sleep-value-group">
                    <span className="sleep-duration-number">
                        {durationDisplay}
                    </span>
                </div>

                <div className="sleep-efficiency-pill">
                    <Sparkles size={13} style={{ color: 'var(--text-main)' }} aria-hidden="true" />
                    <span>
                        {t('dashboard.sleepEfficiencyLabel', { val: `${efficiency}` })}
                    </span>
                </div>
            </div>

            {/* Thanh tỷ lệ các giai đoạn giấc ngủ */}
            <div className="sleep-spectrum-wrap">
                <div className="sleep-spectrum-bar">
                    <div
                        className="sleep-segment sleep-seg-deep"
                        style={{ width: `${deepPct}%` }}
                        title={`${t('dashboard.deepSleep') || 'Deep'}: ${formatMinutesToHhMm(deepMins)} (${deepPct}%)`}
                    />
                    <div
                        className="sleep-segment sleep-seg-rem"
                        style={{ width: `${remPct}%` }}
                        title={`${t('dashboard.remSleep') || 'REM'}: ${formatMinutesToHhMm(remMins)} (${remPct}%)`}
                    />
                    <div
                        className="sleep-segment sleep-seg-light"
                        style={{ width: `${lightPct}%` }}
                        title={`${t('dashboard.lightSleep') || 'Light'}: ${formatMinutesToHhMm(lightMins)} (${lightPct}%)`}
                    />
                    <div
                        className="sleep-segment sleep-seg-awake"
                        style={{ width: `${awakePct}%` }}
                        title={`${t('dashboard.awake') || 'Awake'}: ${formatMinutesToHhMm(awakeMins)} (${awakePct}%)`}
                    />
                </div>
            </div>

            {/* Phần chân thẻ: Chi tiết thời gian từng giai đoạn giấc ngủ */}
            <div className="sleep-footer">
                <div className="sleep-stage-pill">
                    <span className="sleep-stage-dot dot-deep" />
                    <span>{t('dashboard.deepSleep') || 'Deep'}</span>
                    <span className="sleep-stage-val">{formatMinutesToHhMm(deepMins)}</span>
                </div>
                <div className="sleep-stage-pill">
                    <span className="sleep-stage-dot dot-rem" />
                    <span>{t('dashboard.remSleep') || 'REM'}</span>
                    <span className="sleep-stage-val">{formatMinutesToHhMm(remMins)}</span>
                </div>
                <div className="sleep-stage-pill">
                    <span className="sleep-stage-dot dot-light" />
                    <span>{t('dashboard.lightSleep') || 'Light'}</span>
                    <span className="sleep-stage-val">{formatMinutesToHhMm(lightMins)}</span>
                </div>
                <div className="sleep-stage-pill">
                    <span className="sleep-stage-dot dot-awake" />
                    <span>{t('dashboard.awake') || 'Awake'}</span>
                    <span className="sleep-stage-val">{formatMinutesToHhMm(awakeMins)}</span>
                </div>
            </div>
        </div>
    );
}
