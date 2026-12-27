import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Dumbbell } from 'lucide-react';
import { PATHS } from '../../../routes/paths';
import './ShwiIcon.css';

type ShwiIconProps = React.PropsWithChildren<{
  size?: number;
  mobile?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
  clickable?: boolean;
}>;

/**
 * Hiển thị logo biểu tượng tạ kèm tên thương hiệu Shwi, hỗ trợ bấm để về trang chủ.
 * - Input: props chính gồm `size`, `mobile` (giao diện di động), `clickable`, `onClick` và `style`.
 * - Output: Khối logo có thể tương tác bằng chuột hoặc bàn phím.
 */
export default function ShwiIcon({ size = 22, mobile = false, style, onClick, clickable = true }: ShwiIconProps) {
  const navigate = useNavigate();

  /**
   * Xử lý khi người dùng nhấp chuột hoặc nhấn phím chọn vào logo Shwi.
   * - Input: `e` là sự kiện tương tác của React.
   * - Output: Không trả về; gọi `onClick` tùy chỉnh hoặc điều hướng về trang chủ nếu `clickable` bật.
   */
  const handleClick = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (onClick) {
      onClick();
    } else if (clickable) {
      navigate(PATHS.HOME);
    }
  };

  return (
    <div
      className={mobile ? 'shwi-mobile-logo-container' : 'shwi-logo-container'}
      style={{ cursor: clickable ? 'pointer' : 'default', ...style }}
      onClick={handleClick}
      title="Go to Home"
      role="button"
      tabIndex={0}
      aria-label="Shwi Home"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick(e);
        }
      }}
    >
      <div className={mobile ? 'shwi-mobile-logo-icon' : 'shwi-logo-icon'}>
        <Dumbbell size={size} aria-hidden="true" />
      </div>
      <span className={mobile ? 'shwi-mobile-logo-text' : 'shwi-logo-text'}>Shwi</span>
    </div>
  );
}
