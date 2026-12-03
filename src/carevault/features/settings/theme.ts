import { colorScheme } from 'nativewind';
import { Appearance } from 'react-native';

export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_LABEL: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export function isThemePreference(v: string): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}

/** Applies the preference to NativeWind classes and to React Native's own color-scheme hooks. */
export function applyTheme(pref: ThemePreference): void {
  colorScheme.set(pref);
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}
