import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import {
  AppShellSkeleton,
  AuthSplitPageSkeleton,
  HomePageSkeleton,
} from '../components/ui/skeleton/PageSkeletons';
import { parseProfileTab } from '../utils/profileUtils';
import {
  loadDashboard,
  loadForgotPassword,
  loadHome,
  loadLogin,
  loadNutrition,
  loadProfile,
  loadRegister,
  loadResetPassword,
  loadWorkouts,
  loadWorkoutSession,
} from './routeLoaders';

const HomePage = lazy(loadHome);
const LoginPage = lazy(loadLogin);
const RegisterPage = lazy(loadRegister);
const ForgotPasswordPage = lazy(loadForgotPassword);
const ResetPasswordPage = lazy(loadResetPassword);
const DashboardPage = lazy(loadDashboard);
const WorkoutsPage = lazy(loadWorkouts);
const WorkoutSessionPage = lazy(loadWorkoutSession);
const NutritionPage = lazy(loadNutrition);
const ProfilePage = lazy(loadProfile);

function renderLazy(Component: ComponentType, fallback: ReactNode) {
  return (
    <Suspense fallback={fallback}>
      <Component />
    </Suspense>
  );
}

export function LazyHome() {
  return renderLazy(HomePage, <HomePageSkeleton />);
}

export function LazyLogin() {
  return renderLazy(LoginPage, <AuthSplitPageSkeleton variant="login" />);
}

export function LazyRegister() {
  return renderLazy(RegisterPage, <AuthSplitPageSkeleton variant="register" />);
}

export function LazyForgotPassword() {
  return renderLazy(ForgotPasswordPage, <AuthSplitPageSkeleton variant="forgot-password" />);
}

export function LazyResetPassword() {
  return renderLazy(ResetPasswordPage, <AuthSplitPageSkeleton variant="reset-password" />);
}

export function LazyDashboard() {
  return renderLazy(DashboardPage, <AppShellSkeleton variant="dashboard" />);
}

export function LazyWorkouts() {
  return renderLazy(WorkoutsPage, <AppShellSkeleton variant="workouts" />);
}

export function LazyWorkoutSession() {
  return renderLazy(WorkoutSessionPage, <AppShellSkeleton variant="session" />);
}

export function LazyNutrition() {
  return renderLazy(NutritionPage, <AppShellSkeleton variant="nutrition" />);
}

export function LazyProfile() {
  const tab =
    typeof window !== 'undefined'
      ? parseProfileTab(new URLSearchParams(window.location.search).get('tab'))
      : 'overview';
  return renderLazy(ProfilePage, <AppShellSkeleton variant="profile" profileTab={tab} />);
}
