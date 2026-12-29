import { useEffect, type CSSProperties } from 'react';
import { Heart, Activity } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { useRealtimeBiometricsStore } from '../../../store/useRealtimeBiometricsStore';
import { useUiPrefsStore } from '../../../store/useUiPrefsStore';
import './HeartRateCard.css';

export interface HeartRateCardProps {
    UserID?: number | string | null;
    className?: string;
}

interface ZoneInfo {
    label: string;
    desc: string;
    colorClass: string;
    activeSegment: number;
}

/**
 * Thẻ hiển thị nhịp tim theo thời gian thực, phân vùng nhịp tim và sóng ECG mô phỏng.
 * - Input: props chính gồm UserID (ID người dùng để lắng nghe Firebase) và className (tùy chọn).
 * - Output: Giao diện thẻ nhịp tim kèm trạng thái trực tiếp, biểu đồ sóng ECG và nhịp tim lúc nghỉ.
 */
export default function HeartRateCard({
    UserID,
    className = ''
}: HeartRateCardProps) {
    const { t } = useLanguage();

    // State lưu nhịp tim thời gian thực lấy trực tiếp từ Firebase RTDB
    const realtimeHr = useRealtimeBiometricsStore((s) => s.heartRate);
    const realtimeRhr = useRealtimeBiometricsStore((s) => s.restingHeartRate);
    const optimisticRhr = useRealtimeBiometricsStore((s) => s.optimisticRhr);
    const savedRhr = useUiPrefsStore((s) => s.profileSavedRhr);
    const retainStreams = useRealtimeBiometricsStore((s) => s.retainStreams);

    const bpm = realtimeHr?.bpm;
    const restingBpm = realtimeRhr?.bpm ?? optimisticRhr ?? savedRhr ?? undefined;
    const isLive = Boolean(realtimeHr);

    useEffect(() => {
        if (!UserID) return undefined;
        return retainStreams(UserID);
    }, [UserID, retainStreams]);



    const bpmNum = typeof bpm === 'number' ? bpm : Number(bpm) || 0;
    const restingBpmNum = typeof restingBpm === 'number' ? restingBpm : Number(restingBpm) || 0;

    let zone: ZoneInfo;

    if (bpmNum <= 0) {
        zone = {
            label: '---',
            desc: t('dashboard.noActiveStream'),
            colorClass: 'zone-none',
            activeSegment: 0,
        };
    } else if (bpmNum < 60) {
        zone = {
            label: t('dashboard.Resting'),
            desc: t('dashboard.DeepRest'),
            colorClass: 'zone-resting',
            activeSegment: 1,
        };
    } else if (bpmNum <= 100) {
        zone = {
            label: t('dashboard.Normal'),
            desc: t('dashboard.OptimalZone'),
            colorClass: 'zone-normal',
            activeSegment: 2,
        };
    }
    else if (bpmNum <= 140) {
        zone = {
            label: t('dashboard.FatBurn'),
            desc: t('dashboard.AerobicBase'),
            colorClass: 'zone-fatburn',
            activeSegment: 3,
        };
    }
    else if (bpmNum <= 170) {
        zone = {
            label: t('dashboard.hrZoneCardio'),
            desc: t('dashboard.Cardiovascular'),
            colorClass: 'zone-cardio',
            activeSegment: 4,
        };
    }
    else {
        zone = {
            label: t('dashboard.Peak'),
            desc: t('dashboard.HighIntensity'),
            colorClass: 'zone-peak',
            activeSegment: 5,
        };
    }

    // Điều chỉnh biên độ sóng ECG và tốc độ quét sáng từ trái sang phải theo nhịp BPM
    // Khi ở chế độ chờ vẫn vẽ sóng ECG nghỉ ngơi rõ nét thay vì đường thẳng
    const amplitude = bpmNum > 0
        ? Math.min(1.25, Math.max(0.6, 0.6 + ((bpmNum - 40) / 140) * 0.65))
        : 0.55;

    const ecgDuration = bpmNum >= 40 && bpmNum <= 220
        ? `${Math.max(1.45, Math.min(4.8, 250 / bpmNum)).toFixed(2)}s`
        : '4.5s';

    const pY = (30 - 7 * amplitude).toFixed(1);
    const qY = (30 + 8 * amplitude).toFixed(1);
    const rY = Math.max(2, 30 - 27 * amplitude).toFixed(1);
    const sY = Math.min(58, 30 + 27 * amplitude).toFixed(1);
    const tY = (30 - 10 * amplitude).toFixed(1);

    const buildBeat = (offset: number) =>
        `L ${offset + 35} 30 L ${offset + 45} 30 L ${offset + 50} ${pY} L ${offset + 56} ${qY} L ${offset + 62} ${rY} L ${offset + 69} ${sY} L ${offset + 74} 30 L ${offset + 85} 30 L ${offset + 95} ${tY} L ${offset + 105} 30 L ${offset + 150} 30`;

    const ecgPath = `M 0 30 ${buildBeat(0)} ${buildBeat(150)}`;

    return (
        <div className={`heart-rate-card ${className}`}>
            {/* Phần đầu thẻ */}
            <div className="heart-rate-header">
                <div className="heart-rate-header-main">
                    <div className="heart-rate-icon-badge">
                        <Heart
                            size={20}
                            strokeWidth={2.2}
                            className="heart-rate-icon"
                            aria-hidden="true"
                        />
                    </div>
                    <div className="heart-rate-title-wrap">
                        <span className="heart-rate-title">{t('dashboard.heartRate') || 'Heart Rate'}</span>
                        <p className="heart-rate-subtitle">{zone.desc}</p>
                    </div>
                </div>

                {isLive && (
                    <div className="heart-rate-live-badge" title="Firebase RTDB Live Stream">
                        <span className="live-dot-wrap">
                            <span className="live-dot-ping" />
                            <span className="live-dot-core" />
                        </span>
                        <span>LIVE</span>
                    </div>
                )}
            </div>

            {/* Chỉ số nhịp tim chính và nhãn phân vùng */}
            <div className="heart-rate-metric-row">
                <div className="heart-rate-value-group">
                    <span className="heart-rate-bpm-number">
                        {bpmNum > 0 ? bpmNum : '---'}
                    </span>
                    <span className="heart-rate-bpm-unit">BPM</span>
                </div>

                <span className={`heart-rate-zone-tag ${zone.colorClass}`}>
                    {zone.label}
                </span>
            </div>

            {/* Đường sóng ECG cố định kèm hiệu ứng quét sáng từ trái sang phải */}
            <div className="heart-rate-wave-box" aria-hidden="true">
                <span className="ecg-midline" />
                <svg
                    viewBox="0 0 300 60"
                    preserveAspectRatio="none"
                    className="heart-rate-wave-svg"
                >
                    <path d={ecgPath} className="ecg-line-bg" />
                </svg>
                <div
                    className="ecg-sweep-layer"
                    style={{ '--ecg-duration': ecgDuration } as CSSProperties}
                >
                    <svg
                        viewBox="0 0 300 60"
                        preserveAspectRatio="none"
                        className="heart-rate-wave-svg"
                    >
                        <path
                            d={ecgPath}
                            className={`ecg-line${isLive ? '' : ' is-standby'}`}
                        />
                    </svg>
                </div>
            </div>

            {/* Phần chân thẻ: Nhịp tim lúc nghỉ và thanh chia vùng nhịp tim */}
            <div className="heart-rate-footer">
                <div className="heart-rate-resting-box">
                    <Activity size={13} className="text-muted" aria-hidden="true" />
                    <span className="heart-rate-resting-label">
                        {t('dashboard.restingHeader') + ': '}
                    </span>
                    <span className="heart-rate-resting-val">
                        {restingBpmNum > 0 ? `${restingBpmNum} bpm` : '---'}
                    </span>
                </div>

                {/* Thanh hiển thị 5 vùng nhịp tim */}
                <div className="heart-rate-spectrum" title={`Zone: ${zone.label}`}>
                    <span className={`spectrum-segment spectrum-seg-1 ${zone.activeSegment === 1 ? 'active' : ''}`} />
                    <span className={`spectrum-segment spectrum-seg-2 ${zone.activeSegment === 2 ? 'active' : ''}`} />
                    <span className={`spectrum-segment spectrum-seg-3 ${zone.activeSegment === 3 ? 'active' : ''}`} />
                    <span className={`spectrum-segment spectrum-seg-4 ${zone.activeSegment === 4 ? 'active' : ''}`} />
                    <span className={`spectrum-segment spectrum-seg-5 ${zone.activeSegment === 5 ? 'active' : ''}`} />
                </div>
            </div>
        </div>
    );
}
