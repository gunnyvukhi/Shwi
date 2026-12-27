import type { AuthResponse } from '../types/auth';
import { AUTH_API, parseJsonSafe } from './apiClient';

type LoginAuthError = Error & {
  requireVerification?: boolean;
  email?: string;
};

export const authService = {
  /**
   * Đăng ký tài khoản người dùng mới qua API.
   */
  async register(name: string, email: string, password: string): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Failed to register account'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Xác thực mã OTP email sau khi đăng ký.
   */
  async verifyEmailOtp(email: string, otp: string): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/verify-email-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Invalid OTP verification code'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Gửi lại mã OTP xác thực tới email người dùng.
   */
  async resendOtp(email: string, purpose: string = 'email_verification'): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/resend-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, purpose }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Failed to resend OTP code'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Đăng nhập bằng email và mật khẩu; ném lỗi kèm cờ requireVerification nếu tài khoản chưa xác thực email.
   */
  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const data = await parseJsonSafe(res);
    if (!res.ok) {
      const errObj: LoginAuthError = new Error(String(data.error || 'Invalid email or password'));
      if (data.requireVerification) {
        errObj.requireVerification = true;
        errObj.email = typeof data.email === 'string' ? data.email : email;
      }
      throw errObj;
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Gửi yêu cầu đặt lại mật khẩu để nhận mã OTP qua email.
   */
  async forgotPassword(email: string): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Failed to request password reset'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Đặt lại mật khẩu mới bằng mã OTP đã nhận qua email.
   */
  async resetPasswordOtp(email: string, otp: string, newPassword: string): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/reset-password-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, newPassword }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Failed to reset password'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Đăng nhập hoặc tạo tài khoản thông qua Google OAuth bằng token xác thực phía máy chủ.
   */
  async googleLogin(payload: { idToken?: string; accessToken?: string }): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Google login failed'));
    }
    return data as unknown as AuthResponse;
  },

  /**
   * Đăng nhập hoặc tạo tài khoản thông qua Apple Sign-In bằng identityToken xác thực phía máy chủ.
   */
  async appleLogin(payload: { identityToken: string; name?: string; email?: string }): Promise<AuthResponse> {
    const res = await fetch(`${AUTH_API}/apple`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Apple login failed'));
    }
    return data as unknown as AuthResponse;
  },
};
