import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { getThemeStyles } from '../../../config/theme';
import { useLanguage } from '../../../context/LanguageContext';
import { PATHS } from '../../../routes/paths';
import { useThemeStore } from '../../../store/useThemeStore';
import { isChunkOrCssPreloadError } from '../../../utils/chunkLoadRecovery';
import './RouteErrorBoundary.css';

function extractSafeErrorSummary(error: unknown): string {
  if (isRouteErrorResponse(error)) {
    return `${error.status} ${error.statusText || ''}`.trim();
  }
  if (error instanceof Error) {
    return error.message.slice(0, 180);
  }
  if (typeof error === 'string') {
    return error.slice(0, 180);
  }
  return '';
}

/**
 * Màn hình khôi phục lỗi cấp Router tuân theo design tokens sáng/tối của Shwi,
 * thay thế giao diện báo lỗi mặc định của React Router và hỗ trợ tải lại bản build mới.
 */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
  const { t } = useLanguage();

  const isChunkUpdateError = isChunkOrCssPreloadError(error);
  const safeDetail = extractSafeErrorSummary(error);

  const title = isChunkUpdateError
    ? t('common.errorBoundaryUpdateTitle')
    : t('common.errorBoundaryTitle');
  const message = isChunkUpdateError
    ? t('common.errorBoundaryUpdateMessage')
    : t('common.errorBoundaryMessage');

  const handleReload = () => {
    window.location.reload();
  };

  const handleGoHome = () => {
    window.location.assign(PATHS.HOME);
  };

  return (
    <main
      className={`app-wrapper route-error-page ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
    >
      <section className="route-error-card" role="alert" aria-live="assertive">
        <div
          className={`route-error-icon-wrap ${
            isChunkUpdateError ? 'route-error-icon-wrap--update' : 'route-error-icon-wrap--danger'
          }`}
          aria-hidden="true"
        >
          <AlertTriangle size={24} strokeWidth={2.2} />
        </div>

        <h1 className="route-error-title">{title}</h1>
        <p className="route-error-message">{message}</p>

        {safeDetail ? (
          <p className="route-error-detail" title={safeDetail}>
            {safeDetail}
          </p>
        ) : null}

        <div className="route-error-actions">
          <button
            type="button"
            className="route-error-btn route-error-btn--primary"
            onClick={handleReload}
          >
            <RefreshCw size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>{t('common.errorBoundaryReloadBtn')}</span>
          </button>

          <button
            type="button"
            className="route-error-btn route-error-btn--secondary"
            onClick={handleGoHome}
          >
            <Home size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>{t('common.errorBoundaryHomeBtn')}</span>
          </button>
        </div>
      </section>
    </main>
  );
}
