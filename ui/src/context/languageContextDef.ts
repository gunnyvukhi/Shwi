import { createContext } from 'react';
import { type Language } from '../i18n/translations';
import { translateHelper } from '../utils/translationHelper';

export interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (path: string, params?: Record<string, string | number>) => string;
}

export const LANGUAGE_STORAGE_KEY = 'shwi_language';

/**
 * Đọc ngôn ngữ đã lưu trong localStorage hoặc trả về mặc định.
 * - Input: Không có
 * - Output: Mã ngôn ngữ ('vi' hoặc 'en', mặc định là 'en')
 */
export const getSavedLanguage = (): Language => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === 'vi' || saved === 'en') {
        return saved;
      }
    } catch {
      return 'en';
    }
  }
  return 'en';
};

const defaultContextValue: LanguageContextType = {
  language: 'en',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (path: string, params?: Record<string, string | number>) =>
    translateHelper(getSavedLanguage(), path, params),
};

export const LanguageContext = createContext<LanguageContextType>(defaultContextValue);
