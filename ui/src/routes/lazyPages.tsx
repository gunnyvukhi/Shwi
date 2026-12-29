import { Suspense, type ComponentType, type ReactNode } from 'react';
import {
  AppShellSkeleton,
  AuthSplitPageSkeleton,
  HomePageSkeleton,
} from '../components/ui/skeleton/PageSkeletons';
import { parseProfileTab } from '../utils/profileUtils';
import { lazyWithChunkRecovery } from '../utils/chunkLoadRecovery';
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

const HomePage = lazyWithChunkRecovery(loadHome);
const LoginPage = lazyWithChunkRecovery(loadLogin);
const RegisterPage = lazyWithChunkRecovery(loadRegister);
const ForgotPasswordPage = lazyWithChunkRecovery(loadForgotPassword);
const ResetPasswordPage = lazyWithChunkRecovery(loadResetPassword);
const DashboardPage = lazyWithChunkRecovery(loadDashboard);
const WorkoutsPage = lazyWithChunkRecovery(loadWorkouts);
const WorkoutSessionPage = lazyWithChunkRecovery(loadWorkoutSession);
const NutritionPage = lazyWithChunkRecovery(loadNutrition);
const ProfilePage = lazyWithChunkRecovery(loadProfile);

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
