import { forwardRef, type ComponentRef } from 'react';
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';

import { FONTS } from '@/theme';

/**
 * CareVault's Text and TextInput, set in PERAI's typeface. React Native cannot pick an
 * IBM Plex weight from `font-semibold`, so the weight class is mapped to the matching
 * font file and the numeric weight is cleared (a weight on a custom font fakes bold).
 */
function familyFor(className: string | undefined): string {
  if (!className) return FONTS.sans;
  if (/(^|\s)font-(semibold|bold|extrabold|black)(\s|$)/.test(className)) return FONTS.sansSemi;
  if (/(^|\s)font-medium(\s|$)/.test(className)) return FONTS.sansMedium;
  return FONTS.sans;
}

export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps>(function Text({ style, ...props }, ref) {
  const className = (props as { className?: string }).className;
  return (
    <RNText
      ref={ref}
      {...props}
      style={[style, { fontFamily: familyFor(className), fontWeight: 'normal' }]}
    />
  );
});

export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(function TextInput(
  { style, ...props },
  ref,
) {
  return <RNTextInput ref={ref} {...props} style={[style, { fontFamily: FONTS.sans }]} />;
});
