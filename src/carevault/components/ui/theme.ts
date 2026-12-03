import { useTheme } from '@/ThemeContext';

/** PERAI's moss, readable on both its paper and its soot. */
export const ACCENT = '#3E7A5A';

/** Raw color values for places className can't reach (icons, ActivityIndicator, pickers). */
export function useThemeColors() {
  const { scheme, colors } = useTheme();
  return {
    dark: scheme === 'dark',
    accent: scheme === 'dark' ? colors.moss : colors.mossFill,
    text: colors.ink,
    muted: colors.graphite,
    placeholder: colors.mist,
    border: colors.border,
    surface: colors.paper,
    danger: colors.alert,
  };
}
