import React from 'react';
import './Checkbox.css'
type Props = {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  id?: string;
};

/**
 * Ô đánh dấu (checkbox) tùy chỉnh kèm nhãn văn bản mô tả bên cạnh.
 * - Input: `checked` (trạng thái chọn), `onChange` (hàm cập nhật khi bấm), `label` và `id`.
 * - Output: Giao diện ô chọn có thuộc tính hỗ trợ truy cập ARIA.
 */
const Checkbox: React.FC<Props> = ({ checked, onChange, label = 'Check box', id }) => {
  return (
    <div className="checkbox-group">
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="checkbox-btn"

      >
        {checked && (
          <svg width="11" height="9" viewBox="0 0 11 9" fill="none" aria-hidden>
            <path d="M1 4L4 7L10 1" stroke="#082f49" strokeWidth={2.2} strokeLinecap='round' strokeLinejoin='round'></path>        
        </svg>
        )}
      </button>
      <span className="checkbox-text">{label}</span>
    </div>
  );
};

export default Checkbox;
