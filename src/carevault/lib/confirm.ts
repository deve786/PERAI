import { Alert } from 'react-native';

import { strings } from './strings';

/** Promise wrapper over a native confirm dialog; resolves true only on the confirm button. */
export function confirmAsync(
  title: string,
  message: string,
  confirmLabel: string = strings.common.confirm,
  destructive = false,
): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: strings.common.cancel, style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
