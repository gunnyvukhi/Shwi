import { createBrowserRouter } from 'react-router-dom';
import { PATHS } from './paths';

import { ProtectedRoute } from './ProtectedRoute';
import { PublicRoute } from './PublicRoute';
import { RouteErrorBoundary } from '../components/ui/error/RouteErrorBoundary';
import NotFoundPage from '../components/ui/error/NotFoundPage';
import {
  LazyDashboard,
  LazyForgotPassword,
  LazyHome,
  LazyLogin,
  LazyNutrition,
  LazyProfile,
  LazyRegister,
  LazyResetPassword,
  LazyWorkouts,
  LazyWorkoutSession,
} from './lazyPages';

export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorBoundary />,
    children: [
      // Nhóm 1: Các trang ai cũng vào được (Landing page, Giới thiệu,...)
      {
        path: PATHS.HOME,
        element: <LazyHome />,
      },

      // Nhóm 2: Các trang Public (Chỉ dành cho người CHƯA đăng nhập)
      {
        element: <PublicRoute />,
        children: [
          {
            path: PATHS.LOGIN,
            element: <LazyLogin />,
          },
          {
            path: PATHS.REGISTER,
            element: <LazyRegister />,
          },
          {
            path: PATHS.FORGOTPASSWORD,
            element: <LazyForgotPassword />,
          },
          {
            path: PATHS.RESET_PASSWORD,
            element: <LazyResetPassword />,
          },
        ],
      },

      // Nhóm 3: Các trang Protected (Chỉ dành cho người ĐÃ đăng nhập)
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: PATHS.DASHBOARD,
            element: <LazyDashboard />,
          },
          {
            path: PATHS.WORKOUTS,
            element: <LazyWorkouts />,
          },
          {
            path: PATHS.WORKOUT_SESSION,
            element: <LazyWorkoutSession />,
          },
          {
            path: PATHS.NUTRITION,
            element: <LazyNutrition />,
          },
          {
            path: PATHS.PROFILE,
            element: <LazyProfile />,
          },
        ],
      },

      // Nhóm 4: Bắt lỗi 404
      {
        path: PATHS.NOT_FOUND,
        element: <NotFoundPage />,
      },
    ],
  },
]);
