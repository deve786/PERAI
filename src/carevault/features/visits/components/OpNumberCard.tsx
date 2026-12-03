import * as Clipboard from 'expo-clipboard';
import { useKeepAwake } from 'expo-keep-awake';
import { Copy, Maximize2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Card } from '@cv/components/ui';
import { strings } from '@cv/lib/strings';
import { toast } from '@cv/store/toast';

/** Rendered only while the full-screen counter view is open, so the screen stays awake just then. */
function FullScreenOp({ opNumber, onClose }: { opNumber: string; onClose: () => void }) {
  useKeepAwake();
  return (
    <View className="flex-1 items-center justify-center gap-6 bg-white px-6 dark:bg-black">
      <Text className="text-lg text-neutral-500 dark:text-neutral-400">OP number</Text>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        className="font-mono text-7xl font-bold text-neutral-900 dark:text-white"
        accessibilityLabel={`OP number ${opNumber}`}
      >
        {opNumber}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings.common.close}
        onPress={onClose}
        className="absolute right-4 top-12 h-12 w-12 items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-800"
      >
        <X size={24} color="#737373" />
      </Pressable>
    </View>
  );
}

export function OpNumberCard({ opNumber }: { opNumber: string }) {
  const [full, setFull] = useState(false);
  return (
    <Card className="items-center gap-3 border-accent bg-accent-soft dark:bg-teal-950">
      <Text className="text-sm font-medium text-neutral-600 dark:text-neutral-300">OP number</Text>
      <Text
        selectable
        className="font-mono text-4xl font-bold tracking-wider text-neutral-900 dark:text-neutral-50"
        accessibilityLabel={`OP number ${opNumber}`}
      >
        {opNumber}
      </Text>
      <View className="flex-row gap-2">
        <Button
          title={strings.common.copy}
          icon={Copy}
          variant="secondary"
          onPress={async () => {
            await Clipboard.setStringAsync(opNumber);
            toast.success('OP number copied');
          }}
        />
        <Button title="Show full-screen" icon={Maximize2} onPress={() => setFull(true)} />
      </View>
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
        <FullScreenOp opNumber={opNumber} onClose={() => setFull(false)} />
      </Modal>
    </Card>
  );
}
