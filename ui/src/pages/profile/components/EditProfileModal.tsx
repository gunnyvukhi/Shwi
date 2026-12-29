import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { isOfflineOrNetworkError } from '../../../services/apiClient';
import { enqueueOfflineMutation } from '../../../services/offlineMutationQueue';
import { userService } from '../../../services/userService';
import { bumpUserMutationEpoch, getUserMutationEpoch, useAuthStore } from '../../../store/useAuthStore';
import { useNutritionStore } from '../../../store/useNutritionStore';
import { useRealtimeBiometricsStore } from '../../../store/useRealtimeBiometricsStore';
import { useUiPrefsStore } from '../../../store/useUiPrefsStore';
import { useWorkoutStore } from '../../../store/useWorkoutStore';
import type { User } from '../../../types/user';
import {
  computeBmiValue,
  computeMovementSummaryLive,
  upsertMonthlyWeightHistory,
} from '../../../utils/bodyMetricsCalculator';
import { getCurrentYear, getTodayIso } from '../../../utils/dateUtils';
import {
  genderCodeToFormString,
  goalCodeToFormString,
  numToInputString,
  parseOptionalNumber,
} from '../../../utils/numberUtils';
import { computeProfileMacroTargets } from '../../../utils/nutritionEstimator';
import {
  getInitials,
  resolveMediaUrl,
  validateImageMediaFile,
} from '../../../utils/profileUtils';

interface EditProfileModalProps {
  user: User | null;
  initialRhr: number | null;
  onClose: () => void;
  onMediaUpdated: (updatedUser: User, successText: string) => void;
  onSaved: (updatedUser: User, nextRhr: number | null) => void;
  onError: (message: string) => void;
}

interface EditProfileFormState {
  name: string;
  bio: string;
  phone: string;
  gender: string;
  yob: string;
  height: string;
  currentWeight: string;
  targetWeight: string;
  bodyFat: string;
  muscleMass: string;
  rhr: string;
  fitnessGoal: string;
  targetSteps: string;
  targetCalories: string;
  targetProtein: string;
  targetCarbs: string;
  targetFat: string;
}

type FormFieldKey = keyof EditProfileFormState;
type ValidationErrors = Partial<Record<FormFieldKey, string>>;

/**
 * Tạo dữ liệu khởi tạo cho biểu mẫu chỉnh sửa hồ sơ từ thông tin người dùng hiện tại.
 * - Input: user (dữ liệu người dùng hoặc null), initialRhr (nhịp tim nghỉ ban đầu hoặc null)
 * - Output: đối tượng EditProfileFormState chứa giá trị chuỗi cho các ô nhập
 */
function buildInitialState(user: User | null, initialRhr: number | null): EditProfileFormState {
  const currentYear = getCurrentYear();
  const resolvedYob =
    user?.profile?.yob ??
    (user?.profile?.age && user.profile.age > 0 ? currentYear - user.profile.age : null);

  return {
    name: user?.profile?.name || '',
    bio: user?.profile?.bio || '',
    phone: user?.profile?.phone || '',
    gender: genderCodeToFormString(user?.profile?.gender),
    yob: numToInputString(resolvedYob),
    height: numToInputString(user?.metrics?.height),
    currentWeight: numToInputString(user?.metrics?.weight),
    targetWeight: numToInputString(user?.profile?.targetWeight),
    bodyFat: numToInputString(user?.metrics?.bodyFat),
    muscleMass: numToInputString(user?.metrics?.muscleMass),
    rhr: numToInputString(initialRhr),
    fitnessGoal: goalCodeToFormString(user?.profile?.fitnessGoal),
    targetSteps: numToInputString(user?.profile?.targetSteps ?? 10000),
    targetCalories: numToInputString(user?.profile?.targetCalories),
    targetProtein: numToInputString(user?.profile?.targetProtein),
    targetCarbs: numToInputString(user?.profile?.targetCarbs),
    targetFat: numToInputString(user?.profile?.targetFat),
  };
}

/**
 * Hộp thoại chỉnh sửa hồ sơ cá nhân, ảnh đại diện/ảnh bìa, chỉ số cơ thể và mục tiêu dinh dưỡng.
 * - Input: props chính: user, initialRhr, onClose, onMediaUpdated, onSaved, onError
 * - Output: giao diện hộp thoại chỉnh sửa hồ sơ
 */
export default function EditProfileModal({
  user,
  initialRhr,
  onClose,
  onMediaUpdated,
  onSaved,
  onError,
}: EditProfileModalProps) {
  const { t } = useLanguage();
  const [formData, setFormData] = useState<EditProfileFormState>(() =>
    buildInitialState(user, initialRhr)
  );
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [showErrorSummary, setShowErrorSummary] = useState(false);
  const [busyMedia, setBusyMedia] = useState<'avatar' | 'wallpaper' | null>(null);
  const [failedPreviewCover, setFailedPreviewCover] = useState<string | null>(null);
  const [failedPreviewAvatar, setFailedPreviewAvatar] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);
  const maxYear = getCurrentYear();

  const resolvedCover = resolveMediaUrl(user?.profile?.wallpaperUrl, 'wallpaper');
  const previewCoverUrl = resolvedCover && resolvedCover !== failedPreviewCover ? resolvedCover : null;
  const resolvedAvatar = resolveMediaUrl(user?.profile?.avatarUrl, 'avatar');
  const previewAvatarUrl =
    resolvedAvatar && resolvedAvatar !== failedPreviewAvatar ? resolvedAvatar : null;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameInputRef.current?.focus();
    return () => {
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && busyMedia === null) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busyMedia, onClose]);

  /**
   * Kiểm tra tính hợp lệ cho một trường đơn lẻ trong biểu mẫu.
   * - Input: field (tên trường), state (trạng thái biểu mẫu hiện tại)
   * - Output: thông báo lỗi dạng chuỗi hoặc undefined nếu hợp lệ
   */
  const validateField = (field: FormFieldKey, state: EditProfileFormState): string | undefined => {
    switch (field) {
      case 'name': {
        if (!state.name.trim()) return t('profile.errNameRequired');
        return undefined;
      }
      case 'height': {
        const val = parseOptionalNumber(state.height);
        if (val !== null && (Number.isNaN(val) || val < 80 || val > 250)) {
          return t('profile.errHeightRange');
        }
        return undefined;
      }
      case 'currentWeight': {
        const val = parseOptionalNumber(state.currentWeight);
        if (val !== null && (Number.isNaN(val) || val < 20 || val > 300)) {
          return t('profile.errWeightRange');
        }
        return undefined;
      }
      case 'targetWeight': {
        const val = parseOptionalNumber(state.targetWeight);
        if (val !== null && (Number.isNaN(val) || val < 20 || val > 300)) {
          return t('profile.errTargetWeightRange');
        }
        return undefined;
      }
      case 'yob': {
        const val = parseOptionalNumber(state.yob);
        if (val !== null && (Number.isNaN(val) || !Number.isInteger(val) || val < 1920 || val > maxYear)) {
          return t('profile.errYobRange', { max: maxYear });
        }
        return undefined;
      }
      case 'bodyFat': {
        const val = parseOptionalNumber(state.bodyFat);
        if (val !== null && (Number.isNaN(val) || val < 2 || val > 70)) {
          return t('profile.errBodyFatRange');
        }
        return undefined;
      }
      case 'muscleMass': {
        const val = parseOptionalNumber(state.muscleMass);
        if (val !== null && (Number.isNaN(val) || val < 10 || val > 150)) {
          return t('profile.errMuscleMassRange');
        }
        return undefined;
      }
      case 'rhr': {
        const val = parseOptionalNumber(state.rhr);
        if (val !== null && (Number.isNaN(val) || val < 30 || val > 180)) {
          return t('profile.errRhrRange');
        }
        return undefined;
      }
      case 'targetSteps': {
        const val = parseOptionalNumber(state.targetSteps);
        if (val !== null && (Number.isNaN(val) || val < 1000 || val > 100000)) {
          return t('profile.errTargetStepsRange');
        }
        return undefined;
      }
      case 'targetCalories':
      case 'targetProtein':
      case 'targetCarbs':
      case 'targetFat': {
        const val = parseOptionalNumber(state[field]);
        if (val !== null && (Number.isNaN(val) || val <= 0)) {
          return t('profile.errPositiveMacro');
        }
        return undefined;
      }
      default:
        return undefined;
    }
  };

  /**
   * Kiểm tra hợp lệ toàn bộ các trường có ràng buộc trong biểu mẫu.
   * - Input: state (trạng thái biểu mẫu hiện tại)
   * - Output: đối tượng chứa các lỗi theo từng tên trường
   */
  const validateAll = (state: EditProfileFormState): ValidationErrors => {
    const fields: FormFieldKey[] = [
      'name',
      'height',
      'currentWeight',
      'targetWeight',
      'yob',
      'bodyFat',
      'muscleMass',
      'rhr',
      'targetSteps',
      'targetCalories',
      'targetProtein',
      'targetCarbs',
      'targetFat',
    ];
    const next: ValidationErrors = {};
    for (const f of fields) {
      const msg = validateField(f, state);
      if (msg) next[f] = msg;
    }
    return next;
  };

  /**
   * Cập nhật giá trị một trường nhập liệu vào state và kiểm tra lại nếu trường đó đang có lỗi.
   * - Input: field (tên trường), value (giá trị mới người dùng nhập)
   * - Output: Không trả về (cập nhật state formData và errors)
   */
  const handleFieldChange = (field: FormFieldKey, value: string) => {
    const nextState = { ...formData, [field]: value };
    setFormData(nextState);
    if (errors[field]) {
      const nextMsg = validateField(field, nextState);
      setErrors((prev) => {
        const copy = { ...prev };
        if (nextMsg) copy[field] = nextMsg;
        else delete copy[field];
        return copy;
      });
    }
  };

  /**
   * Kiểm tra hợp lệ của trường ngay khi người dùng rời tiêu điểm khỏi ô nhập.
   * - Input: field (tên trường vừa rời tiêu điểm)
   * - Output: Không trả về (cập nhật state errors)
   */
  const handleFieldBlur = (field: FormFieldKey) => {
    const msg = validateField(field, formData);
    setErrors((prev) => {
      const copy = { ...prev };
      if (msg) copy[field] = msg;
      else delete copy[field];
      return copy;
    });
  };

  /**
   * Kiểm tra file ảnh và tải ảnh đại diện hoặc ảnh bìa mới lên từ hộp thoại.
   * - Input: e (sự kiện chọn file), type ('avatar' | 'wallpaper')
   * - Output: Không trả về (gọi API tải ảnh và báo kết quả qua onMediaUpdated hoặc onError)
   */
  const handleModalMediaUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'avatar' | 'wallpaper'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mediaErr = validateImageMediaFile(file);
    if (mediaErr === 'invalidType') {
      onError(t('profile.uploadTypeError'));
      e.target.value = '';
      return;
    }
    if (mediaErr === 'tooLarge') {
      onError(t('profile.uploadSizeError'));
      e.target.value = '';
      return;
    }

    setBusyMedia(type);
    try {
      const res = await userService.uploadMedia(file, type);
      if (type === 'wallpaper') setFailedPreviewCover(null);
      else setFailedPreviewAvatar(null);
      onMediaUpdated(res.user, t('profile.uploadSuccess'));
    } catch (err) {
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: string }).code
          : undefined;
      if (errCode === 'CLOUDINARY_NOT_CONFIGURED') {
        onError(t('profile.cloudinaryNotConfigured'));
      } else {
        const msg = err instanceof Error ? err.message : t('profile.uploadError');
        onError(msg || t('profile.uploadError'));
      }
    } finally {
      setBusyMedia(null);
      e.target.value = '';
    }
  };

  /**
   * Xóa ảnh đại diện hoặc ảnh bìa ngay trên giao diện và đồng bộ ngầm lên máy chủ.
   */
  const handleModalMediaRemove = (type: 'avatar' | 'wallpaper') => {
    if (busyMedia !== null || !user) return;
    const snapshotUser = user;
    const epochAtSave = bumpUserMutationEpoch();

    const optimisticUser: User = {
      ...user,
      profile: {
        ...user.profile,
        ...(type === 'wallpaper' ? { wallpaperUrl: null } : { avatarUrl: null }),
      },
    };
    if (type === 'wallpaper') setFailedPreviewCover(null);
    else setFailedPreviewAvatar(null);
    onMediaUpdated(optimisticUser, t('profile.removeMediaSuccess'));

    void userService
      .deleteMedia(type)
      .then((updated) => {
        if (getUserMutationEpoch() === epochAtSave) {
          useAuthStore.getState().updateUser(updated);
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
          useAuthStore.getState().updateUser(snapshotUser);
        }
        const msg = err instanceof Error ? err.message : t('profile.removeMediaError');
        onError(msg || t('profile.removeMediaError'));
      });
  };

  /**
   * Xóa các mục tiêu calo và macro nhập tay để hệ thống tự tính lại theo chỉ số cơ thể.
   * - Input: Không có
   * - Output: Không trả về (đặt rỗng các trường dinh dưỡng và xóa lỗi liên quan)
   */
  const handleResetAutoNutrition = () => {
    setFormData((prev) => ({
      ...prev,
      targetCalories: '',
      targetProtein: '',
      targetCarbs: '',
      targetFat: '',
    }));
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.targetCalories;
      delete copy.targetProtein;
      delete copy.targetCarbs;
      delete copy.targetFat;
      return copy;
    });
  };

  /**
   * Kiểm tra toàn bộ biểu mẫu, cập nhật lạc quan ngay vào store/storage rồi gửi cập nhật ngầm lên API.
   */
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busyMedia !== null) return;

    const allErrors = validateAll(formData);
    const errorEntries = Object.entries(allErrors);
    if (errorEntries.length > 0) {
      setErrors(allErrors);
      setShowErrorSummary(true);
      requestAnimationFrame(() => {
        errorSummaryRef.current?.focus();
      });
      return;
    }

    setShowErrorSummary(false);

    const parsedWeight = parseOptionalNumber(formData.currentWeight);
    const parsedHeight = parseOptionalNumber(formData.height);
    const parsedTargetWeight = parseOptionalNumber(formData.targetWeight);
    const parsedYob = parseOptionalNumber(formData.yob);
    const parsedBodyFat = parseOptionalNumber(formData.bodyFat);
    const parsedMuscleMass = parseOptionalNumber(formData.muscleMass);
    const parsedRhr = parseOptionalNumber(formData.rhr);
    const parsedSteps = parseOptionalNumber(formData.targetSteps);
    const parsedCal = parseOptionalNumber(formData.targetCalories);
    const parsedPro = parseOptionalNumber(formData.targetProtein);
    const parsedCarbs = parseOptionalNumber(formData.targetCarbs);
    const parsedFat = parseOptionalNumber(formData.targetFat);

    const roundedYob = parsedYob !== null ? Math.round(parsedYob) : null;
    const roundedSteps = parsedSteps !== null ? Math.round(parsedSteps) : 10000;
    const roundedCal = parsedCal !== null ? Math.round(parsedCal) : null;
    const roundedPro = parsedPro !== null ? Math.round(parsedPro) : null;
    const roundedCarbs = parsedCarbs !== null ? Math.round(parsedCarbs) : null;
    const roundedFat = parsedFat !== null ? Math.round(parsedFat) : null;
    const nextRhr = parsedRhr !== null ? Math.round(parsedRhr) : null;

    const snapshotUser = user;
    const snapshotRhr = initialRhr;
    const snapshotTargets = useNutritionStore.getState().targets;
    const epochAtSave = bumpUserMutationEpoch();

    if (user) {
      const nextWeight = parsedWeight ?? user.metrics?.weight ?? null;
      const nextHeight = parsedHeight ?? user.metrics?.height ?? null;
      const recomputedBmi = computeBmiValue(nextWeight, nextHeight) ?? user.metrics?.bmi ?? null;

      const todayIso = getTodayIso();
      const weightChanged = parsedWeight !== null && parsedWeight !== user.metrics?.weight;
      const nextWeightHistory =
        weightChanged && parsedWeight !== null
          ? upsertMonthlyWeightHistory(user.weightHistory, todayIso, parsedWeight)
          : Array.isArray(user.weightHistory)
            ? [...user.weightHistory]
            : [];

      const completedLogs = useWorkoutStore.getState().completedWorkouts || [];
      const todayLogs = completedLogs.filter(
        (l) => (l.workoutDate || l.createdAt || '').slice(0, 10) === todayIso
      );
      const nextAge = roundedYob !== null ? getCurrentYear() - roundedYob : user.profile?.age ?? null;
      const nextMovement =
        nextWeight !== null
          ? computeMovementSummaryLive({
              weightKg: nextWeight,
              age: nextAge,
              stepsBreakdown: user.steps,
              todayCompletedLogs: todayLogs,
            })
          : user.movement;

      const draftUser: User = {
        ...user,
        profile: {
          ...user.profile,
          name: formData.name.trim(),
          bio: formData.bio.trim(),
          phone: formData.phone.trim(),
          gender: Number(formData.gender),
          yob: roundedYob,
          age: roundedYob !== null ? getCurrentYear() - roundedYob : user.profile?.age ?? null,
          fitnessGoal: Number(formData.fitnessGoal),
          targetWeight: parsedTargetWeight,
          targetSteps: roundedSteps,
          targetCalories: roundedCal,
          targetProtein: roundedPro,
          targetCarbs: roundedCarbs,
          targetFat: roundedFat,
        },
        metrics: {
          ...user.metrics,
          weight: nextWeight,
          height: nextHeight,
          bmi: recomputedBmi,
          bodyFat: parsedBodyFat,
          muscleMass: parsedMuscleMass,
        },
        weightHistory: nextWeightHistory,
        movement: nextMovement,
      };

      const recomputedTargets = computeProfileMacroTargets({
        ...draftUser,
        nutrition: {
          ...draftUser.nutrition,
          targets: undefined,
        },
      });
      const optimisticUser: User = {
        ...draftUser,
        nutrition: {
          ...draftUser.nutrition,
          targets: recomputedTargets,
        },
      };

      useNutritionStore.getState().syncTargetsLocally(recomputedTargets);
      if (nextRhr !== null) {
        useRealtimeBiometricsStore.getState().setOptimisticRhr(nextRhr, { broadcast: true });
      }
      onSaved(optimisticUser, nextRhr);
    }

    const payload = {
      name: formData.name.trim(),
      bio: formData.bio.trim(),
      phone: formData.phone.trim(),
      gender: Number(formData.gender),
      yob: roundedYob,
      fitnessGoal: Number(formData.fitnessGoal),
      targetWeight: parsedTargetWeight,
      targetSteps: roundedSteps,
      ...(parsedWeight !== null ? { weight: parsedWeight } : {}),
      ...(parsedHeight !== null ? { height: parsedHeight } : {}),
      bodyFat: parsedBodyFat,
      muscleMass: parsedMuscleMass,
      targetCalories: roundedCal,
      targetProtein: roundedPro,
      targetCarbs: roundedCarbs,
      targetFat: roundedFat,
      ...(nextRhr !== null ? { rhr: nextRhr } : {}),
    };

    void userService
      .updateProfile(payload)
      .then((updatedUser) => {
        if (getUserMutationEpoch() !== epochAtSave) return;
        useAuthStore.getState().updateUser(updatedUser);
        useNutritionStore
          .getState()
          .syncTargetsLocally(updatedUser.nutrition?.targets ?? computeProfileMacroTargets(updatedUser));
      })
      .catch((err) => {
        if (isOfflineOrNetworkError(err)) {
          enqueueOfflineMutation({
            kind: 'profile.update',
            payload,
            coalesceKey: 'profile.update',
          });
          return;
        }
        if (getUserMutationEpoch() === epochAtSave && snapshotUser) {
          useAuthStore.getState().updateUser(snapshotUser);
          useUiPrefsStore.getState().setProfileSavedRhr(snapshotRhr);
          useNutritionStore
            .getState()
            .syncTargetsLocally(snapshotTargets ?? computeProfileMacroTargets(snapshotUser));
        }
        const message = err instanceof Error ? err.message : t('profile.saveError');
        onError(message || t('profile.saveError'));
      });
  };

  const errorList = Object.entries(errors) as [FormFieldKey, string][];
  const isBusy = busyMedia !== null;

  return (
    <div
      className="profile-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        className="profile-modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-edit-modal-title"
      >
        <button
          type="button"
          className="profile-modal-close-btn"
          onClick={onClose}
          disabled={isBusy}
          aria-label={t('profile.closeModalLabel')}
        >
          <X size={18} aria-hidden="true" />
        </button>

        <h2 id="profile-edit-modal-title" className="profile-modal-title">
          {t('profile.editModalTitle')}
        </h2>

        {showErrorSummary && errorList.length > 0 && (
          <div
            ref={errorSummaryRef}
            className="profile-error-summary"
            role="alert"
            tabIndex={-1}
          >
            <div className="profile-error-summary-head">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{t('profile.errorSummaryTitle')}</span>
            </div>
            <ul>
              {errorList.map(([field, msg]) => (
                <li key={field}>
                  <a href={`#edit-profile-${field}`}>{msg}</a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Phần 1: Ảnh hồ sơ */}
        <div className="profile-modal-section">
          <div className="profile-modal-inline-head">
            <h3 className="profile-modal-section-title">{t('profile.modalSectionPhotos')}</h3>
            <span className="profile-modal-hint">{t('profile.photoHint')}</span>
          </div>

          <div className="profile-modal-media-grid">
            {/* Khu vực ảnh đại diện */}
            <div className="profile-modal-media-card">
              <div className="profile-modal-media-thumb is-avatar">
                {previewAvatarUrl ? (
                  <img
                    src={previewAvatarUrl}
                    alt={t('profile.avatarLabel')}
                    onError={() => setFailedPreviewAvatar(previewAvatarUrl)}
                  />
                ) : (
                  <span>{getInitials(formData.name || user?.profile?.name)}</span>
                )}
              </div>
              <div className="profile-modal-media-body">
                <div className="profile-modal-media-label">{t('profile.avatarLabel')}</div>
                <div className="profile-modal-media-actions">
                  <label className="profile-link-btn" tabIndex={-1}>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={isBusy}
                      onChange={(e) => handleModalMediaUpload(e, 'avatar')}
                    />
                    <Camera size={14} aria-hidden="true" />
                    <span>
                      {busyMedia === 'avatar' ? t('profile.uploading') : t('profile.changeAvatar')}
                    </span>
                  </label>
                  {previewAvatarUrl && (
                    <button
                      type="button"
                      className="profile-media-remove-btn"
                      disabled={isBusy}
                      onClick={() => handleModalMediaRemove('avatar')}
                      aria-label={t('profile.removeAvatar')}
                      title={t('profile.removeAvatar')}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Khu vực ảnh bìa */}
            <div className="profile-modal-media-card">
              <div className="profile-modal-media-thumb is-cover">
                {previewCoverUrl ? (
                  <img
                    src={previewCoverUrl}
                    alt={t('profile.coverLabel')}
                    onError={() => setFailedPreviewCover(previewCoverUrl)}
                  />
                ) : (
                  <span className="profile-modal-cover-empty" aria-hidden="true" />
                )}
              </div>
              <div className="profile-modal-media-body">
                <div className="profile-modal-media-label">{t('profile.coverLabel')}</div>
                <div className="profile-modal-media-actions">
                  <label className="profile-link-btn" tabIndex={-1}>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={isBusy}
                      onChange={(e) => handleModalMediaUpload(e, 'wallpaper')}
                    />
                    <Camera size={14} aria-hidden="true" />
                    <span>
                      {busyMedia === 'wallpaper' ? t('profile.uploading') : t('profile.changeCover')}
                    </span>
                  </label>
                  {previewCoverUrl && (
                    <button
                      type="button"
                      className="profile-media-remove-btn"
                      disabled={isBusy}
                      onClick={() => handleModalMediaRemove('wallpaper')}
                      aria-label={t('profile.removeCover')}
                      title={t('profile.removeCover')}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="profile-modal-section">
            <h3 className="profile-modal-section-title">{t('profile.modalSectionIdentity')}</h3>
            <div className="profile-modal-grid">
              <div className="profile-form-group profile-grid-full">
                <label className="profile-input-label" htmlFor="edit-profile-name">
                  {t('profile.fullName')}
                </label>
                <input
                  id="edit-profile-name"
                  ref={nameInputRef}
                  type="text"
                  className="profile-text-input"
                  value={formData.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  onBlur={() => handleFieldBlur('name')}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'err-profile-name' : undefined}
                  required
                />
                {errors.name && (
                  <p id="err-profile-name" className="profile-field-error">
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="profile-form-group profile-grid-full">
                <div className="profile-modal-inline-head">
                  <label className="profile-input-label" htmlFor="edit-profile-bio">
                    {t('profile.bioLabel')}
                  </label>
                  <span className="profile-char-count">{formData.bio.length}/255</span>
                </div>
                <textarea
                  id="edit-profile-bio"
                  rows={3}
                  className="profile-text-input profile-textarea"
                  placeholder={t('profile.bioPlaceholder')}
                  value={formData.bio}
                  onChange={(e) => handleFieldChange('bio', e.target.value)}
                  maxLength={255}
                />
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-phone">
                  {t('profile.phone')}
                </label>
                <input
                  id="edit-profile-phone"
                  type="tel"
                  className="profile-text-input"
                  placeholder="+84..."
                  value={formData.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                />
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-gender">
                  {t('profile.gender')}
                </label>
                <select
                  id="edit-profile-gender"
                  className="profile-text-input"
                  value={formData.gender}
                  onChange={(e) => handleFieldChange('gender', e.target.value)}
                >
                  <option value="0">{t('profile.genderMale')}</option>
                  <option value="1">{t('profile.genderFemale')}</option>
                  <option value="2">{t('profile.genderOther')}</option>
                </select>
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-yob">
                  {t('profile.yob')}
                </label>
                <input
                  id="edit-profile-yob"
                  type="number"
                  className="profile-text-input"
                  min={1920}
                  max={maxYear}
                  value={formData.yob}
                  onChange={(e) => handleFieldChange('yob', e.target.value)}
                  onBlur={() => handleFieldBlur('yob')}
                  aria-invalid={Boolean(errors.yob)}
                  aria-describedby={errors.yob ? 'err-profile-yob' : undefined}
                />
                {errors.yob && (
                  <p id="err-profile-yob" className="profile-field-error">
                    {errors.yob}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="profile-modal-section">
            <h3 className="profile-modal-section-title">{t('profile.modalSectionBody')}</h3>
            <div className="profile-modal-grid">
              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-height">
                  {t('profile.height')} (cm)
                </label>
                <input
                  id="edit-profile-height"
                  type="number"
                  step="0.5"
                  className="profile-text-input"
                  value={formData.height}
                  onChange={(e) => handleFieldChange('height', e.target.value)}
                  onBlur={() => handleFieldBlur('height')}
                  aria-invalid={Boolean(errors.height)}
                  aria-describedby={errors.height ? 'err-profile-height' : undefined}
                />
                {errors.height && (
                  <p id="err-profile-height" className="profile-field-error">
                    {errors.height}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-currentWeight">
                  {t('profile.currentWeight')} (kg)
                </label>
                <input
                  id="edit-profile-currentWeight"
                  type="number"
                  step="0.1"
                  className="profile-text-input"
                  value={formData.currentWeight}
                  onChange={(e) => handleFieldChange('currentWeight', e.target.value)}
                  onBlur={() => handleFieldBlur('currentWeight')}
                  aria-invalid={Boolean(errors.currentWeight)}
                  aria-describedby={errors.currentWeight ? 'err-profile-currentWeight' : undefined}
                />
                {errors.currentWeight && (
                  <p id="err-profile-currentWeight" className="profile-field-error">
                    {errors.currentWeight}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-bodyFat">
                  {t('profile.bodyFatLabel')}
                </label>
                <input
                  id="edit-profile-bodyFat"
                  type="number"
                  step="0.1"
                  className="profile-text-input"
                  value={formData.bodyFat}
                  onChange={(e) => handleFieldChange('bodyFat', e.target.value)}
                  onBlur={() => handleFieldBlur('bodyFat')}
                  aria-invalid={Boolean(errors.bodyFat)}
                  aria-describedby={errors.bodyFat ? 'err-profile-bodyFat' : undefined}
                />
                {errors.bodyFat && (
                  <p id="err-profile-bodyFat" className="profile-field-error">
                    {errors.bodyFat}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-muscleMass">
                  {t('profile.muscleMassLabel')}
                </label>
                <input
                  id="edit-profile-muscleMass"
                  type="number"
                  step="0.1"
                  className="profile-text-input"
                  value={formData.muscleMass}
                  onChange={(e) => handleFieldChange('muscleMass', e.target.value)}
                  onBlur={() => handleFieldBlur('muscleMass')}
                  aria-invalid={Boolean(errors.muscleMass)}
                  aria-describedby={errors.muscleMass ? 'err-profile-muscleMass' : undefined}
                />
                {errors.muscleMass && (
                  <p id="err-profile-muscleMass" className="profile-field-error">
                    {errors.muscleMass}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-rhr">
                  {t('profile.rhrLabel')}
                </label>
                <input
                  id="edit-profile-rhr"
                  type="number"
                  className="profile-text-input"
                  value={formData.rhr}
                  onChange={(e) => handleFieldChange('rhr', e.target.value)}
                  onBlur={() => handleFieldBlur('rhr')}
                  aria-invalid={Boolean(errors.rhr)}
                  aria-describedby={errors.rhr ? 'err-profile-rhr' : undefined}
                />
                {errors.rhr && (
                  <p id="err-profile-rhr" className="profile-field-error">
                    {errors.rhr}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="profile-modal-section">
            <h3 className="profile-modal-section-title">{t('profile.modalSectionGoals')}</h3>
            <div className="profile-modal-grid">
              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-fitnessGoal">
                  {t('profile.fitnessGoal')}
                </label>
                <select
                  id="edit-profile-fitnessGoal"
                  className="profile-text-input"
                  value={formData.fitnessGoal}
                  onChange={(e) => handleFieldChange('fitnessGoal', e.target.value)}
                >
                  <option value="0">{t('profile.goalLoseWeight')}</option>
                  <option value="1">{t('profile.goalGainMuscle')}</option>
                  <option value="2">{t('profile.goalMaintain')}</option>
                </select>
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-targetWeight">
                  {t('profile.targetWeight')} (kg)
                </label>
                <input
                  id="edit-profile-targetWeight"
                  type="number"
                  step="0.1"
                  className="profile-text-input"
                  value={formData.targetWeight}
                  onChange={(e) => handleFieldChange('targetWeight', e.target.value)}
                  onBlur={() => handleFieldBlur('targetWeight')}
                  aria-invalid={Boolean(errors.targetWeight)}
                  aria-describedby={errors.targetWeight ? 'err-profile-targetWeight' : undefined}
                />
                {errors.targetWeight && (
                  <p id="err-profile-targetWeight" className="profile-field-error">
                    {errors.targetWeight}
                  </p>
                )}
              </div>

              <div className="profile-form-group profile-grid-full">
                <label className="profile-input-label" htmlFor="edit-profile-targetSteps">
                  {t('profile.targetStepsLabel')}
                </label>
                <input
                  id="edit-profile-targetSteps"
                  type="number"
                  step="500"
                  className="profile-text-input"
                  value={formData.targetSteps}
                  onChange={(e) => handleFieldChange('targetSteps', e.target.value)}
                  onBlur={() => handleFieldBlur('targetSteps')}
                  aria-invalid={Boolean(errors.targetSteps)}
                  aria-describedby={errors.targetSteps ? 'err-profile-targetSteps' : undefined}
                />
                {errors.targetSteps && (
                  <p id="err-profile-targetSteps" className="profile-field-error">
                    {errors.targetSteps}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="profile-modal-section">
            <div className="profile-modal-inline-head">
              <div>
                <h3 className="profile-modal-section-title">{t('profile.modalSectionNutrition')}</h3>
                <p className="profile-modal-hint">{t('profile.nutritionTargetsAutoHint')}</p>
              </div>
              <button
                type="button"
                className="profile-text-action-btn"
                onClick={handleResetAutoNutrition}
              >
                {t('profile.resetAutoNutrition')}
              </button>
            </div>

            <div className="profile-modal-grid">
              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-targetCalories">
                  {t('profile.targetCaloriesLabel')}
                </label>
                <input
                  id="edit-profile-targetCalories"
                  type="number"
                  className="profile-text-input"
                  placeholder="Auto"
                  value={formData.targetCalories}
                  onChange={(e) => handleFieldChange('targetCalories', e.target.value)}
                  onBlur={() => handleFieldBlur('targetCalories')}
                  aria-invalid={Boolean(errors.targetCalories)}
                  aria-describedby={errors.targetCalories ? 'err-profile-targetCalories' : undefined}
                />
                {errors.targetCalories && (
                  <p id="err-profile-targetCalories" className="profile-field-error">
                    {errors.targetCalories}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-targetProtein">
                  {t('profile.targetProteinLabel')}
                </label>
                <input
                  id="edit-profile-targetProtein"
                  type="number"
                  className="profile-text-input"
                  placeholder="Auto"
                  value={formData.targetProtein}
                  onChange={(e) => handleFieldChange('targetProtein', e.target.value)}
                  onBlur={() => handleFieldBlur('targetProtein')}
                  aria-invalid={Boolean(errors.targetProtein)}
                  aria-describedby={errors.targetProtein ? 'err-profile-targetProtein' : undefined}
                />
                {errors.targetProtein && (
                  <p id="err-profile-targetProtein" className="profile-field-error">
                    {errors.targetProtein}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-targetCarbs">
                  {t('profile.targetCarbsLabel')}
                </label>
                <input
                  id="edit-profile-targetCarbs"
                  type="number"
                  className="profile-text-input"
                  placeholder="Auto"
                  value={formData.targetCarbs}
                  onChange={(e) => handleFieldChange('targetCarbs', e.target.value)}
                  onBlur={() => handleFieldBlur('targetCarbs')}
                  aria-invalid={Boolean(errors.targetCarbs)}
                  aria-describedby={errors.targetCarbs ? 'err-profile-targetCarbs' : undefined}
                />
                {errors.targetCarbs && (
                  <p id="err-profile-targetCarbs" className="profile-field-error">
                    {errors.targetCarbs}
                  </p>
                )}
              </div>

              <div className="profile-form-group">
                <label className="profile-input-label" htmlFor="edit-profile-targetFat">
                  {t('profile.targetFatLabel')}
                </label>
                <input
                  id="edit-profile-targetFat"
                  type="number"
                  className="profile-text-input"
                  placeholder="Auto"
                  value={formData.targetFat}
                  onChange={(e) => handleFieldChange('targetFat', e.target.value)}
                  onBlur={() => handleFieldBlur('targetFat')}
                  aria-invalid={Boolean(errors.targetFat)}
                  aria-describedby={errors.targetFat ? 'err-profile-targetFat' : undefined}
                />
                {errors.targetFat && (
                  <p id="err-profile-targetFat" className="profile-field-error">
                    {errors.targetFat}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="profile-modal-actions">
            <button
              type="button"
              className="profile-btn-cancel"
              onClick={onClose}
              disabled={isBusy}
            >
              {t('profile.cancel')}
            </button>
            <button type="submit" className="profile-btn-save" disabled={isBusy}>
              {t('profile.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
