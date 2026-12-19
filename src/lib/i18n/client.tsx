"use client";
import { createContext, useContext, useMemo } from "react";
import { LANG_COOKIE, translator, type Lang } from "./dict";

const Ctx = createContext<Lang>("en");

export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

export function useLang(): Lang {
  return useContext(Ctx);
}

export function useT() {
  const lang = useContext(Ctx);
  return useMemo(() => translator(lang), [lang]);
}

export function setLangCookie(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}
