import React, { useState, useRef, useEffect, useId } from 'react';
import { Mail, Lock, X } from 'lucide-react';
import { authService } from '../../../services/authService';
import type { AuthResponse } from '../../../types/auth';
import { useLanguage } from '../../../context/LanguageContext';
import './OtpVerificationModal.css';

interface OtpVerificationModalProps {
  email: string;
  purpose?: 'email_verification' | 'password_reset';
  onSuccess: (data: AuthResponse) => void;
  onClose: () => void;
}

/**
 * Hộp thoại xác thực mã OTP 6 chữ số để xác minh email hoặc đặt lại mật khẩu mới.
 * - Input: `email`, `purpose` (`email_verification` hoặc `password_reset`), `onSuccess` và `onClose`.
 * - Output: Giao diện modal nhập mã OTP, gửi lại mã và tạo mật khẩu mới khi cần.
 */
const OtpVerificationModalContent: React.FC<OtpVerificationModalProps> = ({
  email,
  purpose = 'email_verification',
  onSuccess,
  onClose,
}) => {
  const { t } = useLanguage();
  const titleId = useId();
  const descId = useId();
  const [step, setStep] = useState<'otp' | 'new_password'>('otp');
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [verifiedOtp, setVerifiedOtp] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [resendTimer, setResendTimer] = useState(60);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  useEffect(() => {
    if (step === 'otp' && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }

    const timer = setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [step]);

  /**
   * Cập nhật chữ số OTP tại vị trí đang nhập và tự động chuyển con trỏ sang ô kế tiếp.
   * - Input: `index` (vị trí ô từ 0 đến 5) và `value` (giá trị người dùng vừa nhập).
   * - Output: Không trả về; cập nhật state `digits` và xóa thông báo lỗi cũ.
   */
  const handleChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;

    const newDigits = [...digits];
    newDigits[index] = value.slice(-1);
    setDigits(newDigits);
    setError(null);

    if (value && index < 5 && inputRefs.current[index + 1]) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  /**
   * Tự động điền đủ 6 ô khi người dùng dán chuỗi OTP hợp lệ gồm 6 chữ số.
   * - Input: `e` là sự kiện dán nội dung từ clipboard vào ô OTP.
   * - Output: Không trả về; điền từng chữ số vào state `digits` và đưa con trỏ về ô cuối.
   */
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').replace(/\s+/g, '');
    if (/^\d{6}$/.test(pasteData)) {
      const pastedDigits = pasteData.split('');
      setDigits(pastedDigits);
      setError(null);
      if (inputRefs.current[5]) {
        inputRefs.current[5].focus();
      }
    }
  };

  /**
   * Gửi mã OTP để xác minh email hoặc chuyển sang bước nhập mật khẩu mới khi đặt lại mật khẩu.
   * - Input: `e` là sự kiện gửi biểu mẫu OTP.
   * - Output: Không trả về; gọi `onSuccess` hoặc chuyển sang bước `new_password`, hiển thị lỗi nếu thất bại.
   */
  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const otpCode = digits.join('');
    if (otpCode.length !== 6) {
      setError(t('otpModal.otpLengthError'));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (purpose === 'email_verification') {
        const res = await authService.verifyEmailOtp(email, otpCode);
        onSuccess(res);
      } else {
        setVerifiedOtp(otpCode);
        setStep('new_password');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('login.loginFailedDefault'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Kiểm tra hợp lệ mật khẩu mới và gọi API hoàn tất đặt lại mật khẩu bằng OTP đã xác thực.
   * - Input: `e` là sự kiện gửi biểu mẫu mật khẩu mới.
   * - Output: Không trả về; gọi `onSuccess` khi thành công hoặc cập nhật thông báo lỗi.
   */
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError(t('resetPassword.passwordMinLength'));
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t('resetPassword.passwordsDoNotMatch'));
      return;
    }

    setLoading(true);

    try {
      const res = await authService.resetPasswordOtp(email, verifiedOtp, newPassword);
      onSuccess(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.failedDefault'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Gửi yêu cầu cấp lại mã OTP mới nếu bộ đếm thời gian chờ đã về 0.
   * - Input: Không có (dùng `email` và `purpose` hiện tại).
   * - Output: Không trả về; đặt lại bộ đếm 60 giây và hiển thị thông báo đã gửi lại.
   */
  const handleResend = async () => {
    if (resendTimer > 0) return;
    setError(null);
    setResendMsg(null);

    try {
      await authService.resendOtp(email, purpose);
      setResendMsg(t('otpModal.resendSentMsg'));
      setResendTimer(60);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.failedDefault'));
    }
  };

  return (
    <div className="otp-overlay" role="presentation">
      <div
        className="otp-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <button type="button" className="otp-close-btn" onClick={onClose} aria-label={t('common.cancel')}>
          <X size={20} aria-hidden="true" />
        </button>

        <div className="otp-badge" aria-hidden="true">
          {step === 'otp' ? <Mail size={26} /> : <Lock size={26} />}
        </div>

        <h2 id={titleId} className="otp-title">
          {step === 'otp'
            ? purpose === 'email_verification'
              ? t('otpModal.verifyEmailTitle')
              : t('otpModal.enterCodeTitle')
            : t('otpModal.setNewPasswordTitle')}
        </h2>

        <p id={descId} className="otp-subtitle">
          {step === 'otp' ? (
            <>
              {t('otpModal.sentCodeTo')}<br />
              <span className="otp-email-highlight">{email}</span>
            </>
          ) : (
            t('resetPassword.descriptionPreFilled')
          )}
        </p>

        {error && <div className="otp-error-msg" role="alert">{error}</div>}
        {resendMsg && <div className="otp-success-msg" role="status">{resendMsg}</div>}

        {step === 'otp' ? (
          <form onSubmit={handleOtpSubmit}>
            <div className="otp-inputs">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => { inputRefs.current[idx] = el; }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  maxLength={1}
                  value={digit}
                  aria-label={`${idx + 1} / 6`}
                  onChange={(e) => handleChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  onPaste={handlePaste}
                  className="otp-digit-input"
                />
              ))}
            </div>

            <button
              type="submit"
              className="otp-submit-btn"
              disabled={loading || digits.join('').length !== 6}
            >
              {loading
                ? t('common.verifying')
                : purpose === 'email_verification'
                  ? t('otpModal.verifySuccessBtn')
                  : t('otpModal.continuePasswordBtn')}
            </button>

            <div className="otp-resend-row">
              {t('otpModal.didNotReceive')}
              {resendTimer > 0 ? (
                <span className="otp-resend-countdown">
                  {t('otpModal.resendIn', { seconds: resendTimer })}
                </span>
              ) : (
                <button type="button" className="otp-resend-btn" onClick={handleResend}>
                  {t('otpModal.resendBtn')}
                </button>
              )}
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit}>
            <div className="otp-password-group">
              <div>
                <label className="otp-input-label" htmlFor="otp-new-password">{t('login.passwordLabel')}</label>
                <input
                  id="otp-new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder={t('otpModal.newPasswordPlaceholder')}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="otp-password-input"
                  required
                  minLength={6}
                  autoFocus
                />
              </div>

              <div>
                <label className="otp-input-label" htmlFor="otp-confirm-password">{t('resetPassword.confirmPasswordLabel')}</label>
                <input
                  id="otp-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder={t('resetPassword.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="otp-password-input"
                  required
                  minLength={6}
                />
              </div>
            </div>

            <button
              type="submit"
              className="otp-submit-btn"
              disabled={loading || !newPassword || !confirmPassword}
            >
              {loading ? t('common.resettingPassword') : t('resetPassword.submitBtn')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const OtpVerificationModal: React.FC<OtpVerificationModalProps> = (props) => (
  <OtpVerificationModalContent
    key={`${props.email}:${props.purpose ?? 'email_verification'}`}
    {...props}
  />
);

export default OtpVerificationModal;
