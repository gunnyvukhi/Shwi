import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Header.css';
import {
    MessageSquare,
    Bell,
    User,
    Settings,
    Sun,
    Moon,
    LogOut,
    CloudOff,
    RefreshCw
} from 'lucide-react';
import ShwiIcon from '../ui/icon/ShwiIcon';
import LanguageToggle from '../ui/button/LanguageToggle';
import { useAuthStore, useSyncQueueStore, useThemeStore } from '../../store';
import { PATHS } from '../../routes/paths';
import { useLanguage } from '../../context/LanguageContext';
import { getInitials, resolveMediaUrl } from '../../utils/profileUtils';

interface HeaderProps {
    activeNav?: string;
}

/**
 * Thanh tiêu đề chính phía trên gồm điều hướng, nút đổi ngôn ngữ, giao diện sáng/tối và menu tài khoản.
 * - Input: props chính gồm `activeNav` để đánh dấu mục đang chọn.
 * - Output: Giao diện thanh header cố định cho màn hình lớn.
 */
export default function Header({
    activeNav = 'Dashboard'
}: HeaderProps) {
    const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
    const onToggleTheme = useThemeStore((state) => state.toggleTheme);

    const user = useAuthStore((state) => state.user);
    const logout = useAuthStore((state) => state.logout);
    const isOnline = useSyncQueueStore((state) => state.isOnline);
    const pendingCount = useSyncQueueStore((state) => state.pendingCount);
    const isSyncing = useSyncQueueStore((state) => state.isSyncing);
    const triggerFlush = useSyncQueueStore((state) => state.triggerFlush);

    const navigate = useNavigate();
    const { t } = useLanguage();

    const [profileOpen, setProfileOpen] = useState(false);
    const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
    const menuWrapRef = useRef<HTMLDivElement>(null);
    const resolvedAvatarUrl = resolveMediaUrl(user?.profile.avatarUrl, 'avatar-sm');
    const visibleAvatarUrl = resolvedAvatarUrl && resolvedAvatarUrl !== failedAvatarUrl ? resolvedAvatarUrl : null;
    const showSyncPill = !isOnline || pendingCount > 0 || isSyncing;

    useEffect(() => {
        if (!profileOpen) return;
        const handleOutsideClick = (event: MouseEvent) => {
            if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
                setProfileOpen(false);
            }
        };
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setProfileOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [profileOpen]);

    const handleLogout = () => {
        setProfileOpen(false);
        logout();
        navigate(PATHS.LOGIN);
    };

    const navItems = [
        { key: 'dashboard', name: t('nav.dashboard'), path: PATHS.DASHBOARD },
        { key: 'exercise', name: t('nav.exercise'), path: PATHS.WORKOUTS },
        { key: 'nutrition', name: t('nav.nutrition'), path: PATHS.NUTRITION },
        { key: 'profile', name: t('nav.profile'), path: PATHS.PROFILE },
    ];

    return (
        <header className="shwi-app-header">
            <div className="header-content">
                <div className="header-logo-wrap">
                    <ShwiIcon size={20} />
                </div>

                <nav className="desktop-nav" aria-label="Main navigation">
                    {navItems.map((item) => {
                        const isActive =
                            activeNav.toLowerCase() === item.name.toLowerCase() ||
                            activeNav.toLowerCase() === item.key.toLowerCase();
                        return (
                            <a
                                key={item.key}
                                href={item.path}
                                className={isActive ? 'active-primary' : ''}
                                aria-current={isActive ? 'page' : undefined}
                                onClick={(e) => {
                                    e.preventDefault();
                                    navigate(item.path);
                                }}
                            >
                                {item.name}
                            </a>
                        );
                    })}
                </nav>

                <div className="header-actions" ref={menuWrapRef}>
                    {showSyncPill && (
                        <button
                            type="button"
                            className={`header-sync-pill ${!isOnline ? 'is-offline' : isSyncing ? 'is-syncing' : 'is-pending'}`}
                            role="status"
                            aria-live="polite"
                            aria-atomic="true"
                            onClick={() => {
                                if (isOnline && pendingCount > 0 && !isSyncing) {
                                    void triggerFlush();
                                }
                            }}
                            disabled={!isOnline || isSyncing}
                            title={isOnline && pendingCount > 0 ? t('nav.retrySyncTitle') : undefined}
                        >
                            {!isOnline ? (
                                <CloudOff size={14} aria-hidden="true" />
                            ) : (
                                <RefreshCw size={14} className={isSyncing ? 'sync-spin' : ''} aria-hidden="true" />
                            )}
                            <span className="header-sync-text">
                                {!isOnline
                                    ? (pendingCount > 0
                                        ? `${t('nav.offlineMode')} · ${pendingCount}`
                                        : t('nav.offlineMode'))
                                    : isSyncing
                                      ? t('nav.syncingChanges')
                                      : t('nav.pendingSyncCount', { count: pendingCount })}
                            </span>
                        </button>
                    )}
                    <LanguageToggle />
                    <button type="button" className="icon-btn" aria-label="Messages">
                        <MessageSquare size={19} aria-hidden="true" />
                    </button>
                    <button type="button" className="icon-btn" aria-label="Notifications">
                        <Bell size={19} aria-hidden="true" />
                    </button>
                    {onToggleTheme && (
                        <button
                            type="button"
                            className="icon-btn"
                            aria-label="Toggle theme"
                            onClick={onToggleTheme}
                            title={isDarkTheme ? t('nav.lightMode') : t('nav.darkMode')}
                        >
                            {isDarkTheme ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
                        </button>
                    )}

                    <button
                        type="button"
                        className="avatar-btn"
                        onClick={() => setProfileOpen((prev) => !prev)}
                        aria-label="User menu"
                        aria-expanded={profileOpen}
                        aria-haspopup="menu"
                    >
                        {visibleAvatarUrl ? (
                            <img
                                src={visibleAvatarUrl}
                                alt={user?.profile.name || 'User Avatar'}
                                onError={() => setFailedAvatarUrl(resolvedAvatarUrl)}
                            />
                        ) : (
                            <span className="avatar-btn-initials" aria-hidden="true">
                                {getInitials(user?.profile.name)}
                            </span>
                        )}
                    </button>

                    {profileOpen && (
                        <div className="dropdown-menu" role="menu">
                            <button
                                type="button"
                                className="dropdown-header"
                                onClick={() => { setProfileOpen(false); navigate(PATHS.PROFILE); }}
                                role="menuitem"
                            >
                                <p className="dropdown-name">{user?.profile.name || t('profile.roleAthlete')}</p>
                                {user?.profile.email && <p className="dropdown-email">{user.profile.email}</p>}
                            </button>
                            <div className="dropdown-divider"></div>
                            <button
                                type="button"
                                className="dropdown-item"
                                onClick={() => { setProfileOpen(false); navigate(PATHS.PROFILE); }}
                                role="menuitem"
                            >
                                <User size={16} aria-hidden="true" /> {t('nav.profile')}
                            </button>
                            <button
                                type="button"
                                className="dropdown-item"
                                onClick={() => { setProfileOpen(false); navigate(`${PATHS.PROFILE}?tab=settings`); }}
                                role="menuitem"
                            >
                                <Settings size={16} aria-hidden="true" /> {t('nav.settings')}
                            </button>
                            {onToggleTheme && (
                                <button type="button" className="dropdown-item" onClick={onToggleTheme} role="menuitem">
                                    {isDarkTheme ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
                                    {isDarkTheme ? t('nav.lightMode') : t('nav.darkMode')}
                                </button>
                            )}
                            <div className="dropdown-divider"></div>
                            <button type="button" className="dropdown-item danger" onClick={handleLogout} role="menuitem">
                                <LogOut size={16} aria-hidden="true" /> {t('nav.logout')}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}
