import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, Chip, DatePicker, SearchPickerField, Sheet } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';

import { listDoctors } from '../../doctors/queries';
import { listHospitals } from '../../hospitals/queries';
import { listTags } from '../homeQueries';

export interface HomeFilters {
  hospitalId: string | null;
  doctorId: string | null;
  tagId: string | null;
  dateFrom: string | null;
  dateTo: string | null;
}

export const NO_FILTERS: HomeFilters = {
  hospitalId: null,
  doctorId: null,
  tagId: null,
  dateFrom: null,
  dateTo: null,
};

export const countActive = (f: HomeFilters): number => Object.values(f).filter(Boolean).length;

interface Props {
  visible: boolean;
  onClose: () => void;
  value: HomeFilters;
  onChange: (f: HomeFilters) => void;
}

export function FilterSheet({ visible, onClose, value, onChange }: Props) {
  const hospitals = useDbQuery((db) => listHospitals(db), []);
  const doctors = useDbQuery((db) => listDoctors(db), []);
  const tags = useDbQuery((db) => listTags(db), []);
  const set = (patch: Partial<HomeFilters>) => onChange({ ...value, ...patch });

  return (
    <Sheet visible={visible} onClose={onClose} title="Filter visits">
      <View className="gap-4 pb-2">
        <SearchPickerField
          label="Hospital"
          placeholder="Any hospital"
          value={value.hospitalId}
          options={(hospitals.data ?? []).map((h) => ({
            id: h.id,
            label: h.name,
            sublabel: h.place ?? undefined,
          }))}
          onChange={(id) => set({ hospitalId: id })}
        />
        <SearchPickerField
          label="Doctor"
          placeholder="Any doctor"
          value={value.doctorId}
          options={(doctors.data ?? []).map((d) => ({
            id: d.id,
            label: d.name,
            sublabel: d.department ?? undefined,
          }))}
          onChange={(id) => set({ doctorId: id })}
        />
        <DatePicker
          label="From"
          value={value.dateFrom}
          onChange={(v) => set({ dateFrom: v })}
          clearable
          placeholder="Any date"
        />
        <DatePicker
          label="To"
          value={value.dateTo}
          onChange={(v) => set({ dateTo: v })}
          clearable
          placeholder="Any date"
        />
        {(tags.data ?? []).length > 0 ? (
          <View className="gap-1.5">
            <Text className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Tag</Text>
            <View className="flex-row flex-wrap gap-2">
              {tags.data?.map((t) => (
                <Chip
                  key={t.id}
                  label={t.name}
                  selected={value.tagId === t.id}
                  onPress={() => set({ tagId: value.tagId === t.id ? null : t.id })}
                />
              ))}
            </View>
          </View>
        ) : null}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              title="Clear all"
              variant="secondary"
              fullWidth
              onPress={() => onChange(NO_FILTERS)}
            />
          </View>
          <View className="flex-1">
            <Button title="Done" fullWidth onPress={onClose} />
          </View>
        </View>
      </View>
    </Sheet>
  );
}
