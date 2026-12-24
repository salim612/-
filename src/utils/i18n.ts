import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppLanguage } from '../types/ledger';

const LANG_STORAGE_KEY = 'mbk_lang';

let activeLanguage: AppLanguage = readStoredLanguage();

function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'bn';
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'bn';
  } catch {
    return 'bn';
  }
}

export function getCurrentLanguage(): AppLanguage {
  return activeLanguage;
}

export function setCurrentLanguage(lang: AppLanguage): void {
  activeLanguage = lang;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = lang;
  }
}

interface LanguageContextValue {
  lang: AppLanguage;
  isEn: boolean;
  setLang: (lang: AppLanguage) => void;
  t: (bn: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'bn',
  isEn: false,
  setLang: () => {},
  t: (bn) => bn,
});

export const LanguageProvider: React.FC<{
  initialLang?: AppLanguage;
  children: React.ReactNode;
}> = ({ initialLang, children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => initialLang ?? readStoredLanguage());
  const prevInitialLangRef = useRef<AppLanguage | undefined>(initialLang);

  useEffect(() => {
    if (initialLang && initialLang !== prevInitialLangRef.current) {
      prevInitialLangRef.current = initialLang;
      setCurrentLanguage(initialLang);
      setLangState(initialLang);
    }
  }, [initialLang]);

  useEffect(() => {
    setCurrentLanguage(lang);
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setCurrentLanguage(next);
    setLangState(next);
  }, []);

  const t = useCallback(
    (bn: string, en: string) => (lang === 'en' ? en : bn),
    [lang]
  );

  return React.createElement(
    LanguageContext.Provider,
    { value: { lang, isEn: lang === 'en', setLang, t } },
    children
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
