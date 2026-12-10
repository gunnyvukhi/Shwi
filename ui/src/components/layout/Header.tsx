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
    LogOut
} from 'lucide-react';
import ShwiIcon from '../ui/icon/ShwiIcon';
import LanguageToggle from '../ui/button/LanguageToggle';
import { useAuthStore, useThemeStore } from '../../store';
import { PATHS } from '../../routes/paths';
import { useLanguage } from '../../context/LanguageContext';

interface HeaderProps {
    isDarkTheme?: boolean;
    onToggleTheme?: () => void;
    activeNav?: string;
}

export default function Header({
    isDarkTheme: propIsDarkTheme,
    onToggleTheme: propOnToggleTheme,
    activeNav = 'Dashboard'
}: HeaderProps) {
    const storeTheme = useThemeStore((state) => state.isDarkTheme);
    const storeToggleTheme = useThemeStore((state) => state.toggleTheme);
    const isDarkTheme = propIsDarkTheme !== undefined ? propIsDarkTheme : storeTheme;
    const onToggleTheme = propOnToggleTheme || storeToggleTheme;

    const user = useAuthStore((state) => state.user);
    const logout = useAuthStore((state) => state.logout);

    const navigate = useNavigate();
    const { t } = useLanguage();

    const [profileOpen, setProfileOpen] = useState(false);
    const menuWrapRef = useRef<HTMLDivElement>(null);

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
        { key: 'nutrition', name: t('nav.nutrition'), path: '#' },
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
                                    if (item.path !== '#') {
                                        navigate(item.path);
                                    }
                                }}
                            >
                                {item.name}
                            </a>
                        );
                    })}
                </nav>

                <div className="header-actions" ref={menuWrapRef}>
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
                        <img
                            src={user?.profile.avatarUrl || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=64&h=64"}
                            alt="User Avatar"
                        />
                    </button>

                    {profileOpen && (
                        <div className="dropdown-menu" role="menu">
                            <button
                                type="button"
                                className="dropdown-header"
                                onClick={() => { setProfileOpen(false); navigate(PATHS.PROFILE); }}
                                role="menuitem"
                            >
                                <p className="dropdown-name">{user?.profile.name || 'Riku'}</p>
                                <p className="dropdown-email">{user?.profile.email || 'NPC@shwi.com'}</p>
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
                                onClick={() => setProfileOpen(false)}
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
