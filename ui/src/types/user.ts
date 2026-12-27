import type { MealLogItem, NutritionTargets } from './nutrition';

export interface MovementHrZone {
    key: 'peak' | 'cardio' | 'fatBurn' | string;
    label: string;
    pct: number;
    minutes: number;
    minBpm: number;
    maxBpm: number;
}

export interface MovementSummary {
    estimatedCaloriesBurnt: number;
    stepsCalories: number;
    workoutCalories: number;
    totalActiveMinutes: number;
    maxHr: number;
    hrZones: MovementHrZone[];
}

export interface User {
    id: string;
    metrics: {
        bmi: number | null;
        bodyFat: number | null;
        createdAt: string | null;
        date: string | null;
        height: number | null;
        loggedAt: string | null;
        muscleMass: number | null;
        weight: number | null;
    };
    nutrition: {
        calories: number;
        carbs: number;
        date: string;
        fat: number;
        fiber?: number;
        mealCount: number;
        meals: MealLogItem[];
        protein: number;
        targets?: NutritionTargets;
    };
    profile: {
        age: number | null;
        yob?: number | null;
        avatarUrl: string | null;
        bio: string | null;
        createdAt?: string | null;
        email: string;
        fitnessGoal: number | null;
        gender: number | null;
        isVerified?: boolean;
        name: string;
        phone: string | null;
        role: string;
        targetCalories?: number | null;
        targetCarbs?: number | null;
        targetFat?: number | null;
        targetProtein?: number | null;
        targetSteps: number | null;
        targetWeight: number | null;
        wallpaperUrl: string | null;
    };
    sleep: {
        id: number | null,
        durationDisplay: string,
        sleepEfficiency: number,
        sleepLatencyMinutes: number,
        wasoMinutes: number,
        deepSleepMinutes: number,
        remSleepMinutes: number,
        lightSleepMinutes: number,
        timeLabel: string,
        logCount: number
    };
    steps: {
        date: string;
        intervals: {
            distanceKm: number;
            steps: number;
            timeLabel: string;
            timeWalkedMinutes: number;
        }[];
        totalDistanceKm: number;
        totalSteps: number;
        totalWalkedMinutes: number;
    };
    movement?: MovementSummary;
    weightHistory: {
        month: string;
        weight: number;
    }[];
    workoutLogs: Record<string, {
        name: string;
        time: string;
    }>;
}
