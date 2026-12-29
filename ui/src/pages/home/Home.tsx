import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import heroGymImg from '../../assets/home/hero-gym-floor.jpg';
import platesImg from '../../assets/home/editorial-plates.jpg';
import recoveryImg from '../../assets/home/editorial-recovery.jpg';
import LanguageToggle from '../../components/ui/button/LanguageToggle';
import ShwiIcon from '../../components/ui/icon/ShwiIcon';
import { getThemeStyles } from '../../config/theme';
import { useLanguage } from '../../context/LanguageContext';
import { PATHS } from '../../routes/paths';
import { useAuthStore } from '../../store/useAuthStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useHomeReveal } from './useHomeReveal';
import './Home.css';

type DemoExerciseId = 'bench' | 'squat';
type HomeSectionId = 'training' | 'nutrition' | 'tracking';

const HOME_SECTION_IDS: readonly HomeSectionId[] = ['training', 'nutrition', 'tracking'];

function getDocumentOffsetTop(element: HTMLElement): number {
  let top = 0;
  let current: HTMLElement | null = element;
  while (current) {
    top += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return top;
}

function revealElementTree(element: HTMLElement | null): void {
  if (!element) return;
  if (
    element.hasAttribute('data-reveal') &&
    element.dataset.revealState !== 'visible' &&
    element.dataset.revealState !== 'settled'
  ) {
    element.dataset.revealState = 'settled';
  }
  element.querySelectorAll<HTMLElement>('[data-reveal]').forEach((child) => {
    if (child.dataset.revealState !== 'visible' && child.dataset.revealState !== 'settled') {
      child.dataset.revealState = 'settled';
    }
  });
}

function prefersReducedMotionEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface DemoSetItem {
  weight: number;
  reps: number;
}

const SHEET_SETS: Record<DemoExerciseId, DemoSetItem[]> = {
  bench: [
    { weight: 80, reps: 8 },
    { weight: 85, reps: 8 },
    { weight: 90, reps: 6 },
    { weight: 90, reps: 6 },
  ],
  squat: [
    { weight: 110, reps: 6 },
    { weight: 120, reps: 5 },
    { weight: 125, reps: 5 },
    { weight: 125, reps: 5 },
  ],
};

const WEIGHT_POINTS = [
  { label: '07/26', value: 75.2, x: 14, y: 12 },
  { label: '08/26', value: 74.6, x: 56, y: 20 },
  { label: '09/26', value: 73.9, x: 98, y: 29 },
  { label: '10/26', value: 73.5, x: 140, y: 34 },
  { label: '11/26', value: 72.9, x: 182, y: 42 },
  { label: '12/26', value: 72.4, x: 224, y: 48 },
];

/**
 * Trang chủ giới thiệu ứng dụng theo phong cách nhật ký tập gym kiến trúc hiện đại,
 * kết hợp khung ảnh studio, thanh điều khiển nổi mờ, lưới Bento bất đối xứng và footer kiến trúc tối.
 * - Input: Không có.
 * - Output: Giao diện trang chủ hỗ trợ song ngữ Anh/Việt và chế độ Sáng/Tối.
 */
export default function Home() {
  const pageRef = useRef<HTMLDivElement>(null);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const manualNavLockUntilRef = useRef<number>(0);
  const wasMobileMenuOpenRef = useRef<boolean>(false);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isDarkTheme = useThemeStore((state) => state.isDarkTheme);
  const handleToggleTheme = useThemeStore((state) => state.toggleTheme);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<HomeSectionId | null>(null);
  const [highlightedSection, setHighlightedSection] = useState<HomeSectionId | null>(null);
  const [activeExercise, setActiveExercise] = useState<DemoExerciseId>('bench');
  const [completedByExercise, setCompletedByExercise] = useState<Record<DemoExerciseId, boolean[]>>({
    bench: [true, true, true, false],
    squat: [true, true, false, false],
  });

  useHomeReveal(pageRef);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (mobileMenuOpen) {
      wasMobileMenuOpenRef.current = true;
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          setMobileMenuOpen(false);
        }
      };

      const mediaQuery =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(min-width: 1024px)')
          : null;
      const handleBreakpointChange = (event: MediaQueryListEvent) => {
        if (event.matches) {
          setMobileMenuOpen(false);
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      mediaQuery?.addEventListener('change', handleBreakpointChange);

      return () => {
        document.body.style.overflow = previousOverflow;
        window.removeEventListener('keydown', handleKeyDown);
        mediaQuery?.removeEventListener('change', handleBreakpointChange);
      };
    }

    if (wasMobileMenuOpenRef.current) {
      wasMobileMenuOpenRef.current = false;
      menuToggleRef.current?.focus({ preventScroll: true });
    }
    return undefined;
  }, [mobileMenuOpen]);

  useEffect(() => {
    let rafId = 0;

    const updateActiveSection = () => {
      rafId = 0;
      if (Date.now() < manualNavLockUntilRef.current) return;

      const navHeight = pageRef.current?.querySelector<HTMLElement>('.home-nav')?.offsetHeight ?? 64;
      const probeY = window.scrollY + navHeight + 80;

      const trainingEl = document.getElementById('training');
      const fuelEl = document.getElementById('fuel-recovery');
      const trackingEl = document.getElementById('tracking');

      const trainingTop = trainingEl ? getDocumentOffsetTop(trainingEl) : Infinity;
      const fuelTop = fuelEl ? getDocumentOffsetTop(fuelEl) : Infinity;
      const trackingTop = trackingEl ? getDocumentOffsetTop(trackingEl) : Infinity;

      if (probeY < trainingTop) {
        setActiveSection(null);
        return;
      }

      if (probeY < fuelTop) {
        setActiveSection('training');
        return;
      }

      if (window.innerWidth < 1024) {
        setActiveSection(probeY >= trackingTop ? 'tracking' : 'nutrition');
        return;
      }

      setActiveSection((prev) => (prev === 'tracking' ? 'tracking' : 'nutrition'));
    };

    const handleScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const scrollToSection = useCallback((sectionId: HomeSectionId) => {
    setMobileMenuOpen(false);
    setActiveSection(sectionId);
    manualNavLockUntilRef.current = Date.now() + 900;

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    setHighlightedSection(sectionId);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSection(null);
      highlightTimerRef.current = null;
    }, 1500);

    const targetEl = document.getElementById(sectionId);
    if (!targetEl) return;

    const isDesktopDualRow =
      window.innerWidth >= 1024 && (sectionId === 'nutrition' || sectionId === 'tracking');
    const scrollAnchorEl = isDesktopDualRow
      ? (document.getElementById('fuel-recovery') ?? targetEl)
      : targetEl;

    revealElementTree(scrollAnchorEl);
    revealElementTree(targetEl);

    const navHeight = pageRef.current?.querySelector<HTMLElement>('.home-nav')?.offsetHeight ?? 64;
    const headerOffset = navHeight + 20;
    const targetTop = Math.max(0, Math.round(getDocumentOffsetTop(scrollAnchorEl) - headerOffset));

    window.scrollTo({
      top: targetTop,
      behavior: prefersReducedMotionEnabled() ? 'auto' : 'smooth',
    });

    if (window.location.hash !== `#${sectionId}`) {
      window.history.replaceState(null, '', `#${sectionId}`);
    }
  }, []);

  useEffect(() => {
    const rawHash = window.location.hash.replace(/^#/, '') as HomeSectionId;
    if (!HOME_SECTION_IDS.includes(rawHash)) return undefined;

    const rafId = window.requestAnimationFrame(() => {
      scrollToSection(rawHash);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [scrollToSection]);

  const scrollToTop = () => {
    setMobileMenuOpen(false);
    setActiveSection(null);
    setHighlightedSection(null);
    manualNavLockUntilRef.current = Date.now() + 700;

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }

    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }

    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotionEnabled() ? 'auto' : 'smooth',
    });
  };

  const handlePrimaryAction = () => {
    setMobileMenuOpen(false);
    navigate(isAuthenticated ? PATHS.DASHBOARD : PATHS.REGISTER);
  };

  const handleFooterAction = () => {
    navigate(isAuthenticated ? PATHS.WORKOUT_SESSION : PATHS.REGISTER);
  };

  const toggleSet = (index: number) => {
    setCompletedByExercise((prev) => ({
      ...prev,
      [activeExercise]: prev[activeExercise].map((done, i) => (i === index ? !done : done)),
    }));
  };

  const activeSets = SHEET_SETS[activeExercise];
  const activeFlags = completedByExercise[activeExercise];
  const completedCount = activeFlags.filter(Boolean).length;
  const totalVolume = activeSets.reduce(
    (sum, item, idx) => (activeFlags[idx] ? sum + item.weight * item.reps : sum),
    0
  );
  const estimated1Rm = activeSets.reduce((best, item, idx) => {
    if (!activeFlags[idx]) return best;
    const epley = Math.round(item.weight * (1 + item.reps / 30));
    return Math.max(best, epley);
  }, 0);
  const progressPct = Math.round((completedCount / activeSets.length) * 100);

  const weekDays = [
    { key: 'mon', label: t('home.dayMon'), status: 'done', note: t('home.dayStatusDone') },
    { key: 'tue', label: t('home.dayTue'), status: 'done', note: t('home.dayStatusDone') },
    { key: 'wed', label: t('home.dayWed'), status: 'rest', note: t('home.dayStatusRest') },
    { key: 'thu', label: t('home.dayThu'), status: 'today', note: t('home.dayStatusToday') },
    { key: 'fri', label: t('home.dayFri'), status: 'planned', note: t('home.dayStatusPlanned') },
    { key: 'sat', label: t('home.daySat'), status: 'planned', note: t('home.dayStatusPlanned') },
    { key: 'sun', label: t('home.daySun'), status: 'rest', note: t('home.dayStatusRest') },
  ];

  const muscleBars = [
    { label: t('home.muscleChest'), sets: 12, pct: 80 },
    { label: t('home.muscleFrontShoulder'), sets: 8, pct: 58 },
    { label: t('home.muscleTriceps'), sets: 6, pct: 44 },
  ];

  const mealRows = [
    {
      slot: t('home.mealSample1Slot'),
      name: t('home.mealSample1Name'),
      macros: '32P · 64C · 12F',
      kcal: '490 kcal',
    },
    {
      slot: t('home.mealSample2Slot'),
      name: t('home.mealSample2Name'),
      macros: '48P · 72C · 10F',
      kcal: '570 kcal',
    },
    {
      slot: t('home.mealSample3Slot'),
      name: t('home.mealSample3Name'),
      macros: '27P · 3C · 1F',
      kcal: '130 kcal',
    },
  ];

  const weightPolyline = WEIGHT_POINTS.map((p) => `${p.x},${p.y}`).join(' ');
  const navSections: Array<{ id: HomeSectionId; label: string }> = [
    { id: 'training', label: t('home.navTraining') },
    { id: 'nutrition', label: t('home.navNutrition') },
    { id: 'tracking', label: t('home.navMetrics') },
  ];

  return (
    <div
      ref={pageRef}
      className={`app-wrapper home-app-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
    >
      {/* Thanh điều hướng cố định */}
      <header className="home-nav">
        <div className="home-nav-container">
          <div className="home-nav-brand">
            <ShwiIcon size={20} onClick={scrollToTop} />
          </div>

          <nav className="home-nav-links" aria-label="Primary">
            {navSections.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`home-nav-link ${activeSection === item.id ? 'is-active' : ''}`}
                aria-current={activeSection === item.id ? 'location' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(item.id);
                }}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="home-nav-actions">
            <LanguageToggle />
            <button
              type="button"
              onClick={handleToggleTheme}
              className="home-icon-btn"
              aria-label={t('home.toggleThemeAria')}
              title={isDarkTheme ? t('nav.lightMode') : t('nav.darkMode')}
            >
              {isDarkTheme ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            {isAuthenticated ? (
              <button type="button" className="home-nav-cta" onClick={() => navigate(PATHS.DASHBOARD)}>
                {t('home.dashboardBtn')}
              </button>
            ) : (
              <>
                <button type="button" className="home-login-btn" onClick={() => navigate(PATHS.LOGIN)}>
                  {t('home.loginBtn')}
                </button>
                <button type="button" className="home-nav-cta" onClick={() => navigate(PATHS.REGISTER)}>
                  {t('home.signUpBtn')}
                </button>
              </>
            )}
          </div>

          <div className="home-mobile-toggle">
            <LanguageToggle variant="icon" />
            <button
              type="button"
              onClick={handleToggleTheme}
              className="home-icon-btn"
              aria-label={t('home.toggleThemeAria')}
              title={isDarkTheme ? t('nav.lightMode') : t('nav.darkMode')}
            >
              {isDarkTheme ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            <button
              ref={menuToggleRef}
              type="button"
              className="home-icon-btn"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={t('home.toggleMenuAria')}
              aria-expanded={mobileMenuOpen}
              aria-controls="home-mobile-nav"
            >
              {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav id="home-mobile-nav" className="home-mobile-drawer" aria-label="Mobile Navigation">
          {navSections.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`home-mobile-link ${activeSection === item.id ? 'is-active' : ''}`}
              aria-current={activeSection === item.id ? 'location' : undefined}
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(item.id);
              }}
            >
              {item.label}
            </a>
          ))}
          <div className="home-mobile-actions">
            <button type="button" className="home-cta-primary" onClick={handlePrimaryAction}>
              {isAuthenticated ? t('home.dashboardBtn') : t('home.signUpBtn')}
            </button>
            {!isAuthenticated && (
              <button
                type="button"
                className="home-cta-secondary"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate(PATHS.LOGIN);
                }}
              >
                {t('home.loginBtn')}
              </button>
            )}
          </div>
        </nav>
      )}

      <main className="home-main">
        {/* Phần 1: Ô Hero bo tròn nổi nhẹ co giãn theo màn hình kèm dock kính mờ */}
        <section className="home-hero-section">
          <div className="home-hero-stage">
            <img
              src={heroGymImg}
              alt={t('home.heroImgAlt')}
              className="home-hero-photo"
              loading="eager"
            />
            <div className="home-hero-scrim" aria-hidden="true" />

            <div className="home-hero-content">
                <div className="home-hero-top">
                  <div className="home-hero-kicker">
                    <span className="home-kicker-rule" aria-hidden="true" />
                    <span>SHWI · {t('home.eyebrow')}</span>
                  </div>

                  <div className="home-hero-live-pill">
                    <span className="home-live-dot" aria-hidden="true" />
                    <span>{t('home.heroLivePill')}</span>
                  </div>
                </div>

                <div className="home-hero-center">
                  <h1 className="home-hero-title">
                    <span className="home-title-mask">
                      <span className="home-title-line home-title-line-1">
                        {t('home.heroTitleLine1')}
                      </span>
                    </span>
                    <span className="home-title-mask">
                      <span className="home-title-line home-title-line-2 home-hero-title-accent">
                        {t('home.heroTitleLine2')}
                      </span>
                    </span>
                  </h1>
                  <p className="home-hero-subtitle">{t('home.heroSubtitle')}</p>
                </div>

                {/* Thanh công cụ nổi kính mờ định vị 3 chỉ số thật và CTA chính */}
                <div className="home-hero-dock">
                  <div className="home-dock-metrics">
                    <button
                      type="button"
                      className="home-dock-cell"
                      onClick={() => scrollToSection('training')}
                    >
                      <span className="home-dock-tag">{t('home.heroDockCatalogTag')}</span>
                      <div className="home-dock-val-row">
                        <span className="home-dock-num">{t('home.specExercisesNum')}</span>
                        <span className="home-dock-label">{t('home.specExercisesLabel')}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="home-dock-cell"
                      onClick={() => scrollToSection('training')}
                    >
                      <span className="home-dock-tag">{t('home.heroDockMuscleTag')}</span>
                      <div className="home-dock-val-row">
                        <span className="home-dock-num">{t('home.specMusclesNum')}</span>
                        <span className="home-dock-label">{t('home.specMusclesLabel')}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="home-dock-cell"
                      onClick={() => scrollToSection('nutrition')}
                    >
                      <span className="home-dock-tag">{t('home.heroDockFoodTag')}</span>
                      <div className="home-dock-val-row">
                        <span className="home-dock-num">{t('home.specFoodsNum')}</span>
                        <span className="home-dock-label">{t('home.specFoodsLabel')}</span>
                      </div>
                    </button>
                  </div>

                  <button type="button" className="home-dock-cta" onClick={handlePrimaryAction}>
                    <span>{isAuthenticated ? t('home.dashboardBtn') : t('home.startTrainingBtn')}</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>
          </div>
        </section>

        {/* Phần 2: Statement biên tập & Lưới Bento Tập luyện 12 cột */}
        <section id="training" className="home-training-section home-anchor-target">
          <div className="home-shell">
            <div className="home-statement">
              <div className="home-statement-eyebrow" data-reveal="slide-right">
                {t('home.statementEyebrow')}
              </div>
              <p className="home-statement-lead" data-reveal="fade-up" data-reveal-delay="1">
                {t('home.statementText')}
              </p>
            </div>

            <div className="home-bento-training">
              {/* Cột trái (7 cột): Bảng ghi buổi tập tương tác + phân tích set & 1RM */}
              <div
                className={`home-session-sheet ${highlightedSection === 'training' ? 'is-anchor-highlighted' : ''}`}
                data-reveal="card"
              >
                <div className="home-sheet-top">
                  <div className="home-sheet-meta">
                    <span className="home-sheet-tag">{t('home.sheetTag')}</span>
                    <span className="home-sheet-split">{t('home.sheetSplit')}</span>
                  </div>
                  <div className="home-sheet-1rm">
                    <span className="home-sheet-1rm-label">{t('home.sheetEst1rm')}</span>
                    <span className="home-sheet-1rm-val">
                      {estimated1Rm > 0 ? `${estimated1Rm} kg` : '--'}
                    </span>
                  </div>
                </div>

                <div
                  className="home-sheet-tabs"
                  role="tablist"
                  aria-label={t('home.sheetExerciseTabLabel')}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeExercise === 'bench'}
                    className={`home-sheet-tab ${activeExercise === 'bench' ? 'is-active' : ''}`}
                    onClick={() => setActiveExercise('bench')}
                  >
                    {t('home.sheetExBench')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeExercise === 'squat'}
                    className={`home-sheet-tab ${activeExercise === 'squat' ? 'is-active' : ''}`}
                    onClick={() => setActiveExercise('squat')}
                  >
                    {t('home.sheetExSquat')}
                  </button>
                </div>

                <div className="home-sheet-col-head" aria-hidden="true">
                  <span>{t('home.sheetColSet')}</span>
                  <span>{t('home.sheetColLoad')}</span>
                  <span>{t('home.sheetColReps')}</span>
                  <span className="home-sheet-col-end">{t('home.sheetColDone')}</span>
                </div>

                <div className="home-sheet-rows">
                  {activeSets.map((setItem, idx) => {
                    const isDone = activeFlags[idx];
                    return (
                      <button
                        type="button"
                        key={`${activeExercise}-${idx + 1}`}
                        className={`home-sheet-row ${isDone ? 'is-done' : ''}`}
                        aria-pressed={isDone}
                        aria-label={t('home.sheetToggleSetAria', {
                          set: idx + 1,
                          weight: setItem.weight,
                          reps: setItem.reps,
                        })}
                        onClick={() => toggleSet(idx)}
                      >
                        <span className="home-sheet-cell-num">0{idx + 1}</span>
                        <span className="home-sheet-cell-val">{setItem.weight} kg</span>
                        <span className="home-sheet-cell-val">{setItem.reps}</span>
                        <span className="home-sheet-check-wrap">
                          <span className={`home-sheet-check ${isDone ? 'is-checked' : ''}`}>
                            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="home-sheet-footer" aria-live="polite">
                  <div className="home-sheet-summary">
                    <div>
                      <span className="home-sheet-summary-label">{t('home.sheetVolumeLabel')}</span>
                      <span className="home-sheet-summary-val">
                        {totalVolume.toLocaleString()} kg
                      </span>
                    </div>
                    <span className="home-sheet-progress-text">
                      {t('home.sheetProgressLabel', {
                        done: completedCount,
                        total: activeSets.length,
                      })}
                    </span>
                  </div>
                  <div className="home-sheet-track" aria-hidden="true">
                    <div className="home-sheet-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                  <p className="home-sheet-hint">{t('home.sheetHint')}</p>
                </div>

                <div className="home-sheet-notes">
                  <h2 className="home-sheet-notes-title">{t('home.pillar1Title')}</h2>
                  <p className="home-sheet-notes-desc">{t('home.pillar1Desc')}</p>
                </div>
              </div>

              {/* Cột phải (5 cột): Lịch tuần + nhóm cơ & Thẻ ảnh tạ sắt kiến trúc */}
              <div className="home-bento-side">
                <div className="home-artifact" data-reveal="card" data-reveal-delay="1">
                  <div className="home-artifact-head">
                    <span className="home-artifact-title">{t('home.weekTitle')}</span>
                    <span className="home-artifact-sub">{t('home.weekFocusLabel')}</span>
                  </div>

                  <div className="home-week-strip">
                    {weekDays.map((day) => (
                      <div key={day.key} className={`home-day-cell is-${day.status}`}>
                        <span className="home-day-name">{day.label}</span>
                        <span className="home-day-state">{day.note}</span>
                      </div>
                    ))}
                  </div>

                  <div className="home-artifact-divider" />

                  <div className="home-muscle-head">
                    <span className="home-artifact-title">{t('home.muscleVolumeTitle')}</span>
                  </div>
                  <div className="home-muscle-bars">
                    {muscleBars.map((m) => (
                      <div key={m.label} className="home-muscle-row">
                        <span className="home-muscle-name">{m.label}</span>
                        <div className="home-bar-track" aria-hidden="true">
                          <div className="home-bar-fill" style={{ width: `${m.pct}%` }} />
                        </div>
                        <span className="home-muscle-sets">
                          {t('home.setsUnit', { val: m.sets })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="home-photo-card" data-reveal="media" data-reveal-delay="2">
                  <img
                    src={platesImg}
                    alt={t('home.platesImgAlt')}
                    className="home-photo-img"
                    loading="lazy"
                  />
                  <div className="home-photo-scrim" aria-hidden="true" />
                  <div className="home-photo-caption">
                    <span className="home-photo-cap-title">{t('home.platesCaptionTitle')}</span>
                    <span className="home-photo-cap-sub">{t('home.platesCaptionSub')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Phần 3: Trình diễn song hành Dinh dưỡng & Phục hồi */}
        <section id="fuel-recovery" className="home-dual-section home-anchor-target">
          <div className="home-shell">
            <div className="home-section-intro" data-reveal="fade-up">
              <span className="home-section-eyebrow">{t('home.fuelSectionEyebrow')}</span>
              <h2 className="home-section-heading">{t('home.fuelSectionTitle')}</h2>
            </div>

            <div className="home-dual-grid">
              {/* Khối Dinh dưỡng hằng ngày */}
              <div
                id="nutrition"
                className={`home-artifact home-anchor-target ${highlightedSection === 'nutrition' ? 'is-anchor-highlighted' : ''}`}
                data-reveal="card"
              >
                <div className="home-pillar-meta">
                  <span className="home-pillar-num">{t('home.pillar2Code')}</span>
                  <span className="home-pillar-eyebrow">{t('home.pillar2Eyebrow')}</span>
                </div>
                <h3 className="home-dual-card-title">{t('home.pillar2Title')}</h3>
                <p className="home-dual-card-desc">{t('home.pillar2Desc')}</p>

                <div className="home-artifact-divider" />

                <div className="home-artifact-head">
                  <span className="home-artifact-title">{t('home.nutritionDayTitle')}</span>
                  <span className="home-artifact-pill">
                    {t('home.nutritionRemaining', { val: '560' })}
                  </span>
                </div>

                <div className="home-calorie-row">
                  <span className="home-calorie-main">1,840</span>
                  <span className="home-calorie-target">/ 2,400 kcal</span>
                </div>

                <div className="home-macro-grid">
                  <div className="home-macro-item">
                    <div className="home-macro-top">
                      <span>{t('home.macroProtein')}</span>
                      <span className="home-macro-nums">142 / 170g</span>
                    </div>
                    <div className="home-bar-track" aria-hidden="true">
                      <div className="home-bar-fill is-protein" style={{ width: '84%' }} />
                    </div>
                  </div>
                  <div className="home-macro-item">
                    <div className="home-macro-top">
                      <span>{t('home.macroCarbs')}</span>
                      <span className="home-macro-nums">205 / 260g</span>
                    </div>
                    <div className="home-bar-track" aria-hidden="true">
                      <div className="home-bar-fill is-carbs" style={{ width: '79%' }} />
                    </div>
                  </div>
                  <div className="home-macro-item">
                    <div className="home-macro-top">
                      <span>{t('home.macroFat')}</span>
                      <span className="home-macro-nums">48 / 65g</span>
                    </div>
                    <div className="home-bar-track" aria-hidden="true">
                      <div className="home-bar-fill is-fat" style={{ width: '74%' }} />
                    </div>
                  </div>
                </div>

                <div className="home-meal-list">
                  {mealRows.map((meal) => (
                    <div key={meal.name} className="home-meal-row">
                      <div className="home-meal-main">
                        <span className="home-meal-slot">{meal.slot}</span>
                        <span className="home-meal-name">{meal.name}</span>
                      </div>
                      <div className="home-meal-right">
                        <span className="home-meal-macros">{meal.macros}</span>
                        <span className="home-meal-kcal">{meal.kcal}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Khối Phục hồi & Thể trạng kèm banner ảnh kiến trúc buổi sáng */}
              <div
                id="tracking"
                className={`home-recovery-card home-anchor-target ${highlightedSection === 'tracking' ? 'is-anchor-highlighted' : ''}`}
                data-reveal="media"
                data-reveal-delay="1"
              >
                <div className="home-recovery-banner">
                  <img
                    src={recoveryImg}
                    alt={t('home.recoveryImgAlt')}
                    className="home-recovery-img"
                    loading="lazy"
                  />
                  <div className="home-recovery-scrim" aria-hidden="true" />
                  <div className="home-recovery-banner-row">
                    <span className="home-recovery-tag">{t('home.recoveryBannerTag')}</span>
                    <span className="home-recovery-bpm">58 bpm</span>
                  </div>
                </div>

                <div className="home-recovery-body">
                  <div className="home-pillar-meta">
                    <span className="home-pillar-num">{t('home.pillar3Code')}</span>
                    <span className="home-pillar-eyebrow">{t('home.pillar3Eyebrow')}</span>
                  </div>
                  <h3 className="home-dual-card-title">{t('home.pillar3Title')}</h3>
                  <p className="home-dual-card-desc">{t('home.pillar3Desc')}</p>

                  <div className="home-metrics-grid">
                    <div className="home-metric-card">
                      <span className="home-metric-label">{t('home.metricRhrLabel')}</span>
                      <div className="home-metric-value">
                        58 <span className="home-metric-unit">bpm</span>
                      </div>
                      <span className="home-metric-sub">{t('home.metricRhrSub')}</span>
                    </div>

                    <div className="home-metric-card">
                      <span className="home-metric-label">{t('home.metricWeightLabel')}</span>
                      <div className="home-metric-value">
                        72.4 <span className="home-metric-unit">kg</span>
                      </div>
                      <svg viewBox="0 0 238 64" className="home-weight-spark" aria-hidden="true">
                        <line
                          x1="6"
                          y1="56"
                          x2="232"
                          y2="56"
                          className="home-weight-target-line"
                        />
                        <polyline
                          points={weightPolyline}
                          className="home-weight-line"
                          pathLength={100}
                        />
                        {WEIGHT_POINTS.map((pt) => (
                          <circle
                            key={pt.label}
                            cx={pt.x}
                            cy={pt.y}
                            r="3"
                            className="home-weight-dot"
                          />
                        ))}
                      </svg>
                      <span className="home-metric-sub">{t('home.metricWeightGoal')}</span>
                    </div>

                    <div className="home-metric-card">
                      <span className="home-metric-label">{t('home.metricStepsLabel')}</span>
                      <div className="home-metric-value">8,420</div>
                      <div className="home-bar-track home-metric-bar" aria-hidden="true">
                        <div className="home-bar-fill" style={{ width: '84%' }} />
                      </div>
                      <span className="home-metric-sub">{t('home.metricStepsGoal')}</span>
                    </div>

                    <div className="home-metric-card">
                      <span className="home-metric-label">{t('home.metricSleepLabel')}</span>
                      <div className="home-metric-value">7h 32m</div>
                      <div className="home-sleep-bar" aria-hidden="true">
                        <span className="home-sleep-seg is-deep" style={{ width: '24%' }} />
                        <span className="home-sleep-seg is-rem" style={{ width: '22%' }} />
                        <span className="home-sleep-seg is-light" style={{ width: '54%' }} />
                      </div>
                      <span className="home-metric-sub">{t('home.metricSleepEff')}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Phần 4: Dải kiến trúc & độ tin cậy 3 cột liền mạch */}
        <section className="home-strip-section">
          <div className="home-shell">
            <div className="home-strip-panel home-strip-grid" data-reveal="card">
              <div className="home-strip-item">
                <h3 className="home-strip-title">{t('home.stripTitle1')}</h3>
                <p className="home-strip-desc">{t('home.stripDesc1')}</p>
              </div>
              <div className="home-strip-item">
                <h3 className="home-strip-title">{t('home.stripTitle2')}</h3>
                <p className="home-strip-desc">{t('home.stripDesc2')}</p>
              </div>
              <div className="home-strip-item">
                <h3 className="home-strip-title">{t('home.stripTitle3')}</h3>
                <p className="home-strip-desc">{t('home.stripDesc3')}</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer kiến trúc tối độc lập: Không lặp liên kết hay công tắc của Header */}
      <footer className="home-footer">
        <div className="home-shell">
          <div className="home-footer-upper">
            <div className="home-footer-lead" data-reveal="fade-up">
              <div className="home-footer-status">
                <span className="home-footer-status-dot" aria-hidden="true" />
                <span>{t('home.footerStatus')}</span>
              </div>
              <h2 className="home-footer-headline">{t('home.footerHeadline')}</h2>
              <p className="home-footer-tagline">{t('home.footerTagline')}</p>
              <button
                type="button"
                className="home-footer-cta"
                onClick={handleFooterAction}
              >
                <span>
                  {isAuthenticated ? t('home.footerActionAuth') : t('home.footerActionGuest')}
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="home-footer-cols" data-reveal="fade-up" data-reveal-delay="1">
              <div className="home-footer-col">
                <h3 className="home-footer-col-title">{t('home.footerColWorkspace')}</h3>
                <ul className="home-footer-list">
                  <li>
                    <a
                      href={PATHS.DASHBOARD}
                      className="home-footer-link"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(PATHS.DASHBOARD);
                      }}
                    >
                      {t('home.footerLinkDashboard')}
                    </a>
                  </li>
                  <li>
                    <a
                      href={PATHS.WORKOUTS}
                      className="home-footer-link"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(PATHS.WORKOUTS);
                      }}
                    >
                      {t('home.footerLinkPlanner')}
                    </a>
                  </li>
                  <li>
                    <a
                      href={PATHS.WORKOUT_SESSION}
                      className="home-footer-link"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(PATHS.WORKOUT_SESSION);
                      }}
                    >
                      {t('home.footerLinkSession')}
                    </a>
                  </li>
                  <li>
                    <a
                      href={PATHS.NUTRITION}
                      className="home-footer-link"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(PATHS.NUTRITION);
                      }}
                    >
                      {t('home.footerLinkNutrition')}
                    </a>
                  </li>
                  <li>
                    <a
                      href={PATHS.PROFILE}
                      className="home-footer-link"
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(PATHS.PROFILE);
                      }}
                    >
                      {t('home.footerLinkProfile')}
                    </a>
                  </li>
                </ul>
              </div>

              <div className="home-footer-col">
                <h3 className="home-footer-col-title">{t('home.footerColEngines')}</h3>
                <ul className="home-footer-list">
                  <li className="home-footer-spec">{t('home.footerEngine1')}</li>
                  <li className="home-footer-spec">{t('home.footerEngine2')}</li>
                  <li className="home-footer-spec">{t('home.footerEngine3')}</li>
                  <li className="home-footer-spec">{t('home.footerEngine4')}</li>
                  <li className="home-footer-spec">{t('home.footerEngine5')}</li>
                </ul>
              </div>

              <div className="home-footer-col">
                <h3 className="home-footer-col-title">{t('home.footerColUtility')}</h3>
                <ul className="home-footer-list">
                  {!isAuthenticated && (
                    <li>
                      <a
                        href={PATHS.FORGOTPASSWORD}
                        className="home-footer-link"
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(PATHS.FORGOTPASSWORD);
                        }}
                      >
                        {t('home.footerForgotPassword')}
                      </a>
                    </li>
                  )}
                  <li className="home-footer-spec">
                    {t('home.specExercisesNum')} · {t('home.specMusclesNum')} · {t('home.specFoodsNum')}
                  </li>
                  <li>
                    <button
                      type="button"
                      className="home-footer-top-btn"
                      onClick={scrollToTop}
                    >
                      <span>{t('home.footerBackToTop')}</span>
                      <ArrowUp size={14} aria-hidden="true" />
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div
            className="home-footer-wordmark-wrap"
            aria-hidden="true"
            data-reveal="wordmark"
            data-reveal-delay="1"
          >
            <svg
              viewBox="0 0 1000 200"
              className="home-footer-wordmark-svg"
              preserveAspectRatio="xMidYMid meet"
              role="presentation"
            >
              <text
                x="500"
                y="168"
                dx="0.04em"
                textAnchor="middle"
                className="home-footer-wordmark-text"
              >
                SHWI
              </text>
            </svg>
          </div>

          <div className="home-footer-bottom">
            <span className="home-footer-copy">{t('home.footerRights')}</span>
            <span className="home-footer-meta-specs">{t('home.footerMetaSpecs')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
