import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { FileText, RotateCw, ScanText, Share2, Tag, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import Pdf from 'react-native-pdf';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, PickerSheet, Sheet } from '@cv/components/ui';
import { DOCUMENT_TYPES, type DocumentRow, type DocumentType } from '@cv/db/schema';
import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { ZoomableImage } from '@cv/features/documents/components/ZoomableImage';
import {
  deleteDocument,
  getDocument,
  listVisitDocuments,
  rotateDocument,
  updateDocumentType,
} from '@cv/features/documents/queries';
import { uriFor } from '@cv/features/documents/storage';
import { useScreenSecurity } from '@cv/features/security/useScreenSecurity';
import { confirmAsync } from '@cv/lib/confirm';
import { DOC_TYPE_META } from '@cv/lib/docTypes';
import { toast } from '@cv/store/toast';
import { ExplainButton } from '@cv/features/assistant/ExplainButton';

export default function DocumentViewer() {
  useScreenSecurity();
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const listRef = useRef<FlatList<DocumentRow>>(null);

  const first = useDbQuery((d) => getDocument(d, id), [id]);
  const visitId = first.data?.visitId;
  const docsQuery = useDbQuery(
    (d) => (visitId ? listVisitDocuments(d, visitId) : Promise.resolve([] as DocumentRow[])),
    [visitId],
  );
  const docs = docsQuery.data ?? [];

  const [index, setIndex] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);

  const startIndex = Math.max(
    0,
    docs.findIndex((d) => d.id === id),
  );
  const current = docs[index ?? startIndex];

  if (docs.length === 0) return <View className="flex-1 bg-black" />;

  const viewerHeight = height - insets.top - 120;

  const share = async () => {
    if (!current) return;
    const ok = await confirmAsync(
      'Leave the secure app?',
      'Sharing sends this document outside CareVault. Only share it with people you trust.',
      'Share',
    );
    if (ok && (await Sharing.isAvailableAsync()))
      await Sharing.shareAsync(uriFor(current.filePath));
  };

  const remove = async () => {
    if (!current) return;
    if (
      !(await confirmAsync(
        'Delete this document?',
        'It will be removed from the visit.',
        'Delete',
        true,
      ))
    )
      return;
    await deleteDocument(db, current.id);
    if (docs.length <= 1) router.back();
    else toast.success('Document deleted');
  };

  const actions = [
    {
      label: 'Rotate',
      icon: RotateCw,
      disabled: current?.mimeType === 'application/pdf',
      onPress: async () => current && (await rotateDocument(db, current.id)),
    },
    { label: 'Type', icon: Tag, onPress: () => setTypeOpen(true) },
    { label: 'Text', icon: ScanText, onPress: () => setTextOpen(true) },
    { label: 'Share', icon: Share2, onPress: () => void share() },
    { label: 'Delete', icon: Trash2, onPress: () => void remove() },
  ];

  return (
    <View className="flex-1 bg-black" style={{ paddingTop: insets.top }}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: current
            ? `${DOC_TYPE_META[current.type].label}${docs.length > 1 ? ` (${(index ?? startIndex) + 1}/${docs.length})` : ''}`
            : 'Document',
          headerStyle: { backgroundColor: '#000000' },
          headerTintColor: '#FFFFFF',
          headerShadowVisible: false,
        }}
      />
      <FlatList
        ref={listRef}
        data={docs}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={startIndex}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(d) => `${d.id}-${d.updatedAt}`}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={{ width, height: viewerHeight }} className="items-center justify-center">
            {item.mimeType === 'application/pdf' ? (
              <Pdf
                source={{ uri: uriFor(item.filePath), cache: false }}
                style={{ width, height: viewerHeight, backgroundColor: '#000' }}
                onError={() => toast.error('Could not open this PDF')}
              />
            ) : (
              <ZoomableImage
                uri={uriFor(item.filePath)}
                width={width}
                height={viewerHeight}
                onZoomChange={setZoomed}
              />
            )}
          </View>
        )}
      />

      <View
        className="absolute inset-x-0 bottom-0 flex-row justify-around bg-black/80 px-2 pt-2"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        {actions.map((a) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            disabled={a.disabled}
            onPress={a.onPress}
            className={`min-h-14 min-w-14 items-center justify-center gap-0.5 ${a.disabled ? 'opacity-30' : ''}`}
          >
            <a.icon size={24} color="#FFFFFF" />
            <Text className="text-xs text-white">{a.label}</Text>
          </Pressable>
        ))}
      </View>

      <PickerSheet
        visible={typeOpen}
        onClose={() => setTypeOpen(false)}
        title="Document type"
        options={DOCUMENT_TYPES.map((t: DocumentType) => ({
          id: t,
          label: DOC_TYPE_META[t].label,
        }))}
        onPick={async (t) => {
          setTypeOpen(false);
          if (current) await updateDocumentType(db, current.id, t as DocumentType);
        }}
      />
      <Sheet visible={textOpen} onClose={() => setTextOpen(false)} title="Extracted text">
        {current?.ocrText ? (
          <View className="gap-3 pb-2">
            <Text selectable className="text-base text-neutral-800 dark:text-neutral-200">
              {current.ocrText}
            </Text>
            <ExplainButton
              label="Explain the medical words"
              question="Explain the medical words and abbreviations in this document in simple language."
              context={current.ocrText}
            />
            <Button
              title="Copy text"
              fullWidth
              onPress={async () => {
                await Clipboard.setStringAsync(current.ocrText ?? '');
                toast.success('Text copied');
              }}
            />
          </View>
        ) : (
          <View className="items-center gap-2 py-6">
            <FileText size={32} color="#737373" />
            <Text className="text-center text-base text-neutral-500">
              No text was detected for this document.
            </Text>
          </View>
        )}
      </Sheet>
    </View>
  );
}
