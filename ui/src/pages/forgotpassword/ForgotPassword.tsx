import { useState } from "react";
import { Link, useNavigate } from 'react-router-dom';
import { PATHS } from '../../routes/paths';
import { authService } from '../../services/authService';

import type { AuthResponse } from '../../types/auth';
import '../login/Login.css';
import theme from "../../config/theme";
import LeftLoginBox from "../../components/ui/box/LeftLoginBox";
import Title from "../../components/ui/Text/Title";
import Description from "../../components/ui/Text/Description";
import InputGroup from "../../components/ui/input/InputGroup";
import SubmitButton from "../../components/ui/button/SubmitButton";
import SocialButton from "../../components/ui/button/SocialButton";
import OtpVerificationModal from "../../components/ui/modal/OtpVerificationModal";
import LanguageToggle from "../../components/ui/button/LanguageToggle";
import ShwiIcon from "../../components/ui/icon/ShwiIcon";
import { useAuthStore } from '../../store/useAuthStore';
import { useLanguage } from "../../context/LanguageContext";

/**
 * Trang quên mật khẩu cho phép nhập email để nhận mã OTP đặt lại mật khẩu.
 * - Input: Không có
 * - Output: Giao diện yêu cầu khôi phục mật khẩu và modal xác thực OTP
 */
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOtpModal, setShowOtpModal] = useState(false);

  const navigate = useNavigate();
  const { t } = useLanguage();

  /**
   * Xử lý gửi biểu mẫu yêu cầu đặt lại mật khẩu qua email.
   * - Input: Sự kiện gửi biểu mẫu (React.FormEvent)
   * - Output: Không trả về (mở modal OTP hoặc chuyển sang trang đặt lại mật khẩu)
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError(t('forgotPassword.emailRequired'));
      return;
    }

    setLoading(true);

    try {
      const res = await authService.forgotPassword(email);
      if (res.requireOtp) {
        setShowOtpModal(true);
      } else {
        navigate(`${PATHS.RESET_PASSWORD}?email=${encodeURIComponent(email)}`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.failedDefault'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Xử lý sau khi xác thực OTP thành công.
   * - Input: Dữ liệu phản hồi xác thực (AuthResponse)
   * - Output: Không trả về (đóng modal, lưu phiên đăng nhập nếu có hoặc chuyển trang)
   */
  const handleOtpSuccess = (data: AuthResponse) => {
    setShowOtpModal(false);
    if (data.user && data.token) {
      useAuthStore.getState().setAuth(data.user, data.token);
      navigate(PATHS.DASHBOARD);
    } else {
      navigate(PATHS.LOGIN);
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

      {/* Khung bên phải — biểu mẫu quên mật khẩu */}
      <div className="right-panel">
        <ShwiIcon size={22} mobile />
        <div className="form-wrapper">
          <div className="form-header">
            <Title
              mb={"0"}
              fontSize={"2.4rem"}
              lineHeight={1.1}
              multiLine={[
                { text: t('forgotPassword.title1'), color: theme.colors.title },
                { text: t('forgotPassword.title2'), color: theme.colors.primary }
              ]}
            />
            <Description
              mt={"0.5rem"}
              mb={"0"}
              fontSize={"0.9rem"}
              content={t('forgotPassword.description')}
            />
          </div>

          <form onSubmit={handleSubmit} className="login-form">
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

            {/* Nút gửi yêu cầu */}
            <SubmitButton
              label={loading ? t('common.sendingOtp') : t('forgotPassword.submitBtn')}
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
              <SocialButton name="Google" onError={setError} />
              <SocialButton name="Apple" onError={setError} />
            </div>
          </form>

          <p className="footer-text">
            {t('forgotPassword.rememberPassword')}{" "}
            <Link to={PATHS.LOGIN} className="footer-link">
              {t('register.loginLink')}
            </Link>
          </p>
        </div>
      </div>

      {showOtpModal && (
        <OtpVerificationModal
          email={email}
          purpose="password_reset"
          onSuccess={handleOtpSuccess}
          onClose={() => setShowOtpModal(false)}
        />
      )}
    </div>
  );
}
