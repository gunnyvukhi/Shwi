import { ChevronRight } from "lucide-react";
import theme from "../../../config/theme";
import './SubmitButton.css';

type Props = {
  label?: string;
  disabled?: boolean;
};

/**
 * Nút gửi biểu mẫu chính kèm biểu tượng mũi tên bên phải.
 * - Input: `label` (chữ hiển thị trên nút) và `disabled` (vô hiệu hóa khi đang xử lý hoặc chưa hợp lệ).
 * - Output: Nút bấm `type="submit"` với màu chủ đạo của ứng dụng.
 */
const SubmitButton: React.FC<Props> = ({ label = 'Submit', disabled = false }) => {
  return (
    <button
      type="submit"
      className="submit-btn"
      disabled={disabled}
      style={{
        backgroundColor: theme.colors.primary,
        color: theme.colors.onPrimary,
        opacity: disabled ? 0.6 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer'
      }}
    >
      {label}
      <ChevronRight size={18} className="submit-icon" aria-hidden="true" />
    </button>
  );
};

export default SubmitButton;
