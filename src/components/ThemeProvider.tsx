"use client";

import { useEffect } from "react";
import { resolveActiveTheme, useSettingsStore } from "@/lib/settings/theme-store";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const activeThemeId = useSettingsStore((s) => s.activeThemeId);
  const customThemes = useSettingsStore((s) => s.customThemes);
  const useSystemTheme = useSettingsStore((s) => s.useSystemTheme);

  useEffect(() => {
    const theme = resolveActiveTheme({ activeThemeId, customThemes, useSystemTheme });
    const root = document.documentElement;
    root.style.setProperty("--bg-obsidian", theme.bg);
    root.style.setProperty("--bg-navy", theme.secondary);
    root.style.setProperty("--bg-card", theme.card);
    root.style.setProperty("--aa-accent", theme.accent);
    root.style.setProperty("--aa-accent2", theme.accent2);
    root.style.setProperty("--gold", theme.highlight);
    root.style.setProperty("--text-primary", theme.text);
    root.style.setProperty("--text-muted", theme.muted);
    root.style.setProperty("--border-subtle", theme.border);
    root.style.setProperty("--aa-glow", theme.glow);
    root.style.colorScheme = theme.mode;
    root.dataset.theme = theme.id;
    root.dataset.themeMode = theme.mode;
  }, [activeThemeId, customThemes, useSystemTheme]);

  return <>{children}</>;
}
