import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PATHS } from '../../routes/paths';
import { authService } from '../../services/authService';
import { useAuthStore } from '../../store/useAuthStore';

import '../login/Login.css';
import theme from "../../config/theme";
import LeftLoginBox from "../../components/ui/box/LeftLoginBox";
import ShwiIcon from "../../components/ui/icon/ShwiIcon";
import Title from "../../components/ui/Text/Title";
import Description from "../../components/ui/Text/Description";
import InputGroup from "../../components/ui/input/InputGroup";
import PasswordInputGroup from "../../components/ui/input/PasswordInputGroup";
import SubmitButton from "../../components/ui/button/SubmitButton";
import LanguageToggle from "../../components/ui/button/LanguageToggle";
import { useLanguage } from "../../context/LanguageContext";

/**
 * Trang đặt lại mật khẩu mới bằng mã OTP được nhập hoặc lấy sẵn từ URL.
 * - Input: Không có
 * - Output: Giao diện biểu mẫu nhập OTP và mật khẩu mới
 */
export default function ResetPassword() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [email, setEmail] = useState(() => searchParams.get("email") || "");
  const [otp, setOtp] = useState(() => searchParams.get("otp") || searchParams.get("token") || "");
  const [isPreFilled] = useState(() =>
    Boolean(searchParams.get("email") && (searchParams.get("otp") || searchParams.get("token")))
  );
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const navigate = useNavigate();
  const { t } = useLanguage();
  const redirectTimerRef = useRef<number | null>(null);

  // Xóa email/otp/token khỏi thanh URL ngay khi nạp trang để không lộ qua lịch sử hoặc Referer
  useEffect(() => {
    if (searchParams.has("email") || searchParams.has("otp") || searchParams.has("token")) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  /**
   * Kiểm tra OTP, mật khẩu mới và gửi yêu cầu đặt lại mật khẩu.
   * - Input: Sự kiện gửi biểu mẫu (React.FormEvent)
   * - Output: Không trả về (hiển thị thông báo kết quả và hẹn giờ chuyển trang)
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setError(t('forgotPassword.emailRequired'));
      return;
    }
    if (!otp.trim()) {
      setError(t('resetPassword.otpRequired'));
      return;
    }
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
      const res = await authService.resetPasswordOtp(email, otp, newPassword);
      setSuccessMsg(res.message || t('resetPassword.successMessage'));

      if (res.user && res.token) {
        useAuthStore.getState().setAuth(res.user, res.token);
        redirectTimerRef.current = window.setTimeout(() => {
          navigate(PATHS.DASHBOARD);
        }, 800);
      } else {
        redirectTimerRef.current = window.setTimeout(() => {
          navigate(PATHS.LOGIN);
        }, 1500);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.failedDefault'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrapper" style={{ backgroundColor: theme.colors.background, position: 'relative' }}>
      {/* Nút chuyển ngôn ngữ ở góc trên bên phải */}
      <div style={{ position: 'absolute', top: '24px', right: '24px', zIndex: 20 }}>
        <LanguageToggle />
      </div>

      <LeftLoginBox />
      <div className="right-panel">
        <ShwiIcon size={22} mobile />

        <div className="form-wrapper">
          <div className="form-header">
            <Title
              mb={"0"}
              fontSize={"2.4rem"}
              lineHeight={1.1}
              multiLine={[
                { text: t('resetPassword.title1'), color: theme.colors.title },
                { text: t('resetPassword.title2'), color: theme.colors.primary }
              ]}
            />
            <Description
              mt={"0.5rem"}
              fontSize={"0.9rem"}
              content={isPreFilled ? t('resetPassword.descriptionPreFilled') : t('resetPassword.descriptionNormal')}
            />
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            {error && (
              <div className="auth-error-banner" role="alert">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="auth-success-banner" role="status">
                {successMsg}
              </div>
            )}

            {/* Email & OTP (ẩn nếu đã có sẵn từ modal hoặc URL) */}
            {!isPreFilled && (
              <>
                <InputGroup
                  id={"email"}
                  label={t('login.emailLabel')}
                  type={"email"}
                  placeholder={t('login.emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e)}
                />
                <InputGroup
                  id={"otp"}
                  label={t('resetPassword.otpLabel')}
                  type={"text"}
                  placeholder={t('resetPassword.otpPlaceholder')}
                  value={otp}
                  onChange={(e) => setOtp(e)}
                />
              </>
            )}

            {/* Ô nhập mật khẩu mới */}
            <PasswordInputGroup
              password={newPassword}
              setPassword={(e) => setNewPassword(e)}
              showForgotPassword={false}
            />

            {/* Ô xác nhận lại mật khẩu */}
            <div className="input-group" style={{ marginBottom: '1.25rem' }}>
              <label
                htmlFor="reset-confirm-password"
                className="input-label"
                style={{ color: theme.colors.text2 }}
              >
                {t('resetPassword.confirmPasswordLabel')}
              </label>
              <div className="input-wrap">
                <input
                  id="reset-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  placeholder={t('resetPassword.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="text-input"
                  style={{
                    backgroundColor: theme.colors.inputbg,
                    color: theme.colors.title,
                    boxSizing: 'border-box',
                  }}
                  required
                />
              </div>
            </div>

            {/* Nút xác nhận đặt lại mật khẩu */}
            <SubmitButton
              label={loading ? t('common.resetting') : t('resetPassword.submitBtn')}
              disabled={loading}
            />
          </form>

          <p className="footer-text">
            {t('common.backTo')}{" "}
            <Link to={PATHS.LOGIN} className="footer-link">
              {t('register.loginLink')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
