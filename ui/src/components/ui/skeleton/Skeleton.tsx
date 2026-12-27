import type { CSSProperties } from 'react';
import './Skeleton.css';

export type SkeletonTone = 'default' | 'subtle' | 'dark';

export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: string;
  variant?: 'text' | 'rect' | 'circle' | 'pill';
  tone?: SkeletonTone;
  className?: string;
  style?: CSSProperties;
}

/**
 * Khối khung xương (Skeleton) dùng chung theo token thiết kế của hệ thống, hỗ trợ sáng/tối, nền tối riêng và reduced motion.
 * - Input: kích thước (`width`, `height`), kiểu dáng (`variant`, `radius`, `tone`) và lớp CSS bổ sung (`className`).
 * - Output: Phần tử khung xương mang `aria-hidden="true"` phục vụ trạng thái tải dữ liệu không gây dịch chuyển bố cục.
 */
export function Skeleton({
  width = '100%',
  height = '1rem',
  radius,
  variant = 'rect',
  tone = 'default',
  className = '',
  style,
}: SkeletonProps) {
  const computedRadius =
    radius ??
    (variant === 'circle'
      ? '50%'
      : variant === 'pill'
        ? 'var(--radius-pill, 9999px)'
        : variant === 'text'
          ? '0.35rem'
          : 'var(--radius-md, 0.75rem)');

  const variantCls = variant === 'text' ? 'shwi-skeleton--text' : '';
  const toneCls =
    tone === 'dark'
      ? 'shwi-skeleton--dark'
      : tone === 'subtle'
        ? 'shwi-skeleton--subtle'
        : '';

  return (
    <span
      aria-hidden="true"
      className={`shwi-skeleton ${variantCls} ${toneCls} ${className}`.trim()}
      style={{
        width,
        height,
        borderRadius: computedRadius,
        ...style,
      }}
    />
  );
}

export interface SkeletonTextProps {
  lines?: number;
  widths?: string[];
  lineHeight?: string;
  gap?: string;
  tone?: SkeletonTone;
  className?: string;
}

const DEFAULT_TEXT_WIDTHS = ['100%', '86%', '68%'];

/**
 * Nhóm nhiều dòng văn bản khung xương có độ dài so le tự nhiên, tránh gây nhảy bố cục khi tải dữ liệu.
 * - Input: số dòng (`lines`), mảng chiều rộng (`widths`), chiều cao dòng (`lineHeight`), khoảng cách (`gap`) và `tone`.
 * - Output: Khối các dòng `Skeleton` mang `aria-hidden="true"`.
 */
export function SkeletonText({
  lines = 2,
  widths,
  lineHeight = '0.9rem',
  gap = '0.45rem',
  tone = 'default',
  className = '',
}: SkeletonTextProps) {
  const palette = widths && widths.length > 0 ? widths : DEFAULT_TEXT_WIDTHS;
  const count = Math.max(1, lines);

  return (
    <div
      aria-hidden="true"
      className={`shwi-skeleton-text-stack ${className}`.trim()}
      style={{ gap }}
    >
      {Array.from({ length: count }, (_, idx) => {
        const lineWidth = palette[idx] ?? (idx === count - 1 ? '62%' : '100%');
        return (
          <Skeleton
            key={idx}
            width={lineWidth}
            height={lineHeight}
            variant="text"
            tone={tone}
          />
        );
      })}
    </div>
  );
}
