import { useColorScheme } from 'react-native';

export const ACCENT = '#0F9D8A';

/** Raw color values for places className can't reach (icons, ActivityIndicator, pickers). */
export function useThemeColors() {
  const dark = useColorScheme() === 'dark';
  return {
    dark,
    accent: ACCENT,
    text: dark ? '#F5F5F5' : '#171717',
    muted: dark ? '#A3A3A3' : '#525252',
    placeholder: dark ? '#737373' : '#A3A3A3',
    border: dark ? '#404040' : '#D4D4D4',
    surface: dark ? '#171717' : '#FFFFFF',
    danger: dark ? '#F87171' : '#DC2626',
  };
}
