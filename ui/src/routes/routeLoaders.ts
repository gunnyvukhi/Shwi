export const loadHome = () => import('../pages/home/Home');
export const loadLogin = () => import('../pages/login/Login');
export const loadRegister = () => import('../pages/register/Register');
export const loadForgotPassword = () => import('../pages/forgotpassword/ForgotPassword');
export const loadResetPassword = () => import('../pages/resetpassword/ResetPassword');
export const loadDashboard = () => import('../pages/dashbroad/Dashbroad');
export const loadWorkouts = () => import('../pages/workouts/Workouts');
export const loadWorkoutSession = () => import('../pages/workoutSession/WorkoutSession');
export const loadNutrition = () => import('../pages/nutrition/Nutrition');
export const loadProfile = () => import('../pages/profile/Profile');

let hasPreloadedAppRoutes = false;

/**
 * Tải ngầm mã JS của các route nội bộ khi trình duyệt rảnh để chuyển trang tức thì.
 */
export function preloadAppRouteChunks(): void {
  if (hasPreloadedAppRoutes || typeof window === 'undefined') return;
  hasPreloadedAppRoutes = true;

  const scheduleIdle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 250));
  scheduleIdle(() => {
    void loadWorkouts().catch(() => undefined);
    void loadNutrition().catch(() => undefined);
    void loadProfile().catch(() => undefined);
    void loadWorkoutSession().catch(() => undefined);
  });
}
