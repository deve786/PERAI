export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_LABEL: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export function isThemePreference(v: string): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark';
}
