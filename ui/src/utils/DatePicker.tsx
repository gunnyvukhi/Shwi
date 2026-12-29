import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Check } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { formatDateDisplay, getTodayIso, WEEKDAY_KEYS } from './dateUtils';
import './DatePicker.css';

export interface DatePickerProps {
    value: string; // Ngày đang chọn dạng 'YYYY-MM-DD'
    onChange: (dateStr: string) => void;
    max?: string; // Ngày tối đa được chọn ('YYYY-MM-DD')
    min?: string; // Ngày tối thiểu được chọn ('YYYY-MM-DD')
    id?: string;
    name?: string;
    placeholder?: string;
    disabled?: boolean;
    className?: string;
    ariaLabel?: string;
}

/**
 * Component bộ chọn ngày dạng lịch tháng bật lên khi bấm.
 * - Input: props chính gồm `value` ('YYYY-MM-DD'), `onChange`, cùng tùy chọn `min`, `max`, `placeholder`, `disabled`, `className`, `ariaLabel`.
 * - Output: Giao diện nút mở lịch và bảng chọn ngày theo tháng.
 */
export default function DatePicker({
    value,
    onChange,
    max,
    min,
    id,
    name,
    placeholder,
    disabled = false,
    className = '',
    ariaLabel,
}: DatePickerProps) {
    const { t } = useLanguage();

    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    // Lấy năm và tháng ban đầu từ value, nếu không hợp lệ thì lấy hôm nay
    const rawParsed = value && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(value + 'T00:00:00')
        : new Date();
    const parsedDate = Number.isNaN(rawParsed.getTime()) ? new Date() : rawParsed;

    const [viewOverride, setViewOverride] = useState<{
        anchor: string;
        year: number;
        month: number;
    } | null>(null);
    const viewYear = viewOverride && viewOverride.anchor === value ? viewOverride.year : parsedDate.getFullYear();
    const viewMonth = viewOverride && viewOverride.anchor === value ? viewOverride.month : parsedDate.getMonth(); // Tháng tính từ 0 (0 = tháng 1)

    // Bấm ra ngoài vùng lịch hoặc nhấn Escape thì đóng bảng chọn
    useEffect(() => {
        /**
         * Đóng bảng chọn ngày khi người dùng bấm ra ngoài vùng component.
         * - Input: `e` (sự kiện chuột từ document).
         * - Output: Không trả về; cập nhật state đóng lịch nếu bấm ra ngoài.
         */
        function handleClickOutside(e: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        }
        function handleKeyDown(e: KeyboardEvent) {
            if (e.key === 'Escape') {
                setIsOpen(false);
                triggerRef.current?.focus();
            }
        }
        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            document.addEventListener('keydown', handleKeyDown);
            return () => {
                document.removeEventListener('mousedown', handleClickOutside);
                document.removeEventListener('keydown', handleKeyDown);
            };
        }
    }, [isOpen]);

    // Điều hướng chuyển tháng
    /**
     * Chuyển lịch đang xem về tháng trước.
     * - Input: `e` (sự kiện click chuột).
     * - Output: Không trả về; cập nhật tháng/năm hiển thị lùi 1 tháng.
     */
    const handlePrevMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (viewMonth === 0) {
            setViewOverride({ anchor: value, year: viewYear - 1, month: 11 });
        } else {
            setViewOverride({ anchor: value, year: viewYear, month: viewMonth - 1 });
        }
    };

    /**
     * Chuyển lịch đang xem sang tháng sau.
     * - Input: `e` (sự kiện click chuột).
     * - Output: Không trả về; cập nhật tháng/năm hiển thị tiến 1 tháng.
     */
    const handleNextMonth = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (viewMonth === 11) {
            setViewOverride({ anchor: value, year: viewYear + 1, month: 0 });
        } else {
            setViewOverride({ anchor: value, year: viewYear, month: viewMonth + 1 });
        }
    };

    const todayStr = getTodayIso();

    /**
     * Đưa lịch về tháng hiện tại và chọn ngày hôm nay nếu hợp lệ.
     * - Input: Không có.
     * - Output: Không trả về; cập nhật tháng đang xem và gọi `onChange` nếu hôm nay không bị khóa.
     */
    const handleGoToToday = () => {
        const now = new Date();
        if (!isDateDisabled(todayStr)) {
            setViewOverride(null);
            onChange(todayStr);
            return;
        }
        setViewOverride({
            anchor: value,
            year: now.getFullYear(),
            month: now.getMonth(),
        });
    };

    // Kiểm tra xem tháng sau có vượt quá giới hạn max hay không
    const isNextMonthDisabled = (() => {
        if (!max) return false;
        const [maxY, maxM] = max.split('-').map(Number);
        if (viewYear > maxY) return true;
        if (viewYear === maxY && viewMonth >= maxM - 1) return true;
        return false;
    })();

    // Kiểm tra xem tháng trước có nhỏ hơn giới hạn min hay không
    const isPrevMonthDisabled = (() => {
        if (!min) return false;
        const [minY, minM] = min.split('-').map(Number);
        if (viewYear < minY) return true;
        if (viewYear === minY && viewMonth <= minM - 1) return true;
        return false;
    })();

    /**
     * Kiểm tra một ngày cụ thể ('YYYY-MM-DD') có nằm ngoài khoảng min/max hay không.
     * - Input: `dateStr` (chuỗi ngày cần kiểm tra).
     * - Output: `true` nếu ngày bị khóa, ngược lại `false`.
     */
    const isDateDisabled = (dateStr: string): boolean => {
        if (max && dateStr > max) return true;
        if (min && dateStr < min) return true;
        return false;
    };

    // Nhãn hiển thị tháng và năm hiện tại
    const currentMonthLabel = t('calendar.monthYear', {
        month: t(`calendar.month${viewMonth + 1}`),
        year: viewYear,
    });

    // Danh sách thứ trong tuần (bắt đầu từ Thứ Hai)
    const weekDays = WEEKDAY_KEYS.map((key) => t(key));

    // Tạo 42 ô cho lưới lịch 6 hàng (tính từ Thứ Hai: 0 = Thứ 2, 6 = CN)
    const calendarDays = (() => {
        const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
        const startDayIndex = (firstDayOfMonth.getDay() + 6) % 7;
        const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

        const cells = [];

        // Các ngày cuối của tháng trước để lấp đầy tuần đầu
        for (let i = startDayIndex - 1; i >= 0; i--) {
            const dayNum = daysInPrevMonth - i;
            const pMonth = viewMonth === 0 ? 11 : viewMonth - 1;
            const pYear = viewMonth === 0 ? viewYear - 1 : viewYear;
            const dateStr = `${pYear}-${String(pMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            cells.push({
                dayNum,
                dateStr,
                isCurrentMonth: false,
                isDisabled: isDateDisabled(dateStr),
            });
        }

        // Các ngày thuộc tháng đang xem
        for (let dayNum = 1; dayNum <= daysInCurrentMonth; dayNum++) {
            const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            cells.push({
                dayNum,
                dateStr,
                isCurrentMonth: true,
                isDisabled: isDateDisabled(dateStr),
            });
        }

        // Các ngày đầu của tháng sau để lấp đủ 42 ô
        const remaining = 42 - cells.length;
        for (let dayNum = 1; dayNum <= remaining; dayNum++) {
            const nMonth = viewMonth === 11 ? 0 : viewMonth + 1;
            const nYear = viewMonth === 11 ? viewYear + 1 : viewYear;
            const dateStr = `${nYear}-${String(nMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            cells.push({
                dayNum,
                dateStr,
                isCurrentMonth: false,
                isDisabled: isDateDisabled(dateStr),
            });
        }

        return cells;
    })();

    /**
     * Chọn một ngày trên lịch và đóng bảng chọn.
     * - Input: `dateStr` (ngày được chọn dạng 'YYYY-MM-DD'), `isDisabled` (trạng thái ô bị khóa).
     * - Output: Không trả về; gọi `onChange(dateStr)` và đóng lịch nếu hợp lệ.
     */
    const handleSelectDate = (dateStr: string, isDisabled: boolean) => {
        if (isDisabled || disabled) return;
        setViewOverride(null);
        onChange(dateStr);
        setIsOpen(false);
    };

    return (
        <div className={`shwi-datepicker ${className}`} ref={containerRef}>
            {/* Nút bấm mở bảng chọn ngày */}
            <button
                ref={triggerRef}
                type="button"
                id={id}
                name={name}
                className={`shwi-datepicker-trigger ${isOpen ? 'shwi-datepicker-trigger--open' : ''} ${disabled ? 'shwi-datepicker-trigger--disabled' : ''}`}
                onClick={() => !disabled && setIsOpen(prev => !prev)}
                disabled={disabled}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-label={ariaLabel || t('calendar.selectDate')}
            >
                <span className={`shwi-datepicker-text ${!value ? 'shwi-datepicker-text--placeholder' : ''}`}>
                    {value ? formatDateDisplay(value) : (placeholder || t('calendar.selectDate'))}
                </span>
                <span className="shwi-datepicker-icon" aria-hidden="true">
                    <CalendarIcon size={14} />
                </span>
            </button>

            {/* Khung lịch bật lên */}
            {isOpen && (
                <div
                    className="shwi-datepicker-popover"
                    role="dialog"
                    aria-label={ariaLabel || t('calendar.selectDate')}
                >
                    {/* Phần đầu: Tên tháng/năm và nút chuyển tháng */}
                    <div className="shwi-dp-header">
                        <button
                            type="button"
                            className="shwi-dp-nav-btn"
                            onClick={handlePrevMonth}
                            disabled={isPrevMonthDisabled}
                            aria-label={t('calendar.prevMonth')}
                        >
                            <ChevronLeft size={16} />
                        </button>

                        <div className="shwi-dp-title">
                            {currentMonthLabel}
                        </div>

                        <button
                            type="button"
                            className="shwi-dp-nav-btn"
                            onClick={handleNextMonth}
                            disabled={isNextMonthDisabled}
                            aria-label={t('calendar.nextMonth')}
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>

                    {/* Hàng tiêu đề các thứ trong tuần */}
                    <div className="shwi-dp-weekdays">
                        {weekDays.map(wd => (
                            <div key={wd} className="shwi-dp-weekday">
                                {wd}
                            </div>
                        ))}
                    </div>

                    {/* Lưới các ô ngày trong tháng */}
                    <div className="shwi-dp-grid">
                        {calendarDays.map((cell, idx) => {
                            const isSelected = cell.dateStr === value;
                            const isToday = cell.dateStr === todayStr;

                            return (
                                <button
                                    key={`${cell.dateStr}-${idx}`}
                                    type="button"
                                    className={`shwi-dp-cell ${cell.isCurrentMonth ? 'shwi-dp-cell--current' : 'shwi-dp-cell--muted'} ${isSelected ? 'shwi-dp-cell--selected' : ''} ${isToday ? 'shwi-dp-cell--today' : ''}`}
                                    onClick={() => handleSelectDate(cell.dateStr, cell.isDisabled)}
                                    disabled={cell.isDisabled}
                                >
                                    <span className="shwi-dp-cell-num">{cell.dayNum}</span>
                                    {isToday && !isSelected && <span className="shwi-dp-today-dot" />}
                                </button>
                            );
                        })}
                    </div>

                    {/* Phần chân: Nút chọn nhanh Hôm nay và Xong */}
                    <div className="shwi-dp-footer">
                        <button
                            type="button"
                            className="shwi-dp-quick-btn shwi-dp-quick-btn--today-nav"
                            onClick={handleGoToToday}
                            disabled={isDateDisabled(todayStr)}
                        >
                            <CalendarIcon size={12} />
                            <span>{t('calendar.today')}</span>
                        </button>

                        <button
                            type="button"
                            className="shwi-dp-quick-btn shwi-dp-quick-btn--done"
                            onClick={() => setIsOpen(false)}
                        >
                            <Check size={12} />
                            <span>{t('calendar.done')}</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
