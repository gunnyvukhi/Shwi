import React, { useEffect, useMemo } from 'react';
import './FullBodyMuscles.css';
import MusclesData, { type MuscleDataItem } from './MusclesData';
import StatusBox from '../../box/StatusBox/StatusBox';
import { useLanguage } from '../../../../context/LanguageContext';
import { workoutService } from '../../../../services/workoutService';
import { useUiPrefsStore } from '../../../../store/useUiPrefsStore';
import { useWorkoutStore } from '../../../../store/useWorkoutStore';
import { formatDateIso, getMondayOfWeek } from '../../../../utils/dateUtils';
import type { MuscleStatusData } from '../../../../types/workout';

export type MuscleInfo = MuscleDataItem;

/**
 * Sơ đồ cơ thể tương tác mặt trước/mặt sau hiển thị trạng thái và chỉ số của từng nhóm cơ.
 * - Input: Không có.
 * - Output: Giao diện mô hình cơ thể có thể chọn nhóm cơ, đổi góc nhìn và xem thông số chi tiết.
 */
const FullBodyMuscles: React.FC = () => {
    const { t } = useLanguage();
    const muscleGroups = useUiPrefsStore((s) => s.dashboardMuscleView);
    const setMuscleGroups = useUiPrefsStore((s) => s.setDashboardMuscleView);
    const selectedMuscle = useUiPrefsStore((s) => s.dashboardSelectedMuscle);
    const setSelectedMuscle = useUiPrefsStore((s) => s.setDashboardSelectedMuscle);

    const currentMondayIso = formatDateIso(getMondayOfWeek(0));
    const cachedWeek = useWorkoutStore((s) => s.schedulesByWeek[currentMondayIso]);
    const completedWorkouts = useWorkoutStore((s) => s.completedWorkouts);

    const analysisMap = useMemo(() => {
        if (!cachedWeek && completedWorkouts.length === 0) return {};
        const analysisList = workoutService.getMuscleAnalysis(cachedWeek, completedWorkouts);
        const map: Record<string, MuscleStatusData> = {};
        for (const item of analysisList) {
            map[item.key] = item;
        }
        return map;
    }, [cachedWeek, completedWorkouts]);

    useEffect(() => {
        if (!workoutService.hasCachedWeekSchedule(0)) {
            void workoutService.fetchWeekSchedule(0).catch((e) => {
                console.error('Failed to load muscle analysis in Dashboard:', e);
            });
        }
    }, []);

    const currentData = (MusclesData as MuscleInfo[])[selectedMuscle] || {
        key: 'chest',
        name: 'Ngực',
        intensity: 3,
        strength: 1,
        size: 3
    };

    const translatedMuscleName = t(`muscles.${currentData.key}`) || currentData.name;
    const selectedAnalysis = analysisMap[currentData.key];
    const displayIntensity = selectedAnalysis?.intensity ?? currentData.intensity;
    const displayStrength = selectedAnalysis?.strength ?? currentData.strength;
    const displaySize = selectedAnalysis?.size ?? currentData.size;
    const weeklySets = selectedAnalysis?.weeklySets ?? 0;

    /**
     * Tính danh sách class CSS màu sắc và trạng thái chọn cho từng vùng cơ trên mô hình.
     * - Input: key (mã nhóm cơ), baseClass (class gốc của SVG) và muscleIndex (chỉ số nhóm cơ).
     * - Output: Chuỗi các class CSS ghép lại để gán cho phần tử SVG.
     */
    const getMuscleClass = (key: string, baseClass: string, muscleIndex: number) => {
        const classes = [baseClass];
        const isSelected = selectedMuscle === muscleIndex;
        if (isSelected) {
            classes.push('is-selected');
        }

        const status = analysisMap[key];
        const defaultItem = MusclesData[muscleIndex];
        const intensity = status?.intensity ?? defaultItem?.intensity ?? 2;
        const strength = status?.strength ?? defaultItem?.strength ?? 2;
        const size = status?.size ?? defaultItem?.size ?? 2;

        const metrics = [intensity, strength, size];
        const goodCount = metrics.filter((v) => v >= 3).length;
        const mediumCount = metrics.filter((v) => v === 2).length;
        // Rất tốt: 2/3 chỉ số là tốt (mức 3) và 1 trung bình (mức 2), hoặc cả 3 đều tốt
        const isVeryGood = (goodCount === 2 && mediumCount === 1) || goodCount === 3;

        const isWeak = status ? (status.isWeakPoint || strength === 1) : (defaultItem?.strength === 1);

        if (isWeak) {
            classes.push('status-weak');
        } else if (isVeryGood) {
            // Chỉ nhóm cơ rất tốt (2/3 chỉ số tốt, 1 trung bình): Bổ sung màu xanh lá
            classes.push('status-optimal');
        } else {
            // Phần còn lại: giữ nguyên màu cũ
            if ((status?.weeklySets ?? 0) > 0) {
                classes.push('status-active');
            } else {
                classes.push('status-normal');
            }
        }

        return classes.join(' ');
    };

    const BACK_ONLY_MUSCLES = [9, 10, 11, 12, 13, 14];
    const FRONT_ONLY_MUSCLES = [2, 3, 4, 5, 7];

    /**
     * Chọn nhóm cơ theo chỉ số và tự động xoay sang mặt trước hoặc mặt sau nếu cần.
     * - Input: index (chỉ số của nhóm cơ trong danh sách MusclesData).
     * - Output: Không trả về (cập nhật state nhóm cơ đang chọn và góc nhìn).
     */
    const handleSelectMuscle = (index: number) => {
        setSelectedMuscle(index);
        if (BACK_ONLY_MUSCLES.includes(index)) {
            setMuscleGroups(1);
        } else if (FRONT_ONLY_MUSCLES.includes(index)) {
            setMuscleGroups(0);
        }
    };

    const handlePrevMuscle = () => {
        const total = MusclesData.length;
        const nextIndex = (selectedMuscle - 1 + total) % total;
        handleSelectMuscle(nextIndex);
    };

    const handleNextMuscle = () => {
        const total = MusclesData.length;
        const nextIndex = (selectedMuscle + 1) % total;
        handleSelectMuscle(nextIndex);
    };

    return (
        <div id="interactive_dia">
            {/* Vùng hiển thị mô hình cơ thể kèm 2 nút điều hướng trái / phải */}
            <div className="body-model-container">
                <button
                    type="button"
                    className="muscle-nav-btn muscle-nav-prev"
                    onClick={handlePrevMuscle}
                    aria-label="Previous muscle group"
                    title={t('common.previous') || 'Nhóm cơ trước'}
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="15 18 9 12 15 6" />
                    </svg>
                </button>

                {muscleGroups === 0 ? (
                    <div className="human-body" id="front">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 48.52 85.88"
                            width="48.2"
                            height="85.88"
                            className={getMuscleClass('head', 'head', 0)}
                            onClick={() => handleSelectMuscle(0)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M23.93,0C16.17,0,3.89,6.93,1,14c-4,9.82,5.12,39.64,5.12,39.64L18.83,64.24H31.52l12.2-10.61s7.73-31,3.56-40.72C44.14,5.61,31.84,0,23.93,0Z" />
                                    <polygon className="cls" points="27.92 85.88 30.83 75.96 43.78 60.73 41.05 70.38 27.92 85.88" />
                                    <polygon className="cls" points="6.05 60.73 8.97 70.64 21.92 85.88 19.19 76.22 6.05 60.73" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 105.93 41.05"
                            width="105.93"
                            height="41.05"
                            className={getMuscleClass('traps', 'traps', 1)}
                            onClick={() => handleSelectMuscle(1)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M79,0s5.19,13.39,8.35,16.73c3.44,3.63,17.18,9.57,17.18,9.57l1.45,14.75L90.53,29.68l-19.09-.42.33-16.75Z" />
                                    <path className="cls" d="M27,0s-5.2,13.39-8.36,16.73C15.19,20.36,1.45,26.3,1.45,26.3L0,41.05,15.4,29.68l19.08-.42-.32-16.75Z" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 95.02 31.99"
                            width="95.02"
                            height="31.99"
                            className={getMuscleClass('chest', 'chest', 2)}
                            onClick={() => handleSelectMuscle(2)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M14.9,0H42.7s-2.25,8.89-2.28,11.93c0,3.47,2.28,13.66,2.28,13.66L27.12,32,4.52,25.91,0,9.7Z" />
                                    <path className="cls" d="M80.11,0H52.32s2.24,8.89,2.28,11.93c0,3.47-2.28,13.66-2.28,13.66L67.89,32,90.5,25.91,95,9.7Z" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 130.8 34.12"
                            width="130.8"
                            height="34.12"
                            className={getMuscleClass('frontShoulder', 'shoulder', 3)}
                            onClick={() => handleSelectMuscle(3)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M6,2.13c-1.86,1.12-6,6.4-6,6.4V34.12L14.09,23.46s-2-8-2-10.67C12,9.55,14.09,0,14.09,0S7.84,1.05,6,2.13Z" />
                                    <path className="cls" d="M124.76,2.13c1.86,1.12,6,6.4,6,6.4V34.12L116.71,23.46s2-8,2-10.67c0-3.24-2-12.79-2-12.79S123,1.05,124.76,2.13Z" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 86.53 128.31"
                            width="86.53"
                            height="128.31"
                            className={getMuscleClass('abs', 'abs', 4)}
                            onClick={() => handleSelectMuscle(4)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="40.25 0 23.2 9.66 23.2 24.37 39.19 14.26 40.25 0" />
                                    <polygon className="cls" points="39.03 20.03 25.18 28.57 25.18 36.98 39.07 34.88 39.03 20.03" />
                                    <polygon className="cls" points="9.19 32.2 18.37 39.5 18.37 28.55 9.19 22.46 9.19 32.2" />
                                    <polygon className="cls" points="6.89 17.6 16.07 9.08 1.15 3 6.89 17.6" />
                                    <polygon className="cls" points="17.7 23.37 17.28 12.83 10.08 19.75 17.7 23.37" />
                                    <polygon className="cls" points="10.33 48.01 19.52 55.31 19.52 44.36 10.33 38.28 10.33 48.01" />
                                    <polygon className="cls" points="39.03 39.5 26.41 43.15 26.41 55.31 39.03 58.96 39.03 39.5" />
                                    <polygon className="cls" points="37.89 66.26 24.11 60.18 22.96 106.41 40.18 128.31 37.89 66.26" />
                                    <polygon className="cls" points="48.26 66.26 62.03 60.18 63.18 106.41 45.96 128.31 48.26 66.26" />
                                    <polygon className="cls" points="8.04 54.09 6.89 68.69 0 80.86 11.48 97.89 18.37 99.11 19.52 62.61 8.04 54.09" />
                                    <polygon className="cls" points="46.28 0 63.33 9.66 63.33 24.37 47.34 14.26 46.28 0" />
                                    <polygon className="cls" points="47.49 20.03 61.34 28.57 61.34 36.98 47.46 34.88 47.49 20.03" />
                                    <polygon className="cls" points="77.34 32.2 68.16 39.5 68.16 28.55 77.34 22.46 77.34 32.2" />
                                    <polygon className="cls" points="79.64 17.6 70.45 9.08 85.38 3 79.64 17.6" />
                                    <polygon className="cls" points="68.83 23.37 69.25 12.83 76.45 19.75 68.83 23.37" />
                                    <polygon className="cls" points="76.19 48.01 67.01 55.31 67.01 44.36 76.19 38.28 76.19 48.01" />
                                    <polygon className="cls" points="47.49 39.5 60.12 43.15 60.12 55.31 47.49 58.96 47.49 39.5" />
                                    <polygon className="cls" points="78.49 54.09 79.64 68.69 86.53 80.86 75.05 97.89 68.16 99.11 67.01 62.61 78.49 54.09" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 137 67.9"
                            width="137.67"
                            height="67.9"
                            className={getMuscleClass('biceps', 'bicep', 5)}
                            onClick={() => handleSelectMuscle(5)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="16.9 0 9.23 11.13 2.07 54.78 8.96 49.82 18.89 40.24 23.64 11.78 16.9 0" />
                                    <polygon className="cls" points="20.1 43.74 3.28 58.28 4.7 67.9 17.84 55.11 20.1 43.74" />
                                    <polygon className="cls" points="0.65 45.16 5.63 10.96 0 16.45 0.65 45.16" />
                                    <polygon className="cls" points="120.1 0 127.77 11.13 134.93 54.78 128.04 49.82 118.11 40.24 113.36 11.78 120.1 0" />
                                    <polygon className="cls" points="116.89 43.74 133.72 58.28 132.3 67.9 119.16 55.11 116.89 43.74" />
                                    <polygon className="cls" points="136.34 45.16 131.37 10.96 137 16.45 136.34 45.16" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 171.04 70.37"
                            width="171.04"
                            height="70.37"
                            className={getMuscleClass('forearms', 'forearm', 6)}
                            onClick={() => handleSelectMuscle(6)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="17.89 0 7.16 28.43 0 68.23 3.58 68.23 19.68 20.85 17.89 0" />
                                    <polygon className="cls" points="32.2 7.82 23.25 19.19 5.37 70.37 10.73 70.37 30.41 30.56 32.2 7.82" />
                                    <polygon className="cls" points="153.16 0 163.89 28.43 171.04 68.23 167.47 68.23 151.37 20.85 153.16 0" />
                                    <polygon className="cls" points="138.85 7.82 147.79 19.19 165.68 70.37 160.31 70.37 140.64 30.56 138.85 7.82" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 102.63 147.13"
                            width="102.63"
                            height="147.13"
                            className={getMuscleClass('quads', 'thigh', 7)}
                            onClick={() => handleSelectMuscle(7)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="42.26 46.56 21.92 13.74 37.3 115.94 42.26 46.56" />
                                    <polygon className="cls" points="20.36 21.08 11.19 38.59 13.02 73.59 24.03 106.1 27.7 68.59 20.36 21.08" />
                                    <polygon className="cls" points="20.12 14.93 0 38.38 8.05 2.13 20.12 14.93" />
                                    <polygon className="cls" points="7.52 38.59 2.01 46.09 2.01 81.09 13.02 118.6 16.69 106.1 9.35 73.59 7.52 38.59" />
                                    <line className="cls" x1="82.5" y1="85.29" x2="88.95" y2="74.63" />
                                    <polygon className="cls" points="30.01 78.75 25.86 116.1 31.37 106.1 30.01 78.75" />
                                    <polygon className="cls" points="60.37 44.43 80.71 11.61 65.33 113.81 60.37 44.43" />
                                    <polygon className="cls" points="82.27 18.95 91.44 36.45 89.61 71.46 78.6 103.97 74.93 66.46 82.27 18.95" />
                                    <polygon className="cls" points="82.5 12.79 102.63 36.25 94.58 0 82.5 12.79" />
                                    <polygon className="cls" points="95.11 36.45 100.61 43.96 100.61 78.96 89.61 116.47 85.94 103.97 93.28 71.46 95.11 36.45" />
                                    <polygon className="cls" points="72.61 76.62 76.76 113.97 71.26 103.97 72.61 76.62" />
                                    <polygon className="cls" points="23.45 136.91 30.45 121.15 29.31 117.28 17.32 117.44 16.45 121.15 23.45 136.91" />
                                    <polygon className="cls" points="17.97 136.13 14.09 119.41 12.07 138.6 15.02 134.89 17.97 136.13" />
                                    <polygon className="cls" points="36.22 128.59 36.22 116.54 28.35 136.01 29.22 147.13 36.22 128.59" />
                                    <polygon className="cls" points="79.18 134.77 72.18 119.01 73.31 115.15 85.3 115.31 86.18 119.01 79.18 134.77" />
                                    <polygon className="cls" points="84.66 133.99 88.54 117.28 90.55 136.47 87.61 132.76 84.66 133.99" />
                                    <polygon className="cls" points="66.41 126.46 66.41 114.41 74.28 133.88 73.4 145 66.41 126.46" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 93.91 88.74"
                            width="93.91"
                            height="88.74"
                            className={getMuscleClass('calves', 'calf', 8)}
                            onClick={() => handleSelectMuscle(8)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="6.14 2.13 14.14 24.77 13.51 66.89 17.39 88.74 6.54 75.72 0 34.43 2.62 16.16 6.14 2.13" />
                                    <polygon className="cls" points="21.61 82.42 19.23 49.12 20.07 33.52 26.27 10.38 29.3 27.11 27.77 42.66 23.71 52.24 21.61 82.42" />
                                    <polygon className="cls" points="87.77 0 79.77 22.63 80.4 64.76 76.52 86.61 87.36 73.59 93.91 32.3 91.29 14.02 87.77 0" />
                                    <polygon className="cls" points="72.3 80.28 74.69 46.99 73.84 31.38 67.64 8.25 64.61 24.98 66.14 40.53 70.2 50.11 72.3 80.28" />
                                </g>
                            </g>
                        </svg>
                    </div>
                ) : (
                    <div className="human-body" id="back">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 42.16 51.37"
                            width="42.16"
                            height="51.37"
                            className={getMuscleClass('head', 'head1', 0)}
                            onClick={() => handleSelectMuscle(0)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M21.09,0C13.61,0,2.86,8.41.57,15.37c-3,9.21,7,36,7,36H35.39s9.15-26.67,6.18-36C39.31,8.25,28.73,0,21.09,0Z" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 66.65 23.51"
                            width="66.65"
                            height="23.51"
                            className={getMuscleClass('traps', 'traps1', 1)}
                            onClick={() => handleSelectMuscle(1)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="19.95 0.31 13.04 9.49 0 23.51 16.82 21.77 24.03 13.06 28.84 0 19.95 0.31" />
                                    <polygon className="cls" points="46.7 0.31 53.61 9.49 66.65 23.51 49.83 21.77 42.62 13.06 37.81 0 46.7 0.31" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 65.05 67.92"
                            width="65.05"
                            height="67.92"
                            className={getMuscleClass('traps', 'upper', 1)}
                            onClick={() => handleSelectMuscle(1)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="18.07 9.6 0 11.32 7.21 32.22 12.82 46.15 28.84 67.92 28.04 0 25.14 0 18.07 9.6" />
                                    <polygon className="cls" points="46.98 9.6 65.05 11.32 57.84 32.22 52.23 46.15 36.21 67.92 37.01 0 39.91 0 46.98 9.6" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 137.71 37.44"
                            width="137.71"
                            height="37.44"
                            className={getMuscleClass('rearShoulder', 'shoulder1', 9)}
                            onClick={() => handleSelectMuscle(9)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <path className="cls" d="M16,.87c-3.77.4-16,13.72-16,13.72L2.39,37.44l12-9.58s7-4,8-7.83c1.24-4.55,4.8-20,4.8-20S19.67.49,16,.87Z" />
                                    <path className="cls" d="M121.7.87c3.77.4,16,13.72,16,13.72l-2.39,22.85-12-9.58s-7-4-8-7.83c-1.25-4.55-4.81-20-4.81-20S118,.49,121.7.87Z" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 83.07 54.42"
                            width="83.07"
                            height="54.42"
                            className={getMuscleClass('lowerBack', 'lower', 10)}
                            onClick={() => handleSelectMuscle(10)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="7.92 19.99 9.13 39.08 0 54.42 28.98 45.33 19.59 38.69 7.92 19.99" />
                                    <polygon className="cls" points="37.05 0 10.61 7.42 13.05 18.52 23.19 35.95 40.07 48.88 37.05 30.35 37.05 0" />
                                    <polygon className="cls" points="75.15 19.99 73.94 39.08 83.07 54.42 54.08 45.33 63.48 38.69 75.15 19.99" />
                                    <polygon className="cls" points="46.02 0 72.46 7.42 70.02 18.52 59.88 35.95 43 48.88 46.02 30.35 46.02 0" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 91.57 82.21"
                            width="91.57"
                            height="82.21"
                            className={getMuscleClass('back', 'lats', 11)}
                            onClick={() => handleSelectMuscle(11)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="17.27 24.75 8.44 0 0 52.15 11.66 82.21 41.3 73.5 41.3 63.06 22.07 36.94 17.27 24.75" />
                                    <polygon className="cls" points="74.3 24.75 83.13 0 91.57 52.15 79.91 82.21 50.27 73.5 50.27 63.06 69.5 36.94 74.3 24.75" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 149.35 71.49"
                            width="149.35"
                            height="71.49"
                            className={getMuscleClass('triceps', 'tricep', 12)}
                            onClick={() => handleSelectMuscle(12)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="6.3 17.69 3.04 34.34 0 52.73 3.34 71.49 14.79 35.38 26.82 14.62 28.24 0 6.3 17.69" />
                                    <polygon className="cls" points="15.59 39.71 25.41 26.92 23.77 47.15 10.08 64.92 15.59 39.71" />
                                    <polygon className="cls" points="143.05 17.69 146.3 34.34 149.35 52.73 146 71.49 134.56 35.38 122.53 14.62 121.11 0 143.05 17.69" />
                                    <polygon className="cls" points="133.75 39.71 123.94 26.92 125.58 47.15 139.27 64.92 133.75 39.71" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 212.35 67.25"
                            width="212.35"
                            height="67.25"
                            className={getMuscleClass('forearms', 'forearm1', 6)}
                            onClick={() => handleSelectMuscle(6)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="30.14 0 17.31 23.82 17 29.93 0 59.65 5.9 57.94 31.24 16.43 30.14 0" />
                                    <polygon className="cls" points="40.96 8.78 9.86 56.12 10.96 67.25 39.08 19.93 40.96 8.78" />
                                    <polygon className="cls" points="182.21 0 195.03 23.82 195.35 29.93 212.35 59.65 206.45 57.94 181.11 16.43 182.21 0" />
                                    <polygon className="cls" points="171.39 8.78 202.49 56.12 201.39 67.25 173.27 19.93 171.39 8.78" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 95.91 104.07"
                            width="95.91"
                            height="104.07"
                            className={getMuscleClass('hamstrings', 'hams', 13)}
                            onClick={() => handleSelectMuscle(13)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="7.36 0 0 42.06 2.11 52.49 6.3 84.94 15.64 67.55 21.78 7.75 9.76 12.6 7.36 0" />
                                    <polygon className="cls" points="35.77 52.77 24.27 5.82 20.67 71.03 27.86 104.07 35.77 52.77" />
                                    <polygon className="cls" points="42.61 0.97 29.79 4.85 37.92 49.29 43.67 33.64 42.61 0.97" />
                                    <polygon className="cls" points="16.89 75.33 12.03 82.99 15.43 96.53 20.79 90.05 16.89 75.33" />
                                    <polygon className="cls" points="88.55 0 95.91 42.06 93.8 52.49 89.61 84.94 80.27 67.55 74.13 7.75 86.14 12.6 88.55 0" />
                                    <polygon className="cls" points="60.15 52.77 71.64 5.82 75.24 71.03 68.05 104.07 60.15 52.77" />
                                    <polygon className="cls" points="53.3 0.97 66.12 4.85 57.99 49.29 52.24 33.64 53.3 0.97" />
                                    <polygon className="cls" points="79.02 75.33 83.88 82.99 80.48 96.53 75.13 90.05 79.02 75.33" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 81.07 45.82"
                            width="81.07"
                            height="45.82"
                            className={getMuscleClass('glutes', 'glutes', 14)}
                            onClick={() => handleSelectMuscle(14)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="31.24 0 0 11.26 4.81 45.82 35.04 37.09 38.45 28.14 31.24 0" />
                                    <polygon className="cls" points="49.83 0 81.07 11.26 76.26 45.82 46.03 37.09 42.62 28.14 49.83 0" />
                                </g>
                            </g>
                        </svg>

                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 103.43 87"
                            width="103.43"
                            height="87"
                            className={getMuscleClass('calves', 'calf1', 8)}
                            onClick={() => handleSelectMuscle(8)}
                        >
                            <g data-name="Layer 2">
                                <g data-name="Layer 1">
                                    <polygon className="cls" points="27.79 10.26 18.43 22.65 14.84 70.48 20.58 87 29.93 67 27.79 10.26" />
                                    <polygon className="cls" points="16.53 18.26 11.5 0 5.75 26.96 2.16 40 0 74.78 1.44 86.95 10.06 77.39 11.29 43.12 16.53 18.26" />
                                    <polygon className="cls" points="75.64 10.26 85 22.65 88.59 70.48 82.85 87 73.5 67 75.64 10.26" />
                                    <polygon className="cls" points="86.9 18.26 91.93 0 97.68 26.96 101.27 40 103.43 74.78 101.99 86.95 93.37 77.39 92.14 43.12 86.9 18.26" />
                                </g>
                            </g>
                        </svg>
                    </div>
                )}

                <button
                    type="button"
                    className="muscle-nav-btn muscle-nav-next"
                    onClick={handleNextMuscle}
                    aria-label="Next muscle group"
                    title={t('common.next') || 'Nhóm cơ tiếp theo'}
                >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="9 18 15 12 9 6" />
                    </svg>
                </button>
            </div>

            <div className="muscle-toggle-container">
                <button
                    type="button"
                    className={`change-btn ${muscleGroups === 0 ? 'active' : ''}`}
                    onClick={() => setMuscleGroups(0)}
                >
                    {t('muscles.frontView')}
                </button>
                <button
                    type="button"
                    className={`change-btn ${muscleGroups === 1 ? 'active' : ''}`}
                    onClick={() => setMuscleGroups(1)}
                >
                    {t('muscles.backView')}
                </button>
            </div>

            {/* Phần hiển thị tên nhóm cơ và thông số cường độ, sức mạnh, kích thước */}
            <div className="SelectedMuscleName">{translatedMuscleName}</div>
            <div className="SelectedMuscleWeeklySets">
                {weeklySets > 0
                    ? t('muscles.weeklySetsCount', { val: weeklySets })
                    : t('muscles.noSetsThisWeek')}
            </div>
            <div className="muscle-status-container">
                <div className="SelectedMuscleStatus">
                    <span className="status-label">{t('muscles.intensity')}</span>
                    <StatusBox
                        status={displayIntensity}
                        titleLst={[t('muscles.levelLow'), t('muscles.levelMedium'), t('muscles.levelHigh')]}
                    />
                </div>
                <div className="SelectedMuscleStatus">
                    <span className="status-label">{t('muscles.strength')}</span>
                    <StatusBox
                        status={displayStrength}
                        titleLst={[t('muscles.levelPoor'), t('muscles.levelGood'), t('muscles.levelVeryGood')]}
                    />
                </div>
                <div className="SelectedMuscleStatus">
                    <span className="status-label">{t('muscles.size')}</span>
                    <StatusBox
                        status={displaySize}
                        titleLst={[t('muscles.levelSmall'), t('muscles.levelMedium'), t('muscles.levelLarge')]}
                    />
                </div>
            </div>
        </div>
    );
};

export default FullBodyMuscles;
