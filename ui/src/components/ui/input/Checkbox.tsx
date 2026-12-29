import React, { useId } from 'react';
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
  const generatedId = useId();
  const controlId = id || `${generatedId}-control`;
  const labelId = `${generatedId}-label`;

  return (
    <div className="checkbox-group">
      <button
        id={controlId}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={labelId}
        onClick={() => onChange(!checked)}
        className="checkbox-btn"
      >
        {checked && (
          <svg width="11" height="9" viewBox="0 0 11 9" fill="none" aria-hidden="true">
            <path d="M1 4L4 7L10 1" stroke="#071926" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      <label id={labelId} htmlFor={controlId} className="checkbox-text">
        {label}
      </label>
    </div>
  );
};

export default Checkbox;
