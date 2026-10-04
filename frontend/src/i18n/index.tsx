import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { I18nManager } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LangCode, translate, isRTLLang } from "./translations";

const STORAGE_KEY = "@pitchlab/lang";

type Ctx = {
  lang: LangCode;
  setLang: (l: LangCode) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  ready: boolean;
  isRTL: boolean;
};

const I18nContext = createContext<Ctx>({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
  ready: true,
  isRTL: false,
});

// Keep the native layout direction (I18nManager) in sync with the language.
// On native this fully re-lays out after an app relaunch; `isRTL` from context
// lets components flip alignment immediately where needed.
function applyNativeDirection(lang: LangCode) {
  const shouldRTL = isRTLLang(lang);
  try {
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== shouldRTL) {
      I18nManager.forceRTL(shouldRTL);
    }
  } catch {}
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LangCode>("en");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) {
          setLangState(stored as LangCode);
          applyNativeDirection(stored as LangCode);
        }
      } catch {}
      setReady(true);
    })();
  }, []);

  const setLang = useCallback((l: LangCode) => {
    setLangState(l);
    applyNativeDirection(l);
    AsyncStorage.setItem(STORAGE_KEY, l).catch(() => {});
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );

  const isRTL = isRTLLang(lang);

  return (
    <I18nContext.Provider value={{ lang, setLang, t, ready, isRTL }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT() {
  return useContext(I18nContext);
}
