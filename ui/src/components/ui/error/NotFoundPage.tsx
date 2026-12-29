import { Link } from 'react-router-dom';
import { Compass, Home, LayoutDashboard } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { PATHS } from '../../../routes/paths';
import { getThemeStyles } from '../../../config/theme';
import { useThemeStore } from '../../../store/useThemeStore';
import { getAuthToken } from '../../../services/apiClient';
import './NotFoundPage.css';

/**
 * Trang 404 thân thiện khi người dùng truy cập đường dẫn không tồn tại.
 */
export default function NotFoundPage() {
  const { t } = useLanguage();
  const isDarkTheme = useThemeStore((s) => s.isDarkTheme);
  const themeStyles = getThemeStyles(isDarkTheme);
  const isSignedIn = Boolean(getAuthToken());

  return (
    <main
      className={`shwi-notfound ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={themeStyles}
    >
      <div className="shwi-notfound-card">
        <div className="shwi-notfound-badge" aria-hidden="true">
          <Compass size={26} />
        </div>
        <p className="shwi-notfound-code">404</p>
        <h1 className="shwi-notfound-title">{t('common.notFoundTitle')}</h1>
        <p className="shwi-notfound-message">{t('common.notFoundMessage')}</p>

        <div className="shwi-notfound-actions">
          {isSignedIn ? (
            <>
              <Link to={PATHS.DASHBOARD} className="shwi-notfound-btn is-primary">
                <LayoutDashboard size={16} aria-hidden="true" />
                <span>{t('common.notFoundDashboardBtn')}</span>
              </Link>
              <Link to={PATHS.HOME} className="shwi-notfound-btn is-secondary">
                <span>{t('common.errorBoundaryHomeBtn')}</span>
              </Link>
            </>
          ) : (
            <Link to={PATHS.HOME} className="shwi-notfound-btn is-primary">
              <Home size={16} aria-hidden="true" />
              <span>{t('common.errorBoundaryHomeBtn')}</span>
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
