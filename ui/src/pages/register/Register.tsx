import { useState } from "react";
import { Link, useNavigate } from 'react-router-dom';
import { PATHS } from '../../routes/paths';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';

import type { AuthResponse } from '../../types/auth';
import '../login/Login.css';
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
 * Trang đăng ký tài khoản mới kèm kiểm tra dữ liệu đầu vào và xác thực OTP.
 * - Input: Không có
 * - Output: Giao diện biểu mẫu đăng ký và modal xác thực OTP
 */
export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);

  const navigate = useNavigate();
  const { t } = useLanguage();

  /**
   * Kiểm tra thông tin đăng ký và gửi yêu cầu tạo tài khoản mới.
   * - Input: Sự kiện gửi biểu mẫu (React.FormEvent)
   * - Output: Không trả về (mở modal OTP, lưu phiên đăng nhập hoặc chuyển trang)
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError(t('register.nameRequired'));
      return;
    }
    if (!email.trim()) {
      setError(t('register.emailRequired'));
      return;
    }
    if (password.length < 6) {
      setError(t('register.passwordMinLength'));
      return;
    }

    setLoading(true);

    try {
      const res = await authService.register(name, email, password);
      if (res.requireOtp) {
        setShowOtpModal(true);
      } else if (res.user && res.token) {
        useAuthStore.getState().setAuth(res.user, res.token, { rememberMe });
        navigate(PATHS.DASHBOARD);
      } else {
        navigate(PATHS.LOGIN);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('register.failedDefault'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Xử lý sau khi xác thực OTP đăng ký thành công.
   * - Input: Dữ liệu phản hồi xác thực (AuthResponse)
   * - Output: Không trả về (lưu thông tin đăng nhập hoặc chuyển về trang đăng nhập)
   */
  const handleOtpSuccess = (data: AuthResponse) => {
    setShowOtpModal(false);
    if (data.user && data.token) {
      useAuthStore.getState().setAuth(data.user, data.token, { rememberMe });
      navigate(PATHS.DASHBOARD);
    } else {
      navigate(PATHS.LOGIN);
    }
  };

  return (
    <div className="login-wrapper login-wrapper--register" style={{ backgroundColor: theme.colors.background, position: 'relative' }}>
      {/* Nút chuyển ngôn ngữ ở góc trên bên phải */}
      <div style={{ position: 'absolute', top: '24px', right: '24px', zIndex: 20 }}>
        <LanguageToggle />
      </div>

      {/* Khung bên trái — ảnh phòng tập */}
      <LeftLoginBox />

      {/* Khung bên phải — biểu mẫu đăng ký */}
      <div className="right-panel">
        <ShwiIcon size={22} mobile />
        <div className="form-wrapper">
          <div className="form-header">
            <Title
              mb={"0"}
              fontSize={"2.4rem"}
              lineHeight={1.1}
              multiLine={[
                { text: t('register.joinTitle1'), color: theme.colors.title },
                { text: t('register.joinTitle2'), color: theme.colors.primary }
              ]}
            />
            <Description
              mt={"0.5rem"}
              mb={"0"}
              fontSize={"0.9rem"}
              content={t('register.description')}
            />
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            {error && (
              <div className="auth-error-banner" role="alert">
                {error}
              </div>
            )}

            {/* Ô nhập họ tên */}
            <InputGroup
              id={"name"}
              label={t('register.fullNameLabel')}
              type={"text"}
              placeholder={t('register.fullNamePlaceholder')}
              value={name}
              onChange={(e) => setName(e)}
            />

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
              showForgotPassword={false}
            />

            {/* Tùy chọn ghi nhớ đăng nhập */}
            <Checkbox
              label={t('login.keepLoggedIn')}
              checked={rememberMe}
              onChange={(e) => setRememberMe(e)}
            />

            {/* Nút đăng ký */}
            <SubmitButton
              label={loading ? t('common.sendingOtp') : t('register.submitBtn')}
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
            {t('register.alreadyHaveAccount')}{" "}
            <Link to={PATHS.LOGIN} className="footer-link">
              {t('register.loginLink')}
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
