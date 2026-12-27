import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Camera,
  Edit2,
  Shield,
  User as UserIcon,
  Activity,
  Target,
  Scale,
  Ruler,
  CheckCircle2,
  AlertCircle,
  Trophy,
  Dumbbell,
  ChevronRight,
  Utensils,
  Sun,
  Moon,
  Languages,
  LogOut,
  KeyRound,
  HeartPulse,
  Flame,
  Calendar,
  Trash2,
} from 'lucide-react';
import './Profile.css';
import Header from '../../components/layout/Header';
import MobileNav from '../../components/layout/MobileNav';
import {
  ProfilePageSkeleton,
  ProfilePrListSkeleton,
  ProfileWorkoutsListSkeleton,
} from '../../components/ui/skeleton/PageSkeletons';
import { Skeleton } from '../../components/ui/skeleton/Skeleton';
import EditProfileModal from './components/EditProfileModal';
import { getThemeStyles } from '../../config/theme';
import { useLanguage } from '../../context/LanguageContext';
import { bumpUserMutationEpoch, getUserMutationEpoch, useAuthStore } from '../../store/useAuthStore';
import { useNutritionStore } from '../../store/useNutritionStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useUiPrefsStore } from '../../store/useUiPrefsStore';
import { useWorkoutStore } from '../../store/useWorkoutStore';
import { isOfflineOrNetworkError } from '../../services/apiClient';
import { enqueueOfflineMutation } from '../../services/offlineMutationQueue';
import { userService } from '../../services/userService';
import { useRealtimeBiometricsStore } from '../../store/useRealtimeBiometricsStore';
import { PATHS } from '../../routes/paths';
import { computeProfileMacroTargets } from '../../utils/nutritionEstimator';
import type { User } from '../../types/user';
import {
  diffCalendarDays,
  formatDateIso,
  formatJoinedDate,
  formatShortDate,
  getCurrentYear,
  getMondayOfWeek,
  getTodayIso,
  getWeekMondayIsoForDate,
} from '../../utils/dateUtils';
import { goalCodeToFormString } from '../../utils/numberUtils';
import {
  getInitials,
  parseProfileTab,
  resolveMediaUrl,
  validateImageMediaFile,
  type ProfileTab,
} from '../../utils/profileUtils';
import { computeBmr, computeWeightGoalProgress, getBmiInfo } from '../../utils/bodyMetricsCalculator';
import {
  computeThisWeekCompletedCount,
  computeWorkoutStreak,
  estimateSessionVolume,
  extractPersonalRecords,
} from '../../utils/workoutUtils';

const PROFILE_TABS: ProfileTab[] = ['overview', 'workouts', 'metrics', 'settings'];

interface WeightChartTooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { month?: string } }>;
  label?: string;
}

/**
 * Hiển thị hộp chú thích cân nặng khi di chuột lên biểu đồ Recharts.
 * - Input: props chính: active, payload, label từ điểm dữ liệu biểu đồ
 * - Output: giao diện hộp chú thích cân nặng hoặc null
 */
function WeightChartTooltip({ active, payload, label }: WeightChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const val = payload[0]?.value;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return (
    <div className="profile-chart-tooltip">
      <div className="profile-chart-tooltip-label">{label}</div>
      <div className="profile-chart-tooltip-val">{val.toFixed(1)} kg</div>
    </div>
  );
}

interface QuickTargetsCardProps {
  user: User;
  onSaved: (updatedUser: User) => void;
  onError: (msg: string) => void;
}

/**
 * Thẻ chỉnh sửa nhanh mục tiêu tập luyện, cân nặng mục tiêu và số bước mỗi ngày.
 * - Input: props chính: user, onSaved, onError
 * - Output: giao diện thẻ biểu mẫu cập nhật mục tiêu nhanh
 */
function QuickTargetsCard({ user, onSaved, onError }: QuickTargetsCardProps) {
  const { t } = useLanguage();
  const [fitnessGoal, setFitnessGoal] = useState<string>(() =>
    goalCodeToFormString(user.profile.fitnessGoal)
  );
  const [targetWeight, setTargetWeight] = useState<string>(() =>
    user.profile.targetWeight !== null && user.profile.targetWeight !== undefined
      ? String(user.profile.targetWeight)
      : ''
  );
  const [targetSteps, setTargetSteps] = useState<string>(() =>
    String(user.profile.targetSteps ?? 10000)
  );
  const [fieldError, setFieldError] = useState<string | null>(null);

  /**
   * Kiểm tra dữ liệu mục tiêu, cập nhật lạc quan ngay vào store/storage rồi gửi yêu cầu đồng bộ nền lên API.
   * - Input: e - sự kiện gửi biểu mẫu
   * - Output: Không trả về (cập nhật ngay và hoàn tác nếu API thất bại)
   */
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedTw = targetWeight.trim();
    let parsedTw: number | null = null;
    if (trimmedTw) {
      parsedTw = Number(trimmedTw);
      if (!Number.isFinite(parsedTw) || parsedTw < 20 || parsedTw > 300) {
        setFieldError(t('profile.errTargetWeightRange'));
        return;
      }
    }

    const parsedSteps = Number(targetSteps.trim() || '10000');
    if (!Number.isFinite(parsedSteps) || parsedSteps < 1000 || parsedSteps > 100000) {
      setFieldError(t('profile.errTargetStepsRange'));
      return;
    }

    setFieldError(null);
    const goalNum = Number(fitnessGoal);
    const roundedSteps = Math.round(parsedSteps);
    const snapshotUser = user;
    const snapshotTargets = useNutritionStore.getState().targets;
    const epochAtSave = bumpUserMutationEpoch();

    const nextUserBase: User = {
      ...user,
      profile: {
        ...user.profile,
        fitnessGoal: goalNum,
        targetWeight: parsedTw,
        targetSteps: roundedSteps,
      },
    };
    const recomputedTargets = computeProfileMacroTargets(nextUserBase);
    const optimisticUser: User = {
      ...nextUserBase,
      nutrition: {
        ...nextUserBase.nutrition,
        targets: recomputedTargets,
      },
    };

    useNutritionStore.getState().syncTargetsLocally(recomputedTargets);
    onSaved(optimisticUser);

    void userService
      .updateProfile({
        fitnessGoal: goalNum,
        targetWeight: parsedTw,
        targetSteps: roundedSteps,
      })
      .then((updated) => {
        if (getUserMutationEpoch() !== epochAtSave) return;
        useAuthStore.getState().updateUser(updated);
        useNutritionStore
          .getState()
          .syncTargetsLocally(updated.nutrition?.targets ?? computeProfileMacroTargets(updated));
      })
      .catch((err) => {
        if (isOfflineOrNetworkError(err)) {
          enqueueOfflineMutation({
            kind: 'profile.update',
            payload: {
              fitnessGoal: goalNum,
              targetWeight: parsedTw,
              targetSteps: roundedSteps,
            },
            coalesceKey: 'profile.update',
          });
          return;
        }
        if (getUserMutationEpoch() === epochAtSave) {
          useAuthStore.getState().updateUser(snapshotUser);
          useNutritionStore
            .getState()
            .syncTargetsLocally(snapshotTargets ?? computeProfileMacroTargets(snapshotUser));
        }
        const msg = err instanceof Error ? err.message : t('profile.saveError');
        onError(msg || t('profile.saveError'));
      });
  };

  return (
    <div className="profile-card-panel">
      <div className="profile-card-header">
        <h2 className="profile-panel-title">
          <Target size={18} className="profile-title-icon" aria-hidden="true" />
          <span>{t('profile.quickTargetsTitle')}</span>
        </h2>
      </div>
      <p className="profile-settings-hint">{t('profile.quickTargetsHint')}</p>

      <form className="profile-settings-form" onSubmit={handleSubmit} noValidate>
        {fieldError && (
          <p className="profile-field-error" role="alert">
            {fieldError}
          </p>
        )}

        <div className="profile-form-group">
          <label className="profile-input-label" htmlFor="settings-fitness-goal">
            {t('profile.fitnessGoal')}
          </label>
          <select
            id="settings-fitness-goal"
            className="profile-text-input"
            value={fitnessGoal}
            onChange={(e) => setFitnessGoal(e.target.value)}
          >
            <option value="0">{t('profile.goalLoseWeight')}</option>
            <option value="1">{t('profile.goalGainMuscle')}</option>
            <option value="2">{t('profile.goalMaintain')}</option>
          </select>
        </div>

        <div className="profile-settings-row-2">
          <div className="profile-form-group">
            <label className="profile-input-label" htmlFor="settings-target-weight">
              {t('profile.targetWeight')} (kg)
            </label>
            <input
              id="settings-target-weight"
              type="number"
              step="0.1"
              min={20}
              max={300}
              className="profile-text-input"
              value={targetWeight}
              onChange={(e) => setTargetWeight(e.target.value)}
              placeholder="--"
            />
          </div>

          <div className="profile-form-group">
            <label className="profile-input-label" htmlFor="settings-target-steps">
              {t('profile.dailyStepGoal')}
            </label>
            <input
              id="settings-target-steps"
              type="number"
              step="500"
              min={1000}
              max={100000}
              className="profile-text-input"
              value={targetSteps}
              onChange={(e) => setTargetSteps(e.target.value)}
            />
          </div>
        </div>

        <div className="profile-settings-actions-end">
          <button type="submit" className="profile-btn-save">
            {t('profile.saveTargetsBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ChangePasswordCardProps {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

/**
 * Thẻ cho phép người dùng đổi mật khẩu trực tiếp trong phần cài đặt.
 * - Input: props chính: onSuccess, onError
 * - Output: giao diện thẻ biểu mẫu đổi mật khẩu
 */
function ChangePasswordCard({ onSuccess, onError }: ChangePasswordCardProps) {
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  /**
   * Kiểm tra mật khẩu hiện tại, mật khẩu mới và gửi yêu cầu đổi mật khẩu lên API.
   * - Input: e - sự kiện gửi biểu mẫu
   * - Output: Không trả về (xóa trắng ô nhập và gọi onSuccess hoặc onError)
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!currentPassword) {
      setFieldError(t('profile.errCurrentPasswordRequired'));
      return;
    }
    if (newPassword.length < 6) {
      setFieldError(t('profile.errPasswordMin'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setFieldError(t('profile.errPasswordMismatch'));
      return;
    }

    setFieldError(null);
    setIsSaving(true);
    try {
      const res = await userService.changePassword({ currentPassword, newPassword });
      if (res.token) {
        useAuthStore.getState().updateAuthToken(res.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onSuccess(t('profile.passwordUpdatedSuccess'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('profile.saveError');
      onError(msg || t('profile.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="profile-card-panel">
      <div className="profile-card-header">
        <h2 className="profile-panel-title">
          <KeyRound size={18} className="profile-title-icon" aria-hidden="true" />
          <span>{t('profile.changePasswordTitle')}</span>
        </h2>
      </div>

      <form className="profile-settings-form" onSubmit={handleSubmit} noValidate>
        {fieldError && (
          <p className="profile-field-error" role="alert">
            {fieldError}
          </p>
        )}

        <div className="profile-form-group">
          <label className="profile-input-label" htmlFor="settings-current-password">
            {t('profile.currentPasswordLabel')}
          </label>
          <input
            id="settings-current-password"
            type="password"
            autoComplete="current-password"
            className="profile-text-input"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>

        <div className="profile-settings-row-2">
          <div className="profile-form-group">
            <label className="profile-input-label" htmlFor="settings-new-password">
              {t('profile.newPasswordLabel')}
            </label>
            <input
              id="settings-new-password"
              type="password"
              autoComplete="new-password"
              className="profile-text-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <div className="profile-form-group">
            <label className="profile-input-label" htmlFor="settings-confirm-password">
              {t('profile.confirmPasswordLabel')}
            </label>
            <input
              id="settings-confirm-password"
              type="password"
              autoComplete="new-password"
              className="profile-text-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
        </div>

        <div className="profile-settings-actions-end">
          <button type="submit" className="profile-btn-save" disabled={isSaving}>
            {isSaving ? t('profile.savingBtn') : t('profile.updatePasswordBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * Trang hồ sơ cá nhân hiển thị tổng quan sức khỏe, lịch sử tập luyện, chỉ số cơ thể và cài đặt tài khoản.
 * - Input: Không có
 * - Output: giao diện trang hồ sơ cá nhân đầy đủ với 4 tab
 */
export default function Profile() {
  const { t, language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseProfileTab(searchParams.get('tab'));

  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const logout = useAuthStore((state) => state.logout);

  const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
  const setDarkTheme = useThemeStore((state) => state.setDarkTheme);
  const completedWorkouts = useWorkoutStore((s) => s.completedWorkouts);
  const completedWorkoutsTotal = useWorkoutStore((s) => s.completedWorkoutsTotal);
  const completedWorkoutsHasMore = useWorkoutStore((s) => s.completedWorkoutsHasMore);
  const hasLoadedCompletedWorkouts = useWorkoutStore((s) => s.hasLoadedCompletedWorkouts);
  const isLoadingCompletedWorkouts = useWorkoutStore((s) => s.isLoadingCompletedWorkouts);
  const isLoadingMoreCompletedWorkouts = useWorkoutStore((s) => s.isLoadingMoreCompletedWorkouts);
  const savedRhr = useUiPrefsStore((s) => s.profileSavedRhr);
  const setSavedRhr = useUiPrefsStore((s) => s.setProfileSavedRhr);

  const [editModalSession, setEditModalSession] = useState<number>(0);
  const [visibleWorkoutCount, setVisibleWorkoutCount] = useState<number>(15);
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'wallpaper' | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const realtimeRhr = useRealtimeBiometricsStore((s) => s.restingHeartRate);
  const optimisticRhr = useRealtimeBiometricsStore((s) => s.optimisticRhr);
  const retainBiometricsStreams = useRealtimeBiometricsStore((s) => s.retainStreams);
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const tabButtonRefs = useRef<Partial<Record<ProfileTab, HTMLButtonElement | null>>>({});

  /**
   * Hiển thị thông báo nổi tạm thời ở đầu trang và tự động ẩn sau 3,5 giây.
   * - Input: type ('success' | 'error'), text (nội dung thông báo)
   * - Output: Không trả về (cập nhật state toastMessage)
   */
  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    void useAuthStore.getState().refreshUserSilent();
    void useWorkoutStore.getState().fetchCompletedWorkouts(true);
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;
    return retainBiometricsStreams(user.id);
  }, [user?.id, retainBiometricsStreams]);

  /**
   * Chuyển tab đang xem bằng cách cập nhật tham số truy vấn trên URL.
   * - Input: tab - mã tab hồ sơ cần mở
   * - Output: Không trả về (cập nhật searchParams)
   */
  const setActiveTab = (tab: ProfileTab) => {
    if (tab === 'overview') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  /**
   * Hỗ trợ chuyển đổi giữa các tab bằng phím mũi tên trái/phải, Home và End.
   * - Input: e (sự kiện bàn phím), currentIndex (chỉ số tab đang chọn)
   * - Output: Không trả về (chuyển tab và đưa tiêu điểm sang nút tab mới)
   */
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % PROFILE_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + PROFILE_TABS.length) % PROFILE_TABS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = PROFILE_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetTab = PROFILE_TABS[nextIndex];
      setActiveTab(targetTab);
      tabButtonRefs.current[targetTab]?.focus();
    }
  };

  /**
   * Kiểm tra định dạng/dung lượng ảnh và tải ảnh đại diện hoặc ảnh bìa lên máy chủ.
   * - Input: e (sự kiện chọn file ảnh), type ('avatar' | 'wallpaper')
   * - Output: Không trả về (cập nhật người dùng và hiển thị thông báo kết quả)
   */
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'avatar' | 'wallpaper'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mediaErr = validateImageMediaFile(file);
    if (mediaErr === 'invalidType') {
      showToast('error', t('profile.uploadTypeError'));
      e.target.value = '';
      return;
    }
    if (mediaErr === 'tooLarge') {
      showToast('error', t('profile.uploadSizeError'));
      e.target.value = '';
      return;
    }

    setUploadingMedia(type);
    try {
      const res = await userService.uploadMedia(file, type);
      updateUser(res.user);
      if (type === 'wallpaper') {
        setFailedCoverUrl(null);
      } else {
        setFailedAvatarUrl(null);
      }
      showToast('success', t('profile.uploadSuccess'));
    } catch (err) {
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: string }).code
          : undefined;
      if (errCode === 'CLOUDINARY_NOT_CONFIGURED') {
        showToast('error', t('profile.cloudinaryNotConfigured'));
      } else {
        const msg = err instanceof Error ? err.message : t('profile.uploadError');
        showToast('error', msg || t('profile.uploadError'));
      }
    } finally {
      setUploadingMedia(null);
      e.target.value = '';
    }
  };

  /**
   * Xóa ảnh đại diện hoặc ảnh bìa ngay trên giao diện và đồng bộ ngầm lên máy chủ.
   * - Input: type ('avatar' | 'wallpaper')
   * - Output: Không trả về (cập nhật hồ sơ lạc quan và hoàn tác nếu lỗi)
   */
  const handleRemoveMedia = (type: 'avatar' | 'wallpaper') => {
    if (uploadingMedia !== null || !user) return;
    const snapshotUser = user;
    const epochAtSave = bumpUserMutationEpoch();

    const optimisticUser: User = {
      ...user,
      profile: {
        ...user.profile,
        ...(type === 'wallpaper' ? { wallpaperUrl: null } : { avatarUrl: null }),
      },
    };
    updateUser(optimisticUser);
    if (type === 'wallpaper') setFailedCoverUrl(null);
    else setFailedAvatarUrl(null);
    showToast('success', t('profile.removeMediaSuccess'));

    void userService
      .deleteMedia(type)
      .then((updated) => {
        if (getUserMutationEpoch() === epochAtSave) {
          updateUser(updated);
        }
      })
      .catch((err) => {
        if (isOfflineOrNetworkError(err)) {
          enqueueOfflineMutation({
            kind: 'profile.deleteMedia',
            mediaType: type,
            coalesceKey: `profile.media:${type}`,
          });
          return;
        }
        if (getUserMutationEpoch() === epochAtSave) {
          updateUser(snapshotUser);
        }
        const msg = err instanceof Error ? err.message : t('profile.removeMediaError');
        showToast('error', msg || t('profile.removeMediaError'));
      });
  };

  // Thông tin hồ sơ và chỉ số đã tổng hợp
  const displayName = user?.profile?.name?.trim() || 'Athlete';
  const email = user?.profile?.email || '--';
  const rawRole = (user?.profile?.role || 'athlete').toLowerCase();
  const roleLabel =
    rawRole === 'admin'
      ? t('profile.roleAdmin')
      : rawRole === 'trainer' || rawRole === 'coach'
        ? t('profile.roleTrainer')
        : t('profile.roleAthlete');
  const isVerified = Boolean(user?.profile?.isVerified);
  const dateLocale = t('dashboard.dateLocale') === 'vi-VN' ? 'vi-VN' : 'en-US';
  const joinedFormatted = formatJoinedDate(user?.profile?.createdAt, dateLocale);
  const bio = user?.profile?.bio?.trim() || '';

  const resolvedCoverUrl = resolveMediaUrl(user?.profile?.wallpaperUrl, 'wallpaper');
  const coverUrl =
    resolvedCoverUrl && resolvedCoverUrl !== failedCoverUrl ? resolvedCoverUrl : null;
  const resolvedAvatarUrl = resolveMediaUrl(user?.profile?.avatarUrl, 'avatar');
  const avatarUrl =
    resolvedAvatarUrl && resolvedAvatarUrl !== failedAvatarUrl ? resolvedAvatarUrl : null;

  const weight = user?.metrics?.weight ?? null;
  const height = user?.metrics?.height ?? null;
  const bmi = user?.metrics?.bmi ?? null;
  const bodyFat = user?.metrics?.bodyFat ?? null;
  const muscleMass = user?.metrics?.muscleMass ?? null;
  const targetWeight = user?.profile?.targetWeight ?? null;
  const targetSteps = user?.profile?.targetSteps ?? 10000;
  const fitnessGoalCode = user?.profile?.fitnessGoal ?? 0;

  const resolvedRhr = realtimeRhr?.bpm ?? optimisticRhr ?? savedRhr;
  const isLiveRhr = Boolean(realtimeRhr?.bpm);

  const bmiInfo = useMemo(() => getBmiInfo(bmi), [bmi]);
  const computedBmr = useMemo(
    () => computeBmr(weight, height, user?.profile?.age, user?.profile?.gender),
    [weight, height, user?.profile?.age, user?.profile?.gender]
  );

  const todayIso = getTodayIso();
  const liveDailyNutrition = useNutritionStore((s) => s.dailyByDate[todayIso]);
  const liveNutritionTargets = useNutritionStore((s) => s.targets);
  const profileMacroTargets = useMemo(() => computeProfileMacroTargets(user), [user]);
  const macroTargets = useMemo(
    () => liveNutritionTargets ?? liveDailyNutrition?.targets ?? profileMacroTargets,
    [liveNutritionTargets, liveDailyNutrition?.targets, profileMacroTargets]
  );
  const todayNutritionCalories = Math.round(liveDailyNutrition?.calories ?? user?.nutrition?.calories ?? 0);
  const todayProtein = Math.round(liveDailyNutrition?.protein ?? user?.nutrition?.protein ?? 0);
  const todayCarbs = Math.round(liveDailyNutrition?.carbs ?? user?.nutrition?.carbs ?? 0);
  const todayFat = Math.round(liveDailyNutrition?.fat ?? user?.nutrition?.fat ?? 0);
  const todayMealsCount = liveDailyNutrition?.mealCount ?? user?.nutrition?.mealCount ?? 0;
  const calorieGoalPct =
    macroTargets.calories > 0
      ? Math.min(100, Math.round((todayNutritionCalories / macroTargets.calories) * 100))
      : 0;

  const todaySteps = user?.steps?.totalSteps ?? 0;
  const stepsPct = targetSteps > 0 ? Math.min(100, Math.round((todaySteps / targetSteps) * 100)) : 0;

  // Thống kê buổi tập tính toán từ lịch sử
  const totalCompletedWorkouts = Math.max(completedWorkoutsTotal, completedWorkouts.length);
  const streakDays = useMemo(() => computeWorkoutStreak(completedWorkouts), [completedWorkouts]);
  const thisWeekCompletedCount = useMemo(
    () => computeThisWeekCompletedCount(completedWorkouts),
    [completedWorkouts]
  );
  const weeklyWorkoutPct = Math.min(100, Math.round((thisWeekCompletedCount / 5) * 100));
  const personalRecords = useMemo(
    () => extractPersonalRecords(completedWorkouts, 6),
    [completedWorkouts]
  );

  const weightProgress = useMemo(
    () =>
      computeWeightGoalProgress({
        currentWeight: weight,
        targetWeight,
        fitnessGoal: fitnessGoalCode,
        weightHistory: user?.weightHistory,
      }),
    [weight, targetWeight, fitnessGoalCode, user?.weightHistory]
  );

  const validWeightHistory = useMemo(() => {
    const raw = Array.isArray(user?.weightHistory) ? user.weightHistory : [];
    return raw.filter((pt) => Number.isFinite(pt.weight) && pt.weight > 0);
  }, [user]);

  const weightDelta = useMemo(() => {
    if (validWeightHistory.length < 2) return null;
    const first = validWeightHistory[0].weight;
    const last = validWeightHistory[validWeightHistory.length - 1].weight;
    return Number((last - first).toFixed(1));
  }, [validWeightHistory]);

  const genderLabel =
    user?.profile?.gender === 1
      ? t('profile.genderFemale')
      : user?.profile?.gender === 2
        ? t('profile.genderOther')
        : t('profile.genderMale');

  const fitnessGoalLabel =
    fitnessGoalCode === 1
      ? t('profile.goalGainMuscle')
      : fitnessGoalCode === 2
        ? t('profile.goalMaintain')
        : t('profile.goalLoseWeight');

  const resolvedAge =
    user?.profile?.age ??
    (user?.profile?.yob ? getCurrentYear() - user.profile.yob : null);

  const handleOpenEditModal = () => {
    setEditModalSession((prev) => prev + 1);
  };

  const tabMeta: Array<{ id: ProfileTab; label: string }> = [
    { id: 'overview', label: t('profile.overviewTab') },
    { id: 'workouts', label: t('profile.workoutsTab') },
    { id: 'metrics', label: t('profile.metricsTab') },
    { id: 'settings', label: t('profile.settingsTab') },
  ];

  const handleLogout = () => {
    logout();
    navigate(PATHS.LOGIN);
  };

  const showWorkoutsSkeleton = !hasLoadedCompletedWorkouts && (isLoadingCompletedWorkouts || completedWorkouts.length === 0);

  return (
    <div
      className={`profile-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
    >
      <Header activeNav="profile" />

      <main className="profile-main-container">
        {!user ? (
          <ProfilePageSkeleton tab={activeTab} />
        ) : (
          <>
        {toastMessage && (
          <div
            className={`profile-toast-message ${toastMessage.type === 'success' ? 'profile-toast-success' : 'profile-toast-error'}`}
            role={toastMessage.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            {toastMessage.type === 'success' ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : (
              <AlertCircle size={18} aria-hidden="true" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        )}

        {/* THẺ THÔNG TIN CHÍNH CỦA HỒ SƠ */}
        <section className="profile-hero-card" aria-label={t('profile.title')}>
          <div className="profile-cover-wrap">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt={t('profile.coverAlt', { name: displayName })}
                className="profile-cover-img"
                onError={() => setFailedCoverUrl(coverUrl)}
              />
            ) : (
              <div className="profile-cover-fallback" aria-hidden="true" />
            )}

            <div className="profile-cover-actions">
              <label className="profile-cover-upload-btn" tabIndex={-1}>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => handleFileUpload(e, 'wallpaper')}
                  disabled={uploadingMedia !== null}
                />
                <Camera size={15} aria-hidden="true" />
                <span>
                  {uploadingMedia === 'wallpaper' ? t('profile.uploading') : t('profile.changeCover')}
                </span>
              </label>

              {coverUrl && (
                <button
                  type="button"
                  className="profile-cover-remove-btn"
                  onClick={() => handleRemoveMedia('wallpaper')}
                  disabled={uploadingMedia !== null}
                  aria-label={t('profile.removeCover')}
                  title={t('profile.removeCover')}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="profile-overlay-body">
            <div className="profile-avatar-row">
              <div className="profile-avatar-wrapper">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={t('profile.avatarAlt', { name: displayName })}
                    className="profile-avatar-img"
                    onError={() => setFailedAvatarUrl(avatarUrl)}
                  />
                ) : (
                  <div
                    className="profile-avatar-fallback"
                    aria-label={t('profile.avatarAlt', { name: displayName })}
                  >
                    {getInitials(displayName)}
                  </div>
                )}

                <label
                  className="profile-avatar-upload-badge"
                  title={t('profile.changeAvatar')}
                  aria-label={t('profile.changeAvatar')}
                >
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handleFileUpload(e, 'avatar')}
                    disabled={uploadingMedia !== null}
                  />
                  <Camera size={15} aria-hidden="true" />
                </label>
              </div>

              <div className="profile-user-info">
                <div className="profile-name-row">
                  <div className="profile-identity-block">
                    <div className="profile-title-cluster">
                      <h1 className="profile-display-name">{displayName}</h1>
                      <span className="profile-role-tag">{roleLabel}</span>
                      <span
                        className={`profile-verified-badge ${isVerified ? 'is-verified' : 'is-unverified'}`}
                      >
                        {isVerified ? (
                          <CheckCircle2 size={13} aria-hidden="true" />
                        ) : (
                          <AlertCircle size={13} aria-hidden="true" />
                        )}
                        <span>
                          {isVerified ? t('profile.verifiedBadge') : t('profile.unverifiedBadge')}
                        </span>
                      </span>
                    </div>

                    <div className="profile-user-handle">
                      <span>{email}</span>
                      {joinedFormatted && (
                        <>
                          <span aria-hidden="true">•</span>
                          <span>{t('profile.memberSince', { date: joinedFormatted })}</span>
                        </>
                      )}
                    </div>

                    {bio ? (
                      <p className="profile-bio-description">{bio}</p>
                    ) : (
                      <button
                        type="button"
                        className="profile-bio-placeholder-btn"
                        onClick={handleOpenEditModal}
                      >
                        {t('profile.bioEmptyPrompt')}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="profile-edit-btn"
                    onClick={handleOpenEditModal}
                  >
                    <Edit2 size={15} aria-hidden="true" />
                    <span>{t('profile.editProfile')}</span>
                  </button>
                </div>

                {/* Thanh thống kê nhanh của người tập */}
                <div className="profile-hero-stats-row">
                  <button
                    type="button"
                    className="profile-hero-stat-btn"
                    onClick={() => setActiveTab('workouts')}
                  >
                    <span className="profile-hero-stat-num">
                      {showWorkoutsSkeleton ? <Skeleton width="2.2rem" height="1.5rem" variant="text" /> : totalCompletedWorkouts}
                    </span>
                    <span className="profile-hero-stat-label">{t('profile.statWorkouts')}</span>
                  </button>
                  <button
                    type="button"
                    className="profile-hero-stat-btn"
                    onClick={() => setActiveTab('workouts')}
                  >
                    <span className="profile-hero-stat-num">
                      {showWorkoutsSkeleton ? <Skeleton width="2.2rem" height="1.5rem" variant="text" /> : streakDays}
                    </span>
                    <span className="profile-hero-stat-label">{t('profile.statStreak')}</span>
                  </button>
                  <button
                    type="button"
                    className="profile-hero-stat-btn"
                    onClick={() => setActiveTab('workouts')}
                  >
                    <span className="profile-hero-stat-num">
                      {showWorkoutsSkeleton ? <Skeleton width="2.2rem" height="1.5rem" variant="text" /> : personalRecords.length}
                    </span>
                    <span className="profile-hero-stat-label">{t('profile.statPRs')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* THANH CHUYỂN TAB HỖ TRỢ ĐIỀU HƯỚNG BÀN PHÍM */}
        <div
          className="profile-tabs-bar"
          role="tablist"
          aria-label={t('profile.tabsAriaLabel')}
        >
          {tabMeta.map((tabItem, idx) => {
            const isSelected = activeTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                ref={(el) => {
                  tabButtonRefs.current[tabItem.id] = el;
                }}
                id={`profile-tab-${tabItem.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`profile-panel-${tabItem.id}`}
                tabIndex={isSelected ? 0 : -1}
                className={`profile-tab-btn ${isSelected ? 'active' : ''}`}
                onClick={() => setActiveTab(tabItem.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>

        {/* NỘI DUNG TAB 1: TỔNG QUAN */}
        {activeTab === 'overview' && (
          <section
            id="profile-panel-overview"
            role="tabpanel"
            aria-labelledby="profile-tab-overview"
            className="profile-grid-layout"
          >
            <div className="profile-main-col">
              {/* Chỉ số cơ thể */}
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <Scale size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.bodyMetricsTitle')}</span>
                  </h2>
                  <button
                    type="button"
                    className="profile-link-btn"
                    onClick={handleOpenEditModal}
                  >
                    <Edit2 size={14} aria-hidden="true" />
                    <span>{t('profile.updateMetricsBtn')}</span>
                  </button>
                </div>

                <div className="profile-metrics-4grid">
                  <div className="profile-metric-box">
                    <div className="profile-metric-icon-wrap">
                      <Scale size={17} aria-hidden="true" />
                    </div>
                    <div className="profile-metric-label">{t('profile.currentWeight')}</div>
                    <div className="profile-metric-value">
                      {weight !== null ? weight.toFixed(1) : '--'}
                      {weight !== null && <span className="profile-metric-unit">kg</span>}
                    </div>
                  </div>

                  <div className="profile-metric-box">
                    <div className="profile-metric-icon-wrap">
                      <Ruler size={17} aria-hidden="true" />
                    </div>
                    <div className="profile-metric-label">{t('profile.height')}</div>
                    <div className="profile-metric-value">
                      {height !== null ? Math.round(height) : '--'}
                      {height !== null && <span className="profile-metric-unit">cm</span>}
                    </div>
                  </div>

                  <div className="profile-metric-box">
                    <div className="profile-metric-icon-wrap">
                      <Target size={17} aria-hidden="true" />
                    </div>
                    <div className="profile-metric-label">{t('profile.targetWeight')}</div>
                    <div className="profile-metric-value">
                      {targetWeight !== null ? targetWeight.toFixed(1) : '--'}
                      {targetWeight !== null && <span className="profile-metric-unit">kg</span>}
                    </div>
                  </div>

                  <div className="profile-metric-box">
                    <div className="profile-metric-icon-wrap">
                      <Activity size={17} aria-hidden="true" />
                    </div>
                    <div className="profile-metric-label">{t('profile.bmi')}</div>
                    <div className="profile-metric-value">{bmi !== null ? bmi.toFixed(1) : '--'}</div>
                    <div className="profile-bmi-tag">
                      {bmiInfo ? t(`profile.${bmiInfo.categoryKey}`) : t('profile.notSet')}
                    </div>
                  </div>
                </div>

                {bmiInfo && (
                  <div className="profile-bmi-spectrum">
                    <div className="profile-bmi-spectrum-header">
                      <span>{t(`profile.${bmiInfo.categoryKey}`)}</span>
                      <span>{t('profile.bmiHealthyRange')}</span>
                    </div>
                    <div className="profile-bmi-spectrum-track" aria-hidden="true">
                      <span className="bmi-healthy-band" />
                      <span
                        className="profile-bmi-marker"
                        style={{ left: `${bmiInfo.spectrumPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Tóm tắt dinh dưỡng hôm nay */}
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <Utensils size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>
                      {t('profile.todayNutritionTitle')} {t('profile.todayNutritionHighlight')}
                    </span>
                  </h2>
                  <button
                    type="button"
                    className="profile-link-btn"
                    onClick={() => navigate(PATHS.NUTRITION)}
                  >
                    <Utensils size={14} aria-hidden="true" />
                    <span>{t('profile.openNutritionBtn')}</span>
                  </button>
                </div>

                <div className="profile-goal-item">
                  <div className="profile-goal-header">
                    <span className="profile-goal-title">
                      {t('profile.nutritionMealsLogged', { val: todayMealsCount })}
                    </span>
                    <span className="profile-goal-subtext">
                      {todayNutritionCalories} / {macroTargets.calories} kcal ({calorieGoalPct}%)
                    </span>
                  </div>
                  <div className="profile-progress-track">
                    <div
                      className="profile-progress-fill"
                      style={{ width: `${calorieGoalPct}%` }}
                    />
                  </div>
                </div>

                <div className="profile-nutrition-macros-row">
                  <div className="profile-nutrition-macro-box">
                    <span className="profile-metric-label">{t('nutrition.proteinLabel')}</span>
                    <span className="profile-nutrition-macro-val">
                      {todayProtein}g <small>/ {macroTargets.protein}g</small>
                    </span>
                  </div>
                  <div className="profile-nutrition-macro-box">
                    <span className="profile-metric-label">{t('nutrition.carbsLabel')}</span>
                    <span className="profile-nutrition-macro-val">
                      {todayCarbs}g <small>/ {macroTargets.carbs}g</small>
                    </span>
                  </div>
                  <div className="profile-nutrition-macro-box">
                    <span className="profile-metric-label">{t('nutrition.fatLabel')}</span>
                    <span className="profile-nutrition-macro-val">
                      {todayFat}g <small>/ {macroTargets.fat}g</small>
                    </span>
                  </div>
                </div>
              </div>

              {/* Các mục tiêu đang theo dõi */}
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <Target size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.activeGoalsTitle')}</span>
                  </h2>
                </div>

                {weightProgress && (
                  <div className="profile-goal-item">
                    <div className="profile-goal-header">
                      <span className="profile-goal-title">{t('profile.goalWeightTitle')}</span>
                      <span className="profile-goal-subtext">
                        {weightProgress.reached
                          ? t('profile.goalWeightReached')
                          : weightProgress.mode === 'lose'
                            ? t('profile.goalWeightToLose', { val: weightProgress.remainingKg })
                            : weightProgress.mode === 'gain'
                              ? t('profile.goalWeightToGain', { val: weightProgress.remainingKg })
                              : t('profile.goalWeightDelta', { val: weightProgress.remainingKg })}
                      </span>
                    </div>
                    <div className="profile-progress-track">
                      <div
                        className="profile-progress-fill"
                        style={{ width: `${weightProgress.pct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="profile-goal-item">
                  <div className="profile-goal-header">
                    <span className="profile-goal-title">{t('profile.goalStepsTitle')}</span>
                    <span className="profile-goal-subtext">
                      {t('profile.goalStepsSub', {
                        current: todaySteps.toLocaleString(dateLocale),
                        target: targetSteps.toLocaleString(dateLocale),
                      })}
                    </span>
                  </div>
                  <div className="profile-progress-track">
                    <div
                      className="profile-progress-fill"
                      style={{ width: `${stepsPct}%` }}
                    />
                  </div>
                </div>

                <div className="profile-goal-item">
                  <div className="profile-goal-header">
                    <span className="profile-goal-title">{t('profile.goalWeeklyWorkoutsTitle')}</span>
                    <span className="profile-goal-subtext">
                      {t('profile.goalWeeklyWorkoutsSub', { val: thisWeekCompletedCount })}
                    </span>
                  </div>
                  <div className="profile-progress-track">
                    <div
                      className="profile-progress-fill"
                      style={{ width: `${weeklyWorkoutPct}%` }}
                    />
                  </div>
                </div>

                <div className="profile-goal-item">
                  <div className="profile-goal-header">
                    <span className="profile-goal-title">{t('profile.goalNutritionTitle')}</span>
                    <span className="profile-goal-subtext">
                      {t('profile.goalNutritionSub', {
                        current: todayNutritionCalories,
                        target: macroTargets.calories,
                      })}
                    </span>
                  </div>
                  <div className="profile-progress-track">
                    <div
                      className="profile-progress-fill"
                      style={{ width: `${calorieGoalPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Cột bên phải */}
            <div className="profile-side-col">
              {/* Kỷ lục cá nhân */}
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <Trophy size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.personalRecordsTitle')}</span>
                  </h2>
                </div>

                {showWorkoutsSkeleton ? (
                  <ProfilePrListSkeleton />
                ) : personalRecords.length > 0 ? (
                  <div className="profile-pb-stack">
                    {personalRecords.slice(0, 4).map((pr) => (
                      <div className="profile-pb-card" key={pr.id}>
                        <div className="profile-pb-left">
                          <div className="profile-pb-icon">
                            <Trophy size={16} aria-hidden="true" />
                          </div>
                          <div>
                            <h3 className="profile-pb-name">{pr.name}</h3>
                            <p className="profile-pb-date">
                              {t('profile.prRepsSub', { sets: pr.sets, reps: pr.reps })}
                              {pr.date ? ` • ${formatShortDate(pr.date, dateLocale)}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="profile-pb-val">{pr.weightKg} kg</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="profile-empty-state">
                    <Trophy size={26} className="profile-empty-icon" aria-hidden="true" />
                    <p className="profile-empty-title">{t('profile.prEmptyTitle')}</p>
                    <p className="profile-empty-desc">{t('profile.prEmptyDesc')}</p>
                    <button
                      type="button"
                      className="profile-link-btn"
                      onClick={() => navigate(PATHS.WORKOUTS)}
                    >
                      <span>{t('profile.goToWorkoutsBtn')}</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {/* Thông số chi tiết của người tập */}
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <UserIcon size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.athleteSpecsTitle')}</span>
                  </h2>
                </div>

                <dl className="profile-detail-list">
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.fullName')}</dt>
                    <dd className="profile-detail-val">{displayName}</dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.email')}</dt>
                    <dd className="profile-detail-val">{email}</dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.phone')}</dt>
                    <dd className="profile-detail-val">
                      {user?.profile?.phone?.trim() ? user.profile.phone : t('profile.notSet')}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.gender')}</dt>
                    <dd className="profile-detail-val">{genderLabel}</dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.age')}</dt>
                    <dd className="profile-detail-val">
                      {resolvedAge !== null
                        ? `${t('profile.ageYears', { val: resolvedAge })}${user?.profile?.yob ? ` (${user.profile.yob})` : ''}`
                        : t('profile.notSet')}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.fitnessGoal')}</dt>
                    <dd className="profile-detail-val">{fitnessGoalLabel}</dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.bodyFat')}</dt>
                    <dd className="profile-detail-val">
                      {bodyFat !== null ? `${bodyFat}%` : t('profile.notSet')}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.muscleMass')}</dt>
                    <dd className="profile-detail-val">
                      {muscleMass !== null ? `${muscleMass} kg` : t('profile.notSet')}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.rhr')}</dt>
                    <dd className="profile-detail-val">
                      {resolvedRhr !== null ? (
                        <span className="profile-rhr-val">
                          {resolvedRhr} bpm
                          {isLiveRhr && (
                            <span className="profile-live-pill">{t('profile.rhrLive')}</span>
                          )}
                        </span>
                      ) : (
                        t('profile.notSet')
                      )}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.bmr')}</dt>
                    <dd className="profile-detail-val">
                      {computedBmr !== null
                        ? `${computedBmr.toLocaleString(dateLocale)} ${t('profile.kcalDayUnit')}`
                        : t('profile.notSet')}
                    </dd>
                  </div>
                  <div className="profile-detail-row">
                    <dt className="profile-detail-label">{t('profile.dailyStepGoal')}</dt>
                    <dd className="profile-detail-val">
                      {targetSteps.toLocaleString(dateLocale)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>
        )}

        {/* NỘI DUNG TAB 2: BUỔI TẬP */}
        {activeTab === 'workouts' && (
          <section
            id="profile-panel-workouts"
            role="tabpanel"
            aria-labelledby="profile-tab-workouts"
          >
            <div className="profile-card-panel">
              <div className="profile-card-header">
                <div>
                  <h2 className="profile-panel-title">
                    <Dumbbell size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.recentSessionsTitle')}</span>
                  </h2>
                  <p className="profile-panel-subtitle">{t('profile.recentSessionsSubtitle')}</p>
                </div>
                <button
                  type="button"
                  className="profile-link-btn"
                  onClick={() => navigate(PATHS.WORKOUTS)}
                >
                  <span>{t('profile.viewWorkoutPlan')}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>

              <div className="profile-metrics-4grid profile-workouts-kpis">
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.statWorkouts')}</div>
                  <div className="profile-metric-value">
                    {showWorkoutsSkeleton ? <Skeleton width="2.4rem" height="1.65rem" variant="text" /> : totalCompletedWorkouts}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.thisWeekWorkoutsStat')}</div>
                  <div className="profile-metric-value">
                    {showWorkoutsSkeleton ? <Skeleton width="2.4rem" height="1.65rem" variant="text" /> : thisWeekCompletedCount}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.statStreak')}</div>
                  <div className="profile-metric-value">
                    {showWorkoutsSkeleton ? <Skeleton width="2.4rem" height="1.65rem" variant="text" /> : streakDays}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.statPRs')}</div>
                  <div className="profile-metric-value">
                    {showWorkoutsSkeleton ? <Skeleton width="2.4rem" height="1.65rem" variant="text" /> : personalRecords.length}
                  </div>
                </div>
              </div>

              {showWorkoutsSkeleton ? (
                <ProfileWorkoutsListSkeleton />
              ) : completedWorkouts.length === 0 ? (
                <div className="profile-empty-state">
                  <Dumbbell size={28} className="profile-empty-icon" aria-hidden="true" />
                  <p className="profile-empty-title">{t('profile.workoutsEmptyTitle')}</p>
                  <p className="profile-empty-desc">{t('profile.workoutsEmptyDesc')}</p>
                  <button
                    type="button"
                    className="profile-edit-btn"
                    onClick={() => navigate(PATHS.WORKOUTS)}
                  >
                    <span>{t('profile.goToWorkoutsBtn')}</span>
                  </button>
                </div>
              ) : (
                <div className="profile-workout-list">
                  {completedWorkouts.slice(0, visibleWorkoutCount).map((w) => {
                    const details = Array.isArray(w.details) ? w.details : [];
                    const totalVolume = estimateSessionVolume(w);
                    const dateIso = (w.workoutDate || w.createdAt || '').slice(0, 10);
                    const targetMondayIso = dateIso ? getWeekMondayIsoForDate(dateIso) : null;
                    const currentMondayIso = formatDateIso(getMondayOfWeek(0));
                    const returnWeekOffset = targetMondayIso
                      ? Math.round(diffCalendarDays(currentMondayIso, targetMondayIso) / 7)
                      : undefined;
                    const returnDayIndex =
                      targetMondayIso && dateIso
                        ? Math.max(0, Math.min(6, diffCalendarDays(targetMondayIso, dateIso)))
                        : undefined;
                    return (
                      <button
                        type="button"
                        key={w.id}
                        className="profile-workout-item"
                        onClick={() =>
                          navigate(PATHS.WORKOUTS, {
                            state:
                              returnWeekOffset !== undefined && returnDayIndex !== undefined
                                ? { returnWeekOffset, returnDayIndex }
                                : undefined,
                          })
                        }
                      >
                        <div className="profile-workout-icon">
                          <Dumbbell size={20} aria-hidden="true" />
                        </div>

                        <div className="profile-workout-info">
                          <div className="profile-workout-name">{w.workoutName}</div>
                          <div className="profile-workout-date">
                            <Calendar size={12} aria-hidden="true" />
                            <span>{formatShortDate(w.workoutDate || w.createdAt, dateLocale)}</span>
                          </div>
                          {details.length > 0 && (
                            <div className="profile-workout-chips">
                              {details.slice(0, 4).map((d) => (
                                <span key={d.id} className="profile-workout-chip">
                                  {d.exercise?.name || `#${d.exerciseId}`}
                                </span>
                              ))}
                              {details.length > 4 && (
                                <span className="profile-workout-chip is-more">
                                  +{details.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="profile-workout-stats">
                          <div className="profile-workout-stat-group">
                            <div className="profile-workout-stat-label">
                              {t('profile.sessionExercises')}
                            </div>
                            <p className="profile-workout-stat-val">{details.length}</p>
                          </div>
                          <div className="profile-workout-stat-group">
                            <div className="profile-workout-stat-label">
                              {t('profile.sessionDuration')}
                            </div>
                            <p className="profile-workout-stat-val">
                              {w.durationMinutes} {t('profile.minutesShort')}
                            </p>
                          </div>
                          {totalVolume > 0 && (
                            <div className="profile-workout-stat-group">
                              <div className="profile-workout-stat-label">
                                {t('profile.sessionVolume')}
                              </div>
                              <p className="profile-workout-stat-val">
                                {totalVolume.toLocaleString(dateLocale)} kg
                              </p>
                            </div>
                          )}
                          <ChevronRight size={18} className="profile-workout-arrow" aria-hidden="true" />
                        </div>
                      </button>
                    );
                  })}

                  {(completedWorkouts.length > visibleWorkoutCount || completedWorkoutsHasMore) && (
                    <div className="profile-workouts-pagination">
                      <span className="profile-workouts-count">
                        {t('profile.showingWorkoutsCount', {
                          shown: Math.min(visibleWorkoutCount, completedWorkouts.length),
                          total: totalCompletedWorkouts,
                        })}
                      </span>
                      <button
                        type="button"
                        className="profile-load-more-btn"
                        disabled={isLoadingMoreCompletedWorkouts}
                        onClick={() => {
                          const nextVisible = visibleWorkoutCount + 20;
                          setVisibleWorkoutCount(nextVisible);
                          if (nextVisible > completedWorkouts.length && completedWorkoutsHasMore) {
                            void useWorkoutStore.getState().fetchMoreCompletedWorkouts();
                          }
                        }}
                      >
                        {isLoadingMoreCompletedWorkouts
                          ? t('profile.loadingMoreWorkouts')
                          : t('profile.loadMoreWorkouts')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {personalRecords.length > 0 && (
              <div className="profile-card-panel">
                <div className="profile-card-header">
                  <h2 className="profile-panel-title">
                    <Trophy size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.personalRecordsTitle')}</span>
                  </h2>
                </div>
                <div className="profile-pb-grid">
                  {personalRecords.map((pr) => (
                    <div className="profile-pb-card" key={pr.id}>
                      <div className="profile-pb-left">
                        <div className="profile-pb-icon">
                          <Trophy size={18} aria-hidden="true" />
                        </div>
                        <div>
                          <h3 className="profile-pb-name">{pr.name}</h3>
                          <p className="profile-pb-date">
                            {t('profile.prRepsSub', { sets: pr.sets, reps: pr.reps })}
                            {pr.date ? ` • ${formatShortDate(pr.date, dateLocale)}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="profile-pb-val">{pr.weightKg} kg</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* NỘI DUNG TAB 3: CHỈ SỐ CƠ THỂ & MỤC TIÊU */}
        {activeTab === 'metrics' && (
          <section
            id="profile-panel-metrics"
            role="tabpanel"
            aria-labelledby="profile-tab-metrics"
            className="profile-metrics-tab-stack"
          >
            {/* Biểu đồ xu hướng cân nặng */}
            <div className="profile-card-panel">
              <div className="profile-card-header">
                <div>
                  <h2 className="profile-panel-title">
                    <Scale size={18} className="profile-title-icon" aria-hidden="true" />
                    <span>{t('profile.weightTrendTitle')}</span>
                  </h2>
                  <p className="profile-panel-subtitle">{t('profile.weightTrendSubtitle')}</p>
                </div>
                <div className="profile-chart-badges">
                  {targetWeight !== null && (
                    <span className="profile-info-pill">
                      {t('profile.weightTrendTargetLabel', { val: targetWeight.toFixed(1) })}
                    </span>
                  )}
                  {weightDelta !== null && (
                    <span className="profile-info-pill">
                      {t('profile.weightTrendDelta', {
                        sign: weightDelta > 0 ? '+' : '',
                        val: weightDelta,
                      })}
                    </span>
                  )}
                </div>
              </div>

              {validWeightHistory.length >= 2 ? (
                <div className="profile-chart-wrap" aria-label={t('profile.weightTrendTitle')}>
                  <ResponsiveContainer width="100%" height={280} minWidth={0}>
                    <AreaChart
                      data={validWeightHistory}
                      margin={{ top: 16, right: 20, left: -10, bottom: 8 }}
                    >
                      <defs>
                        <linearGradient id="profileWeightGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.14} />
                          <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--chart-grid)"
                      />
                      <XAxis
                        dataKey="month"
                        stroke="var(--chart-axis)"
                        tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={['dataMin - 2', 'dataMax + 2']}
                        stroke="var(--chart-axis)"
                        tick={{ fill: 'var(--chart-axis)', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                        unit=" kg"
                      />
                      <Tooltip content={<WeightChartTooltip />} />
                      {targetWeight !== null && (
                        <ReferenceLine
                          y={targetWeight}
                          stroke="var(--text-muted)"
                          strokeDasharray="5 5"
                          label={{
                            value: `${targetWeight.toFixed(1)} kg`,
                            position: 'insideTopRight',
                            fill: 'var(--text-muted)',
                            fontSize: 11,
                          }}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey="weight"
                        stroke="var(--primary)"
                        strokeWidth={2.2}
                        fill="url(#profileWeightGradient)"
                        dot={{ r: 3.5, fill: 'var(--bg-card-solid)', stroke: 'var(--primary)', strokeWidth: 2 }}
                        activeDot={{ r: 5.5, fill: 'var(--primary)' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="profile-empty-state">
                  <Scale size={28} className="profile-empty-icon" aria-hidden="true" />
                  <p className="profile-empty-desc">{t('profile.weightTrendEmpty')}</p>
                  <button
                    type="button"
                    className="profile-link-btn"
                    onClick={handleOpenEditModal}
                  >
                    <Edit2 size={14} aria-hidden="true" />
                    <span>{t('profile.updateMetricsBtn')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Chi tiết thành phần cơ thể và chuyển hóa */}
            <div className="profile-card-panel">
              <div className="profile-card-header">
                <h2 className="profile-panel-title">
                  <Flame size={18} className="profile-title-icon" aria-hidden="true" />
                  <span>{t('profile.biometricsTitle')}</span>
                </h2>
                <button
                  type="button"
                  className="profile-link-btn"
                  onClick={handleOpenEditModal}
                >
                  <Edit2 size={14} aria-hidden="true" />
                  <span>{t('profile.quickEditBtn')}</span>
                </button>
              </div>

              <div className="profile-metrics-4grid">
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.currentWeight')}</div>
                  <div className="profile-metric-value">
                    {weight !== null ? weight.toFixed(1) : '--'}
                    {weight !== null && <span className="profile-metric-unit">kg</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.targetWeight')}</div>
                  <div className="profile-metric-value">
                    {targetWeight !== null ? targetWeight.toFixed(1) : '--'}
                    {targetWeight !== null && <span className="profile-metric-unit">kg</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.height')}</div>
                  <div className="profile-metric-value">
                    {height !== null ? Math.round(height) : '--'}
                    {height !== null && <span className="profile-metric-unit">cm</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.bmi')}</div>
                  <div className="profile-metric-value">{bmi !== null ? bmi.toFixed(1) : '--'}</div>
                  <div className="profile-bmi-tag">
                    {bmiInfo ? t(`profile.${bmiInfo.categoryKey}`) : t('profile.bmiHealthyRange')}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.bodyFat')}</div>
                  <div className="profile-metric-value">
                    {bodyFat !== null ? bodyFat.toFixed(1) : '--'}
                    {bodyFat !== null && <span className="profile-metric-unit">%</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.muscleMass')}</div>
                  <div className="profile-metric-value">
                    {muscleMass !== null ? muscleMass.toFixed(1) : '--'}
                    {muscleMass !== null && <span className="profile-metric-unit">kg</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.rhr')}</div>
                  <div className="profile-metric-value">
                    {resolvedRhr !== null ? resolvedRhr : '--'}
                    {resolvedRhr !== null && <span className="profile-metric-unit">bpm</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.bmr')}</div>
                  <div className="profile-metric-value">
                    {computedBmr !== null ? computedBmr.toLocaleString(dateLocale) : '--'}
                    {computedBmr !== null && <span className="profile-metric-unit">kcal</span>}
                  </div>
                </div>
                <div className="profile-metric-box">
                  <div className="profile-metric-label">{t('profile.dailyCalorieTarget')}</div>
                  <div className="profile-metric-value">
                    {macroTargets.calories.toLocaleString(dateLocale)}
                    <span className="profile-metric-unit">kcal</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* NỘI DUNG TAB 4: TÀI KHOẢN & BẢO MẬT */}
        {activeTab === 'settings' && (
          <section
            id="profile-panel-settings"
            role="tabpanel"
            aria-labelledby="profile-tab-settings"
            className="profile-settings-grid"
          >
            {/* Tóm tắt bảo mật tài khoản */}
            <div className="profile-card-panel">
              <div className="profile-card-header">
                <h2 className="profile-panel-title">
                  <Shield size={18} className="profile-title-icon" aria-hidden="true" />
                  <span>{t('profile.accountSecurityTitle')}</span>
                </h2>
              </div>

              <dl className="profile-detail-list">
                <div className="profile-detail-row">
                  <dt className="profile-detail-label">{t('profile.email')}</dt>
                  <dd className="profile-detail-val">{email}</dd>
                </div>
                <div className="profile-detail-row">
                  <dt className="profile-detail-label">{t('profile.accountStatus')}</dt>
                  <dd className="profile-detail-val">
                    <span
                      className={`profile-verified-badge ${isVerified ? 'is-verified' : 'is-unverified'}`}
                    >
                      {isVerified ? (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      ) : (
                        <AlertCircle size={13} aria-hidden="true" />
                      )}
                      <span>
                        {isVerified ? t('profile.verifiedText') : t('profile.unverifiedText')}
                      </span>
                    </span>
                  </dd>
                </div>
                <div className="profile-detail-row">
                  <dt className="profile-detail-label">{t('profile.role')}</dt>
                  <dd className="profile-detail-val">{roleLabel}</dd>
                </div>
                <div className="profile-detail-row">
                  <dt className="profile-detail-label">{t('profile.joined')}</dt>
                  <dd className="profile-detail-val">{joinedFormatted || '--'}</dd>
                </div>
              </dl>
            </div>

            {/* Tùy chọn giao diện và ngôn ngữ */}
            <div className="profile-card-panel">
              <div className="profile-card-header">
                <h2 className="profile-panel-title">
                  <HeartPulse size={18} className="profile-title-icon" aria-hidden="true" />
                  <span>{t('profile.preferencesTitle')}</span>
                </h2>
              </div>

              <div className="profile-settings-form">
                <div className="profile-preference-row">
                  <div className="profile-preference-label">
                    {isDarkTheme ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
                    <span>{t('profile.themeLabel')}</span>
                  </div>
                  <div className="profile-segmented" role="group" aria-label={t('profile.themeLabel')}>
                    <button
                      type="button"
                      className={`profile-segmented-btn ${isDarkTheme ? 'active' : ''}`}
                      onClick={() => setDarkTheme(true)}
                      aria-pressed={isDarkTheme}
                    >
                      <Moon size={14} aria-hidden="true" />
                      <span>{t('profile.themeDark')}</span>
                    </button>
                    <button
                      type="button"
                      className={`profile-segmented-btn ${!isDarkTheme ? 'active' : ''}`}
                      onClick={() => setDarkTheme(false)}
                      aria-pressed={!isDarkTheme}
                    >
                      <Sun size={14} aria-hidden="true" />
                      <span>{t('profile.themeLight')}</span>
                    </button>
                  </div>
                </div>

                <div className="profile-preference-row">
                  <div className="profile-preference-label">
                    <Languages size={16} aria-hidden="true" />
                    <span>{t('profile.languageLabel')}</span>
                  </div>
                  <div className="profile-segmented" role="group" aria-label={t('profile.languageLabel')}>
                    <button
                      type="button"
                      className={`profile-segmented-btn ${language === 'en' ? 'active' : ''}`}
                      onClick={() => setLanguage('en')}
                      aria-pressed={language === 'en'}
                    >
                      <span>English</span>
                    </button>
                    <button
                      type="button"
                      className={`profile-segmented-btn ${language === 'vi' ? 'active' : ''}`}
                      onClick={() => setLanguage('vi')}
                      aria-pressed={language === 'vi'}
                    >
                      <span>Tiếng Việt</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Chỉnh nhanh mục tiêu tập luyện hằng ngày */}
            {user && (
              <QuickTargetsCard
                key={`${user.id}-${user.profile.fitnessGoal}-${user.profile.targetWeight}-${user.profile.targetSteps}`}
                user={user}
                onSaved={(updated) => {
                  updateUser(updated);
                  showToast('success', t('profile.targetsSavedSuccess'));
                }}
                onError={(msg) => showToast('error', msg)}
              />
            )}

            {/* Đổi mật khẩu trực tiếp */}
            <ChangePasswordCard
              onSuccess={(msg) => showToast('success', msg)}
              onError={(msg) => showToast('error', msg)}
            />

            {/* Thao tác bảo mật và phiên đăng nhập */}
            <div className="profile-card-panel profile-settings-full">
              <div className="profile-card-header">
                <h2 className="profile-panel-title">
                  <Shield size={18} className="profile-title-icon" aria-hidden="true" />
                  <span>{t('profile.securityActionsTitle')}</span>
                </h2>
              </div>

              <div className="profile-action-rows">
                <div className="profile-action-row">
                  <div>
                    <div className="profile-action-title">{t('profile.forgotPasswordAlt')}</div>
                    <p className="profile-action-desc">{t('profile.resetPasswordDesc')}</p>
                  </div>
                  <button
                    type="button"
                    className="profile-btn-cancel"
                    onClick={() => {
                      logout();
                      navigate(PATHS.FORGOTPASSWORD);
                    }}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>{t('profile.resetPasswordBtn')}</span>
                  </button>
                </div>

                <div className="profile-action-row">
                  <div>
                    <div className="profile-action-title">{t('profile.logoutBtn')}</div>
                    <p className="profile-action-desc">{t('profile.logoutDesc')}</p>
                  </div>
                  <button
                    type="button"
                    className="profile-btn-danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>{t('profile.logoutBtn')}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
          </>
        )}
      </main>

      {/* HỘP THOẠI CHỈNH SỬA HỒ SƠ */}
      {editModalSession > 0 && (
        <EditProfileModal
          key={editModalSession}
          user={user}
          initialRhr={resolvedRhr}
          onClose={() => setEditModalSession(0)}
          onMediaUpdated={(updatedUser, successText) => {
            updateUser(updatedUser);
            setFailedAvatarUrl(null);
            setFailedCoverUrl(null);
            showToast('success', successText);
          }}
          onSaved={(updatedUser, nextRhr) => {
            updateUser(updatedUser);
            if (nextRhr !== null) {
              setSavedRhr(nextRhr);
            }
            setEditModalSession(0);
            showToast('success', t('profile.saveSuccess'));
          }}
          onError={(msg) => showToast('error', msg)}
        />
      )}

      <MobileNav activeNav="profile" />
    </div>
  );
}
