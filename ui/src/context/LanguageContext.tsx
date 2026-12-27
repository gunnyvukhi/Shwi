import { useContext } from 'react';
import { LanguageContext, type LanguageContextType } from './languageContextDef';

/**
 * Hook truy cập trạng thái ngôn ngữ và các hàm chuyển đổi/dịch từ LanguageContext.
 * - Input: Không có
 * - Output: Đối tượng LanguageContextType gồm language, setLanguage, toggleLanguage và hàm t
 */
export const useLanguage = (): LanguageContextType => {
  return useContext(LanguageContext);
};
