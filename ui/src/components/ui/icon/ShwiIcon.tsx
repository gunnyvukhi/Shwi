import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FaDumbbell } from 'react-icons/fa';
import { PATHS } from '../../../routes/paths';
import './ShwiIcon.css';

type ShwiIconProps = React.PropsWithChildren<{
  size?: number;
  mobile?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
  clickable?: boolean;
}>;

export default function ShwiIcon({ size = 22, mobile = false, style, onClick, clickable = true }: ShwiIconProps) {
  const navigate = useNavigate();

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
        <FaDumbbell size={size} aria-hidden="true" />
      </div>
      <span className={mobile ? 'shwi-mobile-logo-text' : 'shwi-logo-text'}>Shwi</span>
    </div>
  );
}
