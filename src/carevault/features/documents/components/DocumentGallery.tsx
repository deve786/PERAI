import { Image } from 'expo-image';
import { FileText } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { useThemeColors } from '@cv/components/ui';
import type { DocumentRow, DocumentType } from '@cv/db/schema';
import { DOC_TYPE_META } from '@cv/lib/docTypes';

import { uriFor } from '../storage';

const ORDER: DocumentType[] = [
  'op_ticket',
  'prescription',
  'lab_report',
  'bill',
  'scan_report',
  'discharge_summary',
  'other',
];

interface Props {
  documents: DocumentRow[];
  onOpen: (doc: DocumentRow) => void;
}

/** Thumbnail grid grouped by document type. */
export function DocumentGallery({ documents, onOpen }: Props) {
  const colors = useThemeColors();
  return (
    <View className="gap-4">
      {ORDER.map((type) => {
        const docs = documents.filter((d) => d.type === type);
        if (docs.length === 0) return null;
        return (
          <View key={type} className="gap-2">
            <Text className="text-base font-semibold text-neutral-900 dark:text-neutral-50">
              {DOC_TYPE_META[type].plural} ({docs.length})
            </Text>
            <View className="flex-row flex-wrap gap-3">
              {docs.map((d, i) => (
                <Pressable
                  key={d.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${DOC_TYPE_META[type].label} ${i + 1}`}
                  onPress={() => onOpen(d)}
                  className="h-28 w-[30%] items-center justify-center overflow-hidden rounded-field border border-neutral-200 bg-neutral-100 active:opacity-70 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  {d.mimeType === 'application/pdf' ? (
                    <View className="items-center gap-1">
                      <FileText size={32} color={colors.muted} />
                      <Text className="text-xs text-neutral-500">PDF</Text>
                    </View>
                  ) : (
                    <Image
                      source={{ uri: uriFor(d.thumbnailPath ?? d.filePath) }}
                      style={{ width: '100%', height: '100%' }}
                      contentFit="cover"
                    />
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}
