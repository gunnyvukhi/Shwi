import type { User } from './user';

export interface AuthResponse {
    message: string;
    token?: string;
    user?: User;
    requireOtp?: boolean;
    requireVerification?: boolean;
    email?: string;
    error?: string;
}
