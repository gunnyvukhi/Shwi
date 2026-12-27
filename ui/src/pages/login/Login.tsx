import { useState } from "react";
import { Link, useNavigate } from 'react-router-dom';
import { PATHS } from '../../routes/paths';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';

import type { AuthResponse } from '../../types/auth';

import "./Login.css";

import theme from "../../config/theme";
import LeftLoginBox from "../../components/ui/box/LeftLoginBox";
import Title from "../../components/ui/Text/Title";
import Description from "../../components/ui/Text/Description";
import InputGroup from "../../components/ui/input/InputGroup";
import PasswordInputGroup from "../../components/ui/input/PasswordInputGroup";
import Checkbox from "../../components/ui/input/Checkbox";
import SubmitButton from "../../components/ui/button/SubmitButton";
import SocialButton from "../../components/ui/button/SocialButton";
import OtpVerificationModal from "../../components/ui/modal/OtpVerificationModal";
import LanguageToggle from "../../components/ui/button/LanguageToggle";
import ShwiIcon from "../../components/ui/icon/ShwiIcon";
import { useLanguage } from "../../context/LanguageContext";

/**
 * Trang đăng nhập tài khoản bằng email, mật khẩu hoặc mạng xã hội.
 * - Input: Không có
 * - Output: Giao diện biểu mẫu đăng nhập và modal xác thực OTP nếu tài khoản chưa xác minh
 */
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);

  const setAuth = useAuthStore((state) => state.setAuth);
  const navigate = useNavigate();
  const { t } = useLanguage();

  /**
   * Xử lý gửi biểu mẫu đăng nhập và điều hướng hoặc mở modal OTP nếu cần xác minh.
   * - Input: Sự kiện gửi biểu mẫu (React.FormEvent)
   * - Output: Không trả về (lưu token, điều hướng sang Dashboard hoặc hiển thị lỗi)
   */
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError(t('register.emailRequired'));
      return;
    }
    if (!password) {
      setError(t('login.loginFailedDefault'));
      return;
    }

    setLoading(true);

    try {
      const res = await authService.login(email.trim(), password);
      if (res.user && res.token) {
        setAuth(res.user, res.token, { rememberMe });
        navigate(PATHS.DASHBOARD);
      }
    } catch (err: unknown) {
      const loginErr = err as { requireVerification?: boolean; message?: string };
      if (loginErr.requireVerification) {
        setShowOtpModal(true);
        setError(t('login.unverifiedError'));
      } else {
        setError(loginErr.message || t('login.loginFailedDefault'));
      }
    } finally {
      setLoading(false);
    }
  };

  /**
   * Xử lý sau khi xác thực OTP thành công để lưu thông tin đăng nhập và vào Dashboard.
   * - Input: Dữ liệu phản hồi xác thực (AuthResponse)
   * - Output: Không trả về
   */
  const handleOtpSuccess = (data: AuthResponse) => {
    setShowOtpModal(false);
    if (data.user && data.token) {
      useAuthStore.getState().setAuth(data.user, data.token, { rememberMe });
      navigate(PATHS.DASHBOARD);
    }
  };

  return (
    <div className="login-wrapper" style={{ backgroundColor: theme.colors.background, position: 'relative' }}>
      {/* Nút chuyển ngôn ngữ ở góc trên bên phải */}
      <div style={{ position: 'absolute', top: '24px', right: '24px', zIndex: 20 }}>
        <LanguageToggle />
      </div>

      {/* Khung bên trái — ảnh phòng tập */}
      <LeftLoginBox />

      {/* Khung bên phải — biểu mẫu đăng nhập */}
      <div className="right-panel">
        <ShwiIcon size={22} mobile />
        <div className="form-wrapper">
          <div className="form-header">
            <Title
              mb={"0"}
              fontSize={"2.4rem"}
              lineHeight={1.1}
              multiLine={[
                { text: t('login.welcomeTitle1'), color: theme.colors.title },
                { text: t('login.welcomeTitle2'), color: theme.colors.primary }
              ]}
            />
            <Description
              mt={"0.5rem"}
              mb={"0"}
              fontSize={"0.9rem"}
              content={t('login.description')}
            />
          </div>

          <form onSubmit={handleLoginSubmit} className="login-form">
            {error && (
              <div className="auth-error-banner" role="alert">
                {error}
              </div>
            )}

            {/* Ô nhập email */}
            <InputGroup
              id={"email"}
              label={t('login.emailLabel')}
              type={"email"}
              placeholder={t('login.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e)}
            />

            {/* Ô nhập mật khẩu */}
            <PasswordInputGroup
              password={password}
              setPassword={(e) => setPassword(e)}
              showForgotPassword={true}
            />

            {/* Tùy chọn ghi nhớ đăng nhập */}
            <Checkbox
              label={t('login.keepLoggedIn')}
              checked={rememberMe}
              onChange={(e) => setRememberMe(e)}
            />

            {/* Nút đăng nhập */}
            <SubmitButton
              label={loading ? t('login.submitBtnLoading') : t('login.submitBtn')}
              disabled={loading}
            />

            {/* Đường phân cách */}
            <div className="divider-group">
              <div className="divider-line" />
              <span className="divider-text">{t('common.or')}</span>
              <div className="divider-line" />
            </div>

            {/* Nút đăng nhập qua mạng xã hội */}
            <div className="social-group">
              <SocialButton name="Google" rememberMe={rememberMe} onError={setError} />
              <SocialButton name="Apple" rememberMe={rememberMe} onError={setError} />
            </div>
          </form>

          <p className="footer-text">
            {t('login.newToApp')}{" "}
            <Link to={PATHS.REGISTER} className="footer-link">
              {t('login.createAccountLink')}
            </Link>
          </p>
        </div>
      </div>

      {showOtpModal && (
        <OtpVerificationModal
          email={email}
          purpose="email_verification"
          onSuccess={handleOtpSuccess}
          onClose={() => setShowOtpModal(false)}
        />
      )}
    </div>
  );
}
