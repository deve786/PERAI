import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarDays, X } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { formatDisplayDate, fromIsoDate, toIsoDate } from '@cv/lib/dates';
import { strings } from '@cv/lib/strings';

import { Button } from './Button';
import { Sheet } from './Sheet';
import { useThemeColors } from './theme';

interface DatePickerProps {
  label?: string;
  /** ISO date ("yyyy-MM-dd") or null when empty. */
  value: string | null;
  onChange: (iso: string | null) => void;
  placeholder?: string;
  /** Show a clear button (for optional dates such as follow-up). */
  clearable?: boolean;
  minimumDate?: Date;
  maximumDate?: Date;
  detected?: boolean;
  error?: string;
}

export function DatePicker({
  label,
  value,
  onChange,
  placeholder = strings.common.selectDate,
  clearable = false,
  minimumDate,
  maximumDate,
  detected,
  error,
}: DatePickerProps) {
  const colors = useThemeColors();
  const [iosOpen, setIosOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(new Date());
  const current = fromIsoDate(value) ?? new Date();

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        minimumDate,
        maximumDate,
        onValueChange: (_e, date) => onChange(toIsoDate(date)),
      });
    } else {
      setIosDraft(current);
      setIosOpen(true);
    }
  };

  const border = error
    ? 'border-red-500'
    : detected
      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950'
      : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900';

  return (
    <View className="gap-1.5">
      {label ? (
        <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{label}</Text>
      ) : null}
      <View className={`min-h-12 flex-row items-center rounded-field border pl-4 ${border}`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label ?? strings.common.selectDate}: ${
            value ? formatDisplayDate(value) : placeholder
          }`}
          onPress={open}
          className="min-h-12 flex-1 flex-row items-center gap-2"
        >
          <CalendarDays size={20} color={colors.muted} />
          <Text
            className={`text-base ${
              value ? 'text-neutral-900 dark:text-neutral-50' : 'text-neutral-400'
            }`}
          >
            {value ? formatDisplayDate(value) : placeholder}
          </Text>
        </Pressable>
        {clearable && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.common.clearDate}
            onPress={() => onChange(null)}
            className="h-12 w-12 items-center justify-center"
          >
            <X size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {detected && !error ? (
        <Text className="text-xs font-medium text-amber-700 dark:text-amber-400">
          Detected — please check
        </Text>
      ) : null}
      {error ? <Text className="text-xs text-red-600 dark:text-red-400">{error}</Text> : null}

      {Platform.OS === 'ios' ? (
        <Sheet visible={iosOpen} onClose={() => setIosOpen(false)} title={label}>
          <DateTimePicker
            value={iosDraft}
            mode="date"
            display="inline"
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            onValueChange={(_e, d) => setIosDraft(d)}
          />
          <Button
            title={strings.common.done}
            fullWidth
            onPress={() => {
              onChange(toIsoDate(iosDraft));
              setIosOpen(false);
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}
