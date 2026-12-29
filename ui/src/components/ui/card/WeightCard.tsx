import { useState, useEffect, useRef } from 'react';
import {
    TrendingDown,
    TrendingUp,
    Minus,
    Pencil,
    X,
    ChevronDown,
    Check,
    AlertCircle,
} from 'lucide-react';
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine,
    ResponsiveContainer,
} from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';
import { bumpUserMutationEpoch, getUserMutationEpoch, useAuthStore } from '../../../store/useAuthStore';
import { useNutritionStore } from '../../../store/useNutritionStore';
import { isOfflineOrNetworkError } from '../../../services/apiClient';
import { enqueueOfflineMutation } from '../../../services/offlineMutationQueue';
import { userService } from '../../../services/userService';
import DatePicker from '../../../utils/DatePicker';
import { getTodayIso } from '../../../utils/dateUtils';
import { computeBmiValue, computeMovementSummaryLive, parseKg, upsertMonthlyWeightHistory } from '../../../utils/bodyMetricsCalculator';
import { computeProfileMacroTargets } from '../../../utils/nutritionEstimator';
import { useWorkoutStore } from '../../../store/useWorkoutStore';
import './WeightCard.css';

interface WeightTargetLabelProps {
    viewBox?: { x: number; y: number; width: number };
}

/**
 * Thẻ theo dõi tiến độ cân nặng gồm biểu đồ lịch sử, vòng tròn tiến độ và hộp thoại chỉnh sửa cân nặng/mục tiêu.
 * - Input: Không có (đọc và cập nhật dữ liệu người dùng từ store).
 * - Output: Giao diện thẻ tiến độ cân nặng kèm hộp thoại cập nhật cân nặng và mục tiêu.
 */
export default function WeightCard() {
    const { t } = useLanguage();
    const user = useAuthStore((state) => state.user);
    const updateUser = useAuthStore((state) => state.updateUser);

    const targetWeight = user?.profile?.targetWeight || 0;
    const currentWeight = user?.metrics?.weight || 0;

    const [modalOpen, setModalOpen] = useState(false);

    // Các state lưu dữ liệu biểu mẫu
    const todayStr = getTodayIso();
    const [weightText, setWeightText] = useState<string>('');
    const [weightDate, setWeightDate] = useState<string>(todayStr);
    const [targetText, setTargetText] = useState<string>('');
    const [fitnessGoal, setFitnessGoal] = useState<number>(() => {
        if (user?.profile?.fitnessGoal !== undefined && user?.profile?.fitnessGoal !== null) {
            return Number(user.profile.fitnessGoal);
        }
        return currentWeight > 0 && targetWeight > currentWeight ? 1 : 0;
    });

    // State thông báo lỗi nhập liệu và lỗi đồng bộ nền
    const [weightError, setWeightError] = useState<string>('');
    const [targetError, setTargetError] = useState<string>('');
    const [syncError, setSyncError] = useState<string | null>(null);

    // Ref và state đóng/mở danh sách chọn loại mục tiêu và quản lý tiêu điểm modal
    const goalDropdownRef = useRef<HTMLDivElement>(null);
    const weightInputRef = useRef<HTMLInputElement>(null);
    const updateTriggerRef = useRef<HTMLButtonElement>(null);
    const wasModalOpenRef = useRef(false);
    const [goalDropdownOpen, setGoalDropdownOpen] = useState(false);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (goalDropdownRef.current && !goalDropdownRef.current.contains(e.target as Node)) {
                setGoalDropdownOpen(false);
            }
        }
        if (goalDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [goalDropdownOpen]);

    useEffect(() => {
        if (modalOpen) {
            wasModalOpenRef.current = true;
            weightInputRef.current?.focus();
            const handleKeyDown = (e: KeyboardEvent) => {
                if (e.key === 'Escape') {
                    if (goalDropdownOpen) {
                        setGoalDropdownOpen(false);
                    } else {
                        setModalOpen(false);
                    }
                }
            };
            document.addEventListener('keydown', handleKeyDown);
            return () => document.removeEventListener('keydown', handleKeyDown);
        } else if (wasModalOpenRef.current) {
            wasModalOpenRef.current = false;
            updateTriggerRef.current?.focus();
        }
    }, [modalOpen, goalDropdownOpen]);

    const closeModal = () => {
        setModalOpen(false);
        setGoalDropdownOpen(false);
    };

    // Tính toán tiến độ hiển thị trên vòng tròn
    const radius = 45;
    const circumference = 2 * Math.PI * radius;

    const currentGoalCode = (user?.profile?.fitnessGoal !== undefined && user?.profile?.fitnessGoal !== null)
        ? Number(user.profile.fitnessGoal)
        : (currentWeight > 0 && targetWeight > currentWeight ? 1 : 0);
    const loseWeight = currentGoalCode === 0;
    const maintainWeight = currentGoalCode === 2;

    const progress = loseWeight
        ? (currentWeight > 0 ? Math.min(1, targetWeight / currentWeight) : 0)
        : maintainWeight
            ? (currentWeight > 0 && targetWeight > 0
                ? Math.max(0, Math.min(1, 1 - Math.abs(currentWeight - targetWeight) / Math.max(currentWeight, targetWeight)))
                : 0)
            : (targetWeight > 0 ? Math.min(1, currentWeight / targetWeight) : 0);

    const dashOffset = circumference * (1 - progress);

    /**
     * Mở hộp thoại cập nhật và nạp sẵn cân nặng, ngày ghi nhận và mục tiêu hiện tại vào biểu mẫu.
     * - Input: Không có.
     * - Output: Không trả về (khởi tạo lại các state biểu mẫu và mở hộp thoại).
     */
    const handleOpen = () => {
        const currentToday = getTodayIso();
        setWeightText(currentWeight ? String(currentWeight) : '');
        setWeightDate(currentToday);
        setTargetText(targetWeight ? String(targetWeight) : '');
        setFitnessGoal((user?.profile?.fitnessGoal !== undefined && user?.profile?.fitnessGoal !== null)
            ? Number(user.profile.fitnessGoal)
            : (currentWeight > 0 && targetWeight > currentWeight ? 1 : 0));
        setWeightError('');
        setTargetError('');
        setModalOpen(true);
    };

    /**
     * Kiểm tra và chuẩn hóa giá trị cân nặng hiện tại khi ô nhập rời tiêu điểm.
     * - Input: Không có.
     * - Output: Không trả về (hiển thị lỗi hoặc định dạng lại chuỗi cân nặng).
     */
    const handleBlurWeight = () => {
        if (!weightText.trim()) return;
        const n = parseKg(weightText, 20, 300);
        if (!n) setWeightError(t('dashboard.weightRangeError'));
        else { setWeightError(''); setWeightText(String(n)); }
    };

    /**
     * Kiểm tra và chuẩn hóa giá trị cân nặng mục tiêu khi ô nhập rời tiêu điểm.
     * - Input: Không có.
     * - Output: Không trả về (hiển thị lỗi hoặc định dạng lại chuỗi mục tiêu).
     */
    const handleBlurTarget = () => {
        if (!targetText.trim()) return;
        const n = parseKg(targetText, 20, 300);
        if (!n) setTargetError(t('dashboard.weightRangeError'));
        else { setTargetError(''); setTargetText(String(n)); }
    };

    /**
     * Kiểm tra dữ liệu biểu mẫu, cập nhật ngay giao diện rồi gửi yêu cầu lưu cân nặng và mục tiêu về máy chủ.
     * - Input: Không có (lấy giá trị từ các state của biểu mẫu).
     * - Output: Không trả về (cập nhật store, đóng hộp thoại và đồng bộ ngầm với máy chủ).
     */
    const handleSave = () => {
        let hasError = false;

        let parsedWeight: number | null = null;
        if (weightText.trim()) {
            parsedWeight = parseKg(weightText, 20, 300);
            if (!parsedWeight) {
                setWeightError(t('dashboard.weightRangeError'));
                hasError = true;
            } else {
                setWeightError('');
            }
        }

        let parsedGoalWeight: number | null = null;
        if (targetText.trim()) {
            parsedGoalWeight = parseKg(targetText, 20, 300);
            if (!parsedGoalWeight) {
                setTargetError(t('dashboard.weightRangeError'));
                hasError = true;
            } else {
                setTargetError('');
            }
        }

        const liveTodayStr = getTodayIso();
        if (weightDate && weightDate > liveTodayStr) {
            setWeightError(t('dashboard.weightDateFutureError'));
            hasError = true;
        }

        if (hasError) return;

        // Chỉ gọi API cập nhật mục tiêu nếu mục tiêu thực sự thay đổi
        const currentStoredGoal = (user?.profile?.fitnessGoal !== undefined && user?.profile?.fitnessGoal !== null)
            ? Number(user.profile.fitnessGoal)
            : (currentWeight > 0 && targetWeight > currentWeight ? 1 : 0);

        const goalWeightChanged = parsedGoalWeight !== null && parsedGoalWeight !== targetWeight;
        const goalTypeChanged = fitnessGoal !== currentStoredGoal;
        const targetChanged = goalWeightChanged || goalTypeChanged;

        // Chỉ gọi API cập nhật chỉ số cơ thể nếu cân nặng hoặc ngày ghi nhận thay đổi so với ban đầu
        const weightValChanged = parsedWeight !== null && parsedWeight !== currentWeight;
        const dateChanged = weightDate !== liveTodayStr;
        const shouldSaveWeight = (weightValChanged || dateChanged) && parsedWeight !== null;

        if (!shouldSaveWeight && !targetChanged) {
            closeModal();
            return;
        }

        // ── 1. Cập nhật ngay lập tức dữ liệu mới trên giao diện & lưu storage ──
        setSyncError(null);
        const snapshotUser = user;
        const snapshotTargets = useNutritionStore.getState().targets;
        const epochAtSave = bumpUserMutationEpoch();

        if (user) {
            let optimisticUser = { ...user };

            if (targetChanged) {
                const updatedProfile = { ...(optimisticUser.profile || {}) };
                if (goalWeightChanged && parsedGoalWeight !== null) {
                    updatedProfile.targetWeight = parsedGoalWeight;
                }
                if (goalTypeChanged) {
                    updatedProfile.fitnessGoal = fitnessGoal;
                }
                optimisticUser = {
                    ...optimisticUser,
                    profile: updatedProfile,
                };
            }

            if (shouldSaveWeight && parsedWeight !== null) {
                const selectedDate = weightDate || todayStr;
                const isLatestOrToday = !optimisticUser.metrics?.date || selectedDate >= optimisticUser.metrics.date;

                const updatedMetrics = { ...(optimisticUser.metrics || {}) };
                if (isLatestOrToday) {
                    updatedMetrics.weight = parsedWeight;
                    updatedMetrics.date = selectedDate;
                    const recomputedBmi = computeBmiValue(parsedWeight, updatedMetrics.height);
                    if (recomputedBmi !== null) {
                        updatedMetrics.bmi = recomputedBmi;
                    }
                }

                // Cập nhật điểm dữ liệu tháng tương ứng trong weightHistory cho biểu đồ
                const updatedHistory = upsertMonthlyWeightHistory(
                    optimisticUser.weightHistory,
                    selectedDate,
                    parsedWeight
                );

                let nextMovement = optimisticUser.movement;
                if (isLatestOrToday) {
                    const completedLogs = useWorkoutStore.getState().completedWorkouts || [];
                    const todayLogs = completedLogs.filter(
                        (l) => (l.workoutDate || l.createdAt || '').slice(0, 10) === todayStr
                    );
                    nextMovement = computeMovementSummaryLive({
                        weightKg: parsedWeight,
                        age: optimisticUser.profile?.age,
                        stepsBreakdown: optimisticUser.steps,
                        todayCompletedLogs: todayLogs,
                    });
                }

                optimisticUser = {
                    ...optimisticUser,
                    metrics: updatedMetrics,
                    weightHistory: updatedHistory,
                    movement: nextMovement,
                };
            }

            const recomputedTargets = computeProfileMacroTargets(optimisticUser);
            optimisticUser = {
                ...optimisticUser,
                nutrition: {
                    ...optimisticUser.nutrition,
                    targets: recomputedTargets,
                },
            };

            // Lưu ngay dữ liệu mới vào store và sessionStorage
            updateUser(optimisticUser);
            useNutritionStore.getState().syncTargetsLocally(recomputedTargets);
        }

        // Đóng modal lập tức, không để người dùng phải chờ đợi
        closeModal();

        // ── 2. Gửi yêu cầu đồng bộ ngầm về máy chủ và hoàn tác nếu lỗi ──
        const promises: Promise<unknown>[] = [];
        if (shouldSaveWeight && parsedWeight !== null) {
            promises.push(
                userService.updateBodyCondition({
                    weight: parsedWeight,
                    date: weightDate || todayStr,
                })
            );
        }

        if (targetChanged) {
            const targetPayload: { targetWeight?: number; fitnessGoal?: number } = {};
            if (goalWeightChanged && parsedGoalWeight !== null) {
                targetPayload.targetWeight = parsedGoalWeight;
            }
            if (goalTypeChanged) {
                targetPayload.fitnessGoal = fitnessGoal;
            }

            if (Object.keys(targetPayload).length > 0) {
                promises.push(userService.updateTarget(targetPayload));
            }
        }

        if (promises.length > 0) {
            Promise.all(promises)
                .then(async () => {
                    if (getUserMutationEpoch() !== epochAtSave) return;
                    const freshUser = await useAuthStore.getState().refreshUserSilent();
                    if (freshUser?.nutrition?.targets && getUserMutationEpoch() === epochAtSave) {
                        useNutritionStore.getState().syncTargetsLocally(freshUser.nutrition.targets);
                    }
                })
                .catch((err) => {
                    if (isOfflineOrNetworkError(err)) {
                        if (shouldSaveWeight && parsedWeight !== null) {
                            const dateKey = weightDate || todayStr;
                            enqueueOfflineMutation({
                                kind: 'profile.updateBodyCondition',
                                payload: { weight: parsedWeight, date: dateKey },
                                coalesceKey: `profile.body:${dateKey}`,
                            });
                        }
                        if (targetChanged) {
                            const targetPayload: { targetWeight?: number; fitnessGoal?: number } = {};
                            if (goalWeightChanged && parsedGoalWeight !== null) {
                                targetPayload.targetWeight = parsedGoalWeight;
                            }
                            if (goalTypeChanged) {
                                targetPayload.fitnessGoal = fitnessGoal;
                            }
                            if (Object.keys(targetPayload).length > 0) {
                                enqueueOfflineMutation({
                                    kind: 'profile.updateTarget',
                                    payload: targetPayload,
                                    coalesceKey: 'profile.target',
                                });
                            }
                        }
                        return;
                    }
                    if (snapshotUser && getUserMutationEpoch() === epochAtSave) {
                        updateUser(snapshotUser);
                        if (snapshotTargets) {
                            useNutritionStore.getState().syncTargetsLocally(snapshotTargets);
                        } else {
                            useNutritionStore
                                .getState()
                                .syncTargetsLocally(computeProfileMacroTargets(snapshotUser));
                        }
                    }
                    setSyncError(t('dashboard.weightSyncError'));
                });
        }
    };

    // Khoảng giá trị trục Y bao gồm cả lịch sử cân nặng và cân nặng mục tiêu kèm khoảng đệm
    const yDomain = (() => {
        const weights: number[] = (user?.weightHistory || [])
            .map((item) => Number(item?.weight))
            .filter((w: number) => !isNaN(w) && w > 0);

        if (currentWeight > 0) weights.push(currentWeight);
        if (targetWeight > 0) weights.push(targetWeight);

        if (weights.length === 0) return [40, 100];

        const min = Math.min(...weights);
        const max = Math.max(...weights);
        const padding = Math.max(2, Math.round((max - min) * 0.15) || 2);

        return [Math.max(0, Math.floor(min - padding)), Math.ceil(max + padding)];
    })();

    /**
     * Vẽ nhãn cân nặng mục tiêu phía trên đường tham chiếu trên biểu đồ.
     * - Input: props chứa viewBox (tọa độ và kích thước vùng vẽ từ Recharts).
     * - Output: Phần tử SVG hiển thị nhãn mục tiêu kèm viền nền hoặc null nếu thiếu tọa độ.
     */
    const renderTargetLabel = (props: WeightTargetLabelProps) => {
        const { viewBox } = props;
        if (!viewBox || typeof viewBox.y !== 'number') return null;
        const { x, y, width } = viewBox;
        const labelText = `${t('dashboard.targetWeight')}: ${targetWeight} kg`;
        const posX = x + width - 6;
        const posY = y - 7;

        return (
            <g>
                {/* Viền nền trùng màu thẻ để đường nét đứt không cắt ngang chữ */}
                <text
                    x={posX}
                    y={posY}
                    fill="var(--bg-card-solid)"
                    stroke="var(--bg-card-solid)"
                    strokeWidth={6}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    textAnchor="end"
                    fontSize={11}
                    fontWeight={700}
                >
                    {labelText}
                </text>
                <text
                    x={posX}
                    y={posY}
                    fill="var(--text-muted)"
                    textAnchor="end"
                    fontSize={11}
                    fontWeight={700}
                >
                    {labelText}
                </text>
            </g>
        );
    };

    return (
        <>
            {/* ── Thẻ hiển thị tiến độ cân nặng ── */}
            <div className="card-panel">
                <div className="card-header wc-card-header">
                    <div>
                        <h2 className="card-title">
                            {t('dashboard.weightProgressTitle')}{' '}
                            <span className="text-primary">{t('dashboard.weightProgressHighlight')}</span>
                        </h2>
                        <div
                            className="goal-status"
                            style={{ color: 'var(--text-muted)' }}
                        >
                            {loseWeight
                                ? <TrendingDown size={15} aria-hidden="true" />
                                : maintainWeight
                                    ? <Minus size={15} aria-hidden="true" />
                                    : <TrendingUp size={15} aria-hidden="true" />}
                            <span>{t('dashboard.targetWeight')} : {targetWeight} kg</span>
                        </div>
                    </div>

                    <button
                        ref={updateTriggerRef}
                        type="button"
                        className="btn-secondary wc-update-trigger-btn"
                        onClick={handleOpen}
                        aria-label={t('dashboard.adjust')}
                    >
                        <Pencil size={13} aria-hidden="true" />
                        {t('dashboard.adjust')}
                    </button>
                </div>

                {syncError && (
                    <div className="wc-sync-error-banner" role="alert">
                        <AlertCircle size={15} aria-hidden="true" />
                        <span>{syncError}</span>
                    </div>
                )}

                <div className="weight-layout">
                    {/* Biểu đồ đường lịch sử cân nặng */}
                    <div className="weight-chart-wrapper">
                        <ResponsiveContainer width="100%" height="100%" minHeight={200}>
                            <LineChart data={user?.weightHistory} margin={{ top: 18, right: 16, left: -20, bottom: 4 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--grid-line)" vertical={false} />
                                <XAxis dataKey="month" stroke="var(--chart-text)" fontSize={11} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--chart-text)" fontSize={11} domain={yDomain} tickLine={false} axisLine={false} />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'var(--bg-card-solid)',
                                        borderColor: 'var(--border-color)',
                                        borderRadius: '10px',
                                        color: 'var(--text-main)',
                                        fontSize: '0.8rem',
                                        boxShadow: 'var(--popover-shadow, 0 4px 20px rgba(0,0,0,0.15))',
                                    }}
                                    cursor={{ stroke: 'var(--primary)', strokeWidth: 1, strokeDasharray: '4 4' }}
                                />
                                {targetWeight > 0 && (
                                    <ReferenceLine
                                        y={targetWeight}
                                        stroke="var(--text-muted)"
                                        strokeDasharray="5 4"
                                        strokeWidth={1.5}
                                        label={renderTargetLabel}
                                    />
                                )}
                                <Line
                                    type="monotone"
                                    dataKey="weight"
                                    stroke="var(--primary)"
                                    strokeWidth={2.5}
                                    dot={{ fill: 'var(--bg-card-solid)', stroke: 'var(--primary)', strokeWidth: 2, r: 3.5 }}
                                    activeDot={{ r: 6, fill: 'var(--primary)', stroke: 'var(--bg-card-solid)', strokeWidth: 2 }}
                                    connectNulls
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>

                    {/* Vòng tròn hiển thị cân nặng hiện tại và tiến độ */}
                    <div className="circle-widget" aria-label={`${currentWeight} kg current weight`}>
                        <svg viewBox="0 0 100 100" className="circle-svg">
                            <circle cx="50" cy="50" r="45" className="circle-bg" />
                            <circle
                                cx="50" cy="50" r="45"
                                className="circle-progress"
                                strokeDasharray={circumference}
                                strokeDashoffset={dashOffset}
                            />
                        </svg>
                        <div className="circle-content">
                            <span className="circle-val">{currentWeight}</span>
                            <span className="circle-unit">kg</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Hộp thoại quản lý cân nặng và mục tiêu ── */}
            {modalOpen && (
                <div
                    className="wc-modal-backdrop"
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            closeModal();
                        }
                    }}
                >
                    <div
                        className="wc-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="weight-modal-title"
                    >
                        {/* ── Phần đầu hộp thoại ── */}
                        <div className="wc-modal-header">
                            <div className="wc-modal-header-info">
                                <h3 className="wc-modal-title" id="weight-modal-title">
                                    {t('dashboard.weightManagement')}
                                </h3>
                                <p className="wc-modal-subtitle">
                                    {t('dashboard.weightModalSubtitle', { current: currentWeight, target: targetWeight })}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="wc-modal-close"
                                onClick={closeModal}
                                aria-label={t('dashboard.cancel')}
                            >
                                <X size={15} />
                            </button>
                        </div>

                        {/* ── Nội dung hộp thoại ── */}
                        <div className="wc-modal-body">
                            {/* Bố cục dạng bảng: Cột 1 là cân nặng (hiện tại & mục tiêu), Cột 2 là ngày & loại mục tiêu */}
                            <div className="wc-table-card">
                                {/* Hàng 1: Cân nặng hiện tại và ngày ghi nhận */}
                                <div className="wc-table-row">
                                    <div className="wc-field-col">
                                        <label className="wc-field-label" htmlFor="wc-weight-val">
                                            {t('dashboard.currentWeightSection')}
                                        </label>
                                        <div className="wc-input-wrap">
                                            <input
                                                ref={weightInputRef}
                                                id="wc-weight-val"
                                                type="text"
                                                inputMode="decimal"
                                                className={`wc-input${weightError ? ' wc-input--error' : ''}`}
                                                value={weightText}
                                                placeholder={t('dashboard.weightPlaceholder')}
                                                onChange={e => { setWeightText(e.target.value); setWeightError(''); }}
                                                onBlur={handleBlurWeight}
                                                onKeyDown={e => e.key === 'Enter' && handleSave()}
                                                aria-label={t('dashboard.currentWeightSection')}
                                            />
                                            <span className="wc-unit">kg</span>
                                        </div>
                                        {weightError && (
                                            <span className="wc-field-error">{weightError}</span>
                                        )}
                                    </div>

                                    <div className="wc-field-col">
                                        <label className="wc-field-label" htmlFor="wc-weight-date">
                                            {t('dashboard.recordDate')}
                                        </label>
                                        <DatePicker
                                            id="wc-weight-date"
                                            value={weightDate}
                                            max={todayStr}
                                            onChange={setWeightDate}
                                            ariaLabel={t('dashboard.recordDate')}
                                        />
                                    </div>
                                </div>

                                <div className="wc-table-divider" />

                                {/* Hàng 2: Cân nặng mục tiêu và loại mục tiêu */}
                                <div className="wc-table-row">
                                    <div className="wc-field-col">
                                        <label className="wc-field-label" htmlFor="wc-target-val">
                                            {t('dashboard.targetWeight')}
                                        </label>
                                        <div className="wc-input-wrap">
                                            <input
                                                id="wc-target-val"
                                                type="text"
                                                inputMode="decimal"
                                                className={`wc-input${targetError ? ' wc-input--error' : ''}`}
                                                value={targetText}
                                                placeholder={t('dashboard.targetPlaceholder')}
                                                onChange={e => { setTargetText(e.target.value); setTargetError(''); }}
                                                onBlur={handleBlurTarget}
                                                onKeyDown={e => e.key === 'Enter' && handleSave()}
                                                aria-label={t('dashboard.targetWeight')}
                                            />
                                            <span className="wc-unit">kg</span>
                                        </div>
                                        {targetError && (
                                            <span className="wc-field-error">{targetError}</span>
                                        )}
                                    </div>

                                    <div className="wc-field-col" ref={goalDropdownRef}>
                                        <label className="wc-field-label" id="wc-goal-type-label">
                                            {t('dashboard.goalType')}
                                        </label>
                                        <div className="wc-input-wrap wc-input-wrap--dropdown">
                                            <button
                                                type="button"
                                                id="wc-goal-type-select"
                                                className={`wc-select-trigger ${goalDropdownOpen ? 'wc-select-trigger--open' : ''}`}
                                                onClick={() => setGoalDropdownOpen(prev => !prev)}
                                                aria-haspopup="listbox"
                                                aria-expanded={goalDropdownOpen}
                                                aria-labelledby="wc-goal-type-label"
                                            >
                                                <span className="wc-select-value">
                                                    {fitnessGoal === 1 ? (
                                                        <>
                                                            <TrendingUp size={14} className="wc-goal-icon wc-goal-icon--gain" />
                                                            <span>{t('dashboard.gainWeight')}</span>
                                                        </>
                                                    ) : fitnessGoal === 2 ? (
                                                        <>
                                                            <Minus size={14} className="wc-goal-icon wc-goal-icon--maintain" />
                                                            <span>{t('dashboard.maintainWeight')}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <TrendingDown size={14} className="wc-goal-icon wc-goal-icon--lose" />
                                                            <span>{t('dashboard.loseWeight')}</span>
                                                        </>
                                                    )}
                                                </span>
                                                <span className="wc-unit wc-unit--icon" aria-hidden="true">
                                                    <ChevronDown
                                                        size={14}
                                                        className={`wc-dropdown-chevron ${goalDropdownOpen ? 'wc-dropdown-chevron--open' : ''}`}
                                                    />
                                                </span>
                                            </button>

                                            {goalDropdownOpen && (
                                                <div className="wc-dropdown-menu" role="listbox" aria-labelledby="wc-goal-type-label">
                                                    <button
                                                        type="button"
                                                        className={`wc-dropdown-item ${fitnessGoal === 0 ? 'wc-dropdown-item--active' : ''}`}
                                                        onClick={() => {
                                                            setFitnessGoal(0);
                                                            setGoalDropdownOpen(false);
                                                        }}
                                                        role="option"
                                                        aria-selected={fitnessGoal === 0}
                                                    >
                                                        <div className="wc-dropdown-item-left">
                                                            <div className="wc-goal-badge wc-goal-badge--lose">
                                                                <TrendingDown size={13} />
                                                            </div>
                                                            <span className="wc-dropdown-item-text">{t('dashboard.loseWeight')}</span>
                                                        </div>
                                                        {fitnessGoal === 0 && <Check size={13} className="wc-dropdown-check" />}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className={`wc-dropdown-item ${fitnessGoal === 1 ? 'wc-dropdown-item--active' : ''}`}
                                                        onClick={() => {
                                                            setFitnessGoal(1);
                                                            setGoalDropdownOpen(false);
                                                        }}
                                                        role="option"
                                                        aria-selected={fitnessGoal === 1}
                                                    >
                                                        <div className="wc-dropdown-item-left">
                                                            <div className="wc-goal-badge wc-goal-badge--gain">
                                                                <TrendingUp size={13} />
                                                            </div>
                                                            <span className="wc-dropdown-item-text">{t('dashboard.gainWeight')}</span>
                                                        </div>
                                                        {fitnessGoal === 1 && <Check size={13} className="wc-dropdown-check" />}
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className={`wc-dropdown-item ${fitnessGoal === 2 ? 'wc-dropdown-item--active' : ''}`}
                                                        onClick={() => {
                                                            setFitnessGoal(2);
                                                            setGoalDropdownOpen(false);
                                                        }}
                                                        role="option"
                                                        aria-selected={fitnessGoal === 2}
                                                    >
                                                        <div className="wc-dropdown-item-left">
                                                            <div className="wc-goal-badge wc-goal-badge--maintain">
                                                                <Minus size={13} />
                                                            </div>
                                                            <span className="wc-dropdown-item-text">{t('dashboard.maintainWeight')}</span>
                                                        </div>
                                                        {fitnessGoal === 2 && <Check size={13} className="wc-dropdown-check" />}
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {/* Nút lưu thay đổi */}
                            <button
                                type="button"
                                className="wc-btn wc-btn--primary"
                                onClick={handleSave}
                                disabled={
                                    !weightText.trim() &&
                                    !targetText.trim() &&
                                    fitnessGoal === ((user?.profile?.fitnessGoal !== undefined && user?.profile?.fitnessGoal !== null) ? Number(user.profile.fitnessGoal) : (currentWeight > 0 && targetWeight > currentWeight ? 1 : 0))
                                }
                            >
                                <span>{t('dashboard.adjust')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
