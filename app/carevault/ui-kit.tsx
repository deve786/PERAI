import { FileText, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AmountInput,
  Button,
  Card,
  Chip,
  DatePicker,
  EmptyState,
  Input,
  Sheet,
} from '@cv/components/ui';
import { formatRupees } from '@cv/lib/money';
import { toast } from '@cv/store/toast';

// Dev-only gallery for eyeballing the UI kit on a device (open /ui-kit).
export default function UiKitGallery() {
  const insets = useSafeAreaInsets();
  const [date, setDate] = useState<string | null>(null);
  const [paise, setPaise] = useState<number | null>(123450);
  const [chip, setChip] = useState('1w');
  const [sheet, setSheet] = useState(false);

  return (
    <ScrollView
      className="flex-1 bg-white dark:bg-neutral-950"
      contentContainerClassName="gap-5 px-4 pb-24"
      contentContainerStyle={{ paddingTop: insets.top + 16 }}
    >
      <Text className="text-2xl font-semibold text-neutral-900 dark:text-neutral-50">UI kit</Text>

      <View className="gap-2">
        <Button title="Primary" icon={Plus} onPress={() => toast.success('Visit saved')} />
        <Button title="Secondary" variant="secondary" onPress={() => toast.info('Info toast')} />
        <Button title="Ghost" variant="ghost" onPress={() => toast.error('Something failed')} />
        <Button
          title="Danger"
          variant="danger"
          onPress={() => toast.withAction('Visit deleted', 'Undo', () => toast.success('Restored'))}
        />
        <Button title="Loading" loading />
      </View>

      <View className="flex-row flex-wrap gap-2">
        {['1w', '2w', '1m', '3m'].map((k) => (
          <Chip key={k} label={k} selected={chip === k} onPress={() => setChip(k)} />
        ))}
      </View>

      <Input label="OP number" placeholder="e.g. 48213" />
      <Input label="Hospital (detected)" defaultValue="Taluk Hospital" detected />
      <Input label="Reason" multiline placeholder="Symptoms…" />
      <Input label="With error" error="This field is required" />
      <DatePicker label="Visit date" value={date} onChange={setDate} clearable />
      <AmountInput label="Amount" valuePaise={paise} onChangePaise={setPaise} />
      <Text className="text-base text-neutral-700 dark:text-neutral-300">
        {paise === null ? '—' : formatRupees(paise)}
      </Text>

      <Card>
        <Text className="text-base text-neutral-900 dark:text-neutral-50">Plain card</Text>
      </Card>
      <Card onPress={() => setSheet(true)} accessibilityLabel="Open sheet">
        <Text className="text-base text-neutral-900 dark:text-neutral-50">Tap to open a sheet</Text>
      </Card>

      <EmptyState
        icon={FileText}
        title="No visits yet"
        body="Add your first hospital visit to keep its papers safe."
        actionLabel="Add your first visit"
        onAction={() => toast.info('Add visit')}
      />

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Sample sheet">
        <Text className="mb-4 text-base text-neutral-700 dark:text-neutral-300">
          Sheets hold pickers and filters.
        </Text>
        <Button title="Close" fullWidth onPress={() => setSheet(false)} />
      </Sheet>
    </ScrollView>
  );
}
