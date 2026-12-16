"use client";
import { useCallback, useEffect, useState } from "react";

export type ThemePreference = "light" | "dark";

const STORAGE_KEY = "lokat_theme";

/**
 * PROMPT LKT 28 (Etapa 4) — admin/operacional sempre forçavam a classe
 * lk-dark (CSS já existia desde a correção de contraste anterior, só
 * nunca foi opcional). Isso lê/escreve a preferência em localStorage —
 * o padrão é "dark" para preservar o visual já publicado; quem preferir
 * o modo claro ativa pelo botão no cabeçalho e a escolha persiste.
 */
function readStored(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function useThemePreference() {
  const [theme, setTheme] = useState<ThemePreference>(() => readStored());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {}
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  return { theme, toggleTheme };
}
