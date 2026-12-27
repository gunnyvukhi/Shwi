import React from 'react';
import './StatusBox.css';

export interface StatusBoxProps {
    status?: number;
    titleLst?: string[];
    style?: React.CSSProperties;
}

/**
 * Hiển thị thanh trạng thái gồm 3 vạch màu và nhãn đánh giá mức độ (ví dụ: Kém, Trung bình, Rất tốt).
 * - Input: `status` (mức đánh giá từ 1 đến 3), `titleLst` (danh sách nhãn theo mức) và `style` tùy chỉnh.
 * - Output: Giao diện thanh trạng thái kèm nhãn chữ tương ứng.
 */
const StatusBox: React.FC<StatusBoxProps> = ({
    status = 2,
    titleLst = ['Kém', 'Trung bình', 'Rất tốt'],
    style = {},
}) => {
    const colorLst = [
        'var(--danger, #fb7185)',
        'var(--text-muted, #9b9da6)',
        'var(--primary, #52a8d8)',
    ];
    const index = status > 0 ? Math.min(status - 1, titleLst.length - 1) : 0;
    const title = titleLst[index] || titleLst[0] || '';
    const color = colorLst[index] || colorLst[0];
    const titleColor = index === 0 ? 'var(--danger, #fb7185)' : 'var(--text-main)';

    return (
        <div
            className="SelectedMuscleStatusBox"
            style={{ display: 'grid', gridTemplateColumns: 'auto 90px', alignItems: 'center', gap: '8px', ...style }}
        >
            <div
                className="status-svg-wrapper"
                title={title}
                aria-label={title}
                style={{ display: 'grid', gridAutoFlow: 'column', gap: '6px', alignItems: 'center', width: '152px' }}
            >
                {[0, 1, 2].map((segIdx) => (
                    <span
                        key={segIdx}
                        style={{
                            display: 'block',
                            width: '44px',
                            height: '14px',
                            borderRadius: '9999px',
                            backgroundColor: status > segIdx ? color : 'var(--track-bg, #95a5a6)',
                        }}
                    />
                ))}
            </div>

            <span
                className="status-box-title"
                style={{ color: titleColor, fontWeight: 600, fontSize: '0.85rem', display: 'inline-block', minWidth: '85px' }}
            >
                {title}
            </span>
        </div>
    );
};

export default StatusBox;
