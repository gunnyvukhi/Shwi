import React, { useEffect, useState } from 'react';
import { type Language } from '../i18n/translations';
import { translateHelper } from '../utils/translationHelper';
import {
  getSavedLanguage,
  LANGUAGE_STORAGE_KEY,
  LanguageContext,
} from './languageContextDef';

/**
 * Provider quản lý ngôn ngữ hiện tại và cung cấp hàm dịch cho toàn bộ ứng dụng.
 * - Input: props chính gồm children (các component con bên trong)
 * - Output: LanguageContext.Provider bọc quanh children
 */
export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(getSavedLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      }
    } catch {
      // Bỏ qua lỗi lưu ngôn ngữ vào localStorage
    }
  };

  const toggleLanguage = () => {
    const nextLang = language === 'en' ? 'vi' : 'en';
    setLanguage(nextLang);
  };

  const t = (path: string, params?: Record<string, string | number>): string => {
    return translateHelper(language, path, params);
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};
