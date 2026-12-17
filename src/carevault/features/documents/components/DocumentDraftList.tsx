import { Image } from 'expo-image';
import { ArrowLeft, ArrowRight, Camera, FileText, ImagePlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button, PickerSheet, useThemeColors } from '@cv/components/ui';
import { DOCUMENT_TYPES, type DocumentType } from '@cv/db/schema';
import { DOC_TYPE_META } from '@cv/lib/docTypes';
import { newId } from '@cv/lib/ids';
import { toast } from '@cv/store/toast';

import { defaultDocType, type DocDraft } from '../../visits/schema';
import { pickPdfs, pickPhotos, takePhoto, type PickedFile } from '../pickers';

interface Props {
  value: DocDraft[];
  onChange: (docs: DocDraft[]) => void;
  /** Optional hook for the primary "Scan" button (opens the in-app scanner when available). */
  onScan?: () => void;
  /** Optional hook for "Add photo": opens the gallery and the crop screen. */
  onPickPhoto?: () => void;
}

export function DocumentDraftList({ value, onChange, onScan, onPickPhoto }: Props) {
  const colors = useThemeColors();
  const [typeIndex, setTypeIndex] = useState<number | null>(null);

  const addPicked = (files: PickedFile[]) => {
    if (files.length === 0) return;
    const next = [...value];
    for (const f of files) {
      next.push({
        key: newId(),
        existingId: null,
        uri: f.uri,
        mimeType: f.mimeType,
        type: defaultDocType(next),
        ocrText: null,
      });
    }
    onChange(next);
  };

  const scan = async () => {
    if (onScan) return onScan();
    const photo = await takePhoto();
    if (photo) addPicked([photo]);
    else toast.info('Camera permission is needed to scan.');
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <View className="gap-3">
      <Button title="Scan OP ticket" icon={Camera} fullWidth onPress={() => void scan()} />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            title="Add photo"
            icon={ImagePlus}
            variant="secondary"
            fullWidth
            onPress={async () => {
              if (onPickPhoto) return onPickPhoto();
              addPicked(await pickPhotos());
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            title="Add PDF"
            icon={FileText}
            variant="secondary"
            fullWidth
            onPress={async () => addPicked(await pickPdfs())}
          />
        </View>
      </View>

      {value.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-3 py-1"
        >
          {value.map((d, i) => (
            <View key={d.key} className="w-28 gap-1.5">
              <View className="h-28 w-28 items-center justify-center overflow-hidden rounded-field border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900">
                {d.mimeType === 'application/pdf' ? (
                  <FileText size={36} color={colors.muted} />
                ) : (
                  <Image
                    source={{ uri: d.uri }}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="cover"
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove document"
                  onPress={() => onChange(value.filter((x) => x.key !== d.key))}
                  hitSlop={6}
                  className="absolute right-1 top-1 h-8 w-8 items-center justify-center rounded-full bg-black/60"
                >
                  <X size={16} color="#FFFFFF" />
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Document type: ${DOC_TYPE_META[d.type].label}. Tap to change`}
                onPress={() => setTypeIndex(i)}
                className="min-h-10 items-center justify-center rounded-full bg-accent-soft px-2 dark:bg-teal-950"
              >
                <Text className="text-sm font-medium text-accent" numberOfLines={1}>
                  {DOC_TYPE_META[d.type].label}
                </Text>
              </Pressable>
              <View className="flex-row justify-between">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Move left"
                  disabled={i === 0}
                  onPress={() => move(i, -1)}
                  className={`h-10 w-12 items-center justify-center ${i === 0 ? 'opacity-30' : ''}`}
                >
                  <ArrowLeft size={20} color={colors.muted} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Move right"
                  disabled={i === value.length - 1}
                  onPress={() => move(i, 1)}
                  className={`h-10 w-12 items-center justify-center ${i === value.length - 1 ? 'opacity-30' : ''}`}
                >
                  <ArrowRight size={20} color={colors.muted} />
                </Pressable>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}

      <PickerSheet
        visible={typeIndex !== null}
        onClose={() => setTypeIndex(null)}
        title="Document type"
        options={DOCUMENT_TYPES.map((t: DocumentType) => ({
          id: t,
          label: DOC_TYPE_META[t].label,
        }))}
        onPick={(t) => {
          if (typeIndex === null) return;
          onChange(value.map((d, i) => (i === typeIndex ? { ...d, type: t as DocumentType } : d)));
          setTypeIndex(null);
        }}
      />
    </View>
  );
}
