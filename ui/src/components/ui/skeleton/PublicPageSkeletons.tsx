import { getThemeStyles } from '../../../config/theme';
import { useThemeStore } from '../../../store/useThemeStore';
import { Skeleton, SkeletonText } from './Skeleton';

export type AuthSkeletonVariant = 'login' | 'register' | 'forgot-password' | 'reset-password';

/**
 * Khung xương chuyên biệt cho trang chủ `/` khớp thanh điều hướng, khung Hero bo tròn nổi và cụm Bento phía dưới.
 */
export function HomePageSkeleton() {
  const isDarkTheme = useThemeStore((s) => s.isDarkTheme);

  return (
    <div
      className={`app-wrapper shwi-skel-home-wrapper ${isDarkTheme ? 'theme-dark' : 'theme-light'}`}
      style={getThemeStyles(isDarkTheme)}
      aria-busy="true"
      aria-label="Loading home page"
    >
      <div className="shwi-skel-header-bar">
        <div className="shwi-skel-header-inner">
          <Skeleton width={28} height={28} radius="0.55rem" />
          <div className="shwi-skel-header-nav">
            <Skeleton width={76} height={18} variant="text" />
            <Skeleton width={76} height={18} variant="text" />
            <Skeleton width={76} height={18} variant="text" />
          </div>
          <div className="shwi-skeleton-row" style={{ gap: '0.6rem' }}>
            <Skeleton width={38} height={38} radius="0.5rem" />
            <Skeleton width={38} height={38} radius="0.5rem" />
            <Skeleton width={92} height={38} radius="0.5rem" />
          </div>
        </div>
      </div>

      <main className="shwi-skel-home-main">
        <section className="shwi-skel-home-hero-section">
          <div className="shwi-skel-home-hero-stage">
            <div className="shwi-skel-home-hero-content">
              <div className="shwi-skeleton-between">
                <Skeleton width="10.5rem" height="0.9rem" variant="text" tone="dark" />
                <Skeleton width="8.5rem" height="1.85rem" variant="pill" tone="dark" />
              </div>

              <div className="shwi-skeleton-col" style={{ maxWidth: '42rem', margin: 'auto 0', gap: '0.9rem' }}>
                <Skeleton width="78%" height="3.6rem" radius="0.65rem" tone="dark" />
                <Skeleton width="62%" height="3.6rem" radius="0.65rem" tone="dark" />
                <SkeletonText
                  lines={2}
                  widths={['92%', '74%']}
                  lineHeight="0.95rem"
                  tone="dark"
                />
              </div>

              <div className="shwi-skel-home-dock">
                <div className="shwi-skel-home-dock-metrics">
                  <Skeleton height="3.1rem" radius="0.6rem" tone="dark" />
                  <Skeleton height="3.1rem" radius="0.6rem" tone="dark" />
                  <Skeleton height="3.1rem" radius="0.6rem" tone="dark" />
                </div>
                <Skeleton width="11.5rem" height="3.1rem" radius="0.75rem" tone="dark" />
              </div>
            </div>
          </div>
        </section>

        <div className="shwi-skel-home-below">
          <div className="shwi-skel-home-statement">
            <Skeleton width="10rem" height="0.85rem" variant="text" />
            <SkeletonText lines={2} widths={['95%', '76%']} lineHeight="1.15rem" />
          </div>
          <div className="shwi-skel-home-bento">
            <Skeleton height="24rem" radius="1rem" />
            <div className="shwi-skeleton-col" style={{ gap: '1.25rem' }}>
              <Skeleton height="12rem" radius="1rem" />
              <Skeleton height="10.75rem" radius="1rem" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

/**
 * Khung xương chia 2 cột cho các trang xác thực (`Login`, `Register`, `ForgotPassword`, `ResetPassword`).
 */
export function AuthSplitPageSkeleton({ variant = 'login' }: { variant?: AuthSkeletonVariant }) {
  const showSocialGroup = variant !== 'reset-password';

  return (
    <div className="shwi-skel-auth-split" aria-busy="true" aria-label={`Loading ${variant} page`}>
      <div className="shwi-skel-auth-left">
        <Skeleton width={42} height={42} radius="0.75rem" tone="dark" />
        <div className="shwi-skeleton-col" style={{ maxWidth: '30rem', marginTop: 'auto', gap: '1rem' }}>
          <Skeleton width="7.5rem" height="0.85rem" variant="text" tone="dark" />
          <Skeleton width="90%" height="2.75rem" radius="0.6rem" tone="dark" />
          <Skeleton width="72%" height="2.75rem" radius="0.6rem" tone="dark" />
          <div className="shwi-skel-3col" style={{ marginTop: '0.5rem' }}>
            <Skeleton height="4.2rem" radius="0.85rem" tone="dark" />
            <Skeleton height="4.2rem" radius="0.85rem" tone="dark" />
            <Skeleton height="4.2rem" radius="0.85rem" tone="dark" />
          </div>
        </div>
      </div>

      <div className="shwi-skel-auth-right">
        <div className="shwi-skel-auth-lang">
          <Skeleton width={72} height={34} radius="0.6rem" tone="dark" />
        </div>

        <div className="shwi-skel-auth-form">
          <div className="shwi-skel-auth-mobile-brand">
            <Skeleton width={38} height={38} radius="0.7rem" tone="dark" />
          </div>

          <div className="shwi-skeleton-col" style={{ gap: '0.55rem' }}>
            <Skeleton width="66%" height="2.15rem" radius="0.5rem" tone="dark" />
            <Skeleton width="84%" height="2.15rem" radius="0.5rem" tone="dark" />
            <Skeleton width="92%" height="0.9rem" variant="text" tone="dark" />
          </div>

          <div className="shwi-skeleton-col" style={{ gap: '1rem', marginTop: '0.5rem' }}>
            {variant === 'register' && (
              <div className="shwi-skeleton-col" style={{ gap: '0.4rem' }}>
                <Skeleton width="5.5rem" height="0.82rem" variant="text" tone="dark" />
                <Skeleton height="2.9rem" radius="0.65rem" tone="dark" />
              </div>
            )}

            <div className="shwi-skeleton-col" style={{ gap: '0.4rem' }}>
              <Skeleton width="4.5rem" height="0.82rem" variant="text" tone="dark" />
              <Skeleton height="2.9rem" radius="0.65rem" tone="dark" />
            </div>

            {variant === 'reset-password' && (
              <div className="shwi-skeleton-col" style={{ gap: '0.4rem' }}>
                <Skeleton width="5rem" height="0.82rem" variant="text" tone="dark" />
                <Skeleton height="2.9rem" radius="0.65rem" tone="dark" />
              </div>
            )}

            {(variant === 'login' || variant === 'register' || variant === 'reset-password') && (
              <div className="shwi-skeleton-col" style={{ gap: '0.4rem' }}>
                <Skeleton width="5.5rem" height="0.82rem" variant="text" tone="dark" />
                <Skeleton height="2.9rem" radius="0.65rem" tone="dark" />
              </div>
            )}

            {variant === 'reset-password' && (
              <div className="shwi-skeleton-col" style={{ gap: '0.4rem' }}>
                <Skeleton width="7.5rem" height="0.82rem" variant="text" tone="dark" />
                <Skeleton height="2.9rem" radius="0.65rem" tone="dark" />
              </div>
            )}

            {(variant === 'login' || variant === 'register') && (
              <div className="shwi-skeleton-row" style={{ gap: '0.6rem' }}>
                <Skeleton width={18} height={18} radius="0.35rem" tone="dark" />
                <Skeleton width="8rem" height="0.85rem" variant="text" tone="dark" />
              </div>
            )}

            <Skeleton height="2.95rem" radius="0.75rem" tone="dark" />

            {showSocialGroup && (
              <>
                <Skeleton width="100%" height="0.85rem" variant="text" tone="dark" />
                <div className="shwi-skel-2col">
                  <Skeleton height="2.85rem" radius="0.75rem" tone="dark" />
                  <Skeleton height="2.85rem" radius="0.75rem" tone="dark" />
                </div>
              </>
            )}
          </div>

          <Skeleton width="12rem" height="0.9rem" variant="text" tone="dark" style={{ margin: '0.5rem auto 0' }} />
        </div>
      </div>
    </div>
  );
}


