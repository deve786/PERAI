import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Images, X, Zap, ZapOff } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@cv/components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@cv/components/ui';
import { CropView } from '@cv/features/ocr/components/CropView';
import { useScanStore } from '@cv/store/scan';
import { toast } from '@cv/store/toast';

interface Captured {
  uri: string;
  width: number;
  height: number;
}

export default function ScanScreen() {
  const router = useRouter();
  const { src } = useLocalSearchParams<{ src?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captured, setCaptured] = useState<Captured | null>(null);

  /** Bake EXIF orientation into the pixels so crop coordinates match what is drawn. */
  const normalize = async (uri: string): Promise<Captured> => {
    const ref = await ImageManipulator.manipulate(uri).renderAsync();
    const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  };

  const capture = async () => {
    if (!camera.current || busy) return;
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 1, skipProcessing: false });
      setCaptured(await normalize(photo.uri));
    } catch {
      toast.error('Could not take the photo. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const fromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || res.assets.length === 0) return;
    setBusy(true);
    try {
      setCaptured(await normalize(res.assets[0].uri));
    } catch {
      toast.error('Could not open that photo. Please try another.');
    } finally {
      setBusy(false);
    }
  };

  // "Add photo" has already picked the photo; open it straight in the crop screen.
  const startUri = Array.isArray(src) ? src[0] : src;
  const opened = useRef(false);
  useEffect(() => {
    if (!startUri || opened.current) return;
    opened.current = true;
    setBusy(true);
    normalize(startUri)
      .then(setCaptured)
      .catch(() => {
        toast.error('Could not open that photo. Please try another.');
        router.back();
      })
      .finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startUri]);

  if (startUri && !captured) {
    return (
      <View className="flex-1 items-center justify-center bg-black">
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color="#FFFFFF" size="large" />
      </View>
    );
  }

  if (!permission) return <View className="flex-1 bg-black" />;

  if (!permission.granted) {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-black px-8">
        <Stack.Screen options={{ headerShown: false }} />
        <Text className="text-center text-lg text-white">
          Camera access is needed to scan your hospital papers.
        </Text>
        <Button title="Allow camera" onPress={() => void requestPermission()} />
        <Button title="Choose from gallery" variant="ghost" onPress={() => void fromGallery()} />
        <Button title="Cancel" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  if (captured) {
    return (
      <View className="flex-1 bg-black" style={{ paddingTop: insets.top }}>
        <Stack.Screen options={{ headerShown: false }} />
        <CropView
          uri={captured.uri}
          width={captured.width}
          height={captured.height}
          onRetake={() => {
            setCaptured(null);
            if (startUri) router.back();
          }}
          onDone={({ uri }) => {
            useScanStore.getState().push({ uri, mimeType: 'image/jpeg' });
            router.back();
          }}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <Stack.Screen options={{ headerShown: false }} />
      <CameraView ref={camera} style={{ flex: 1 }} facing="back" enableTorch={torch} />

      {/* Document-shaped guide frame */}
      <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        <View className="h-[62%] w-[82%] rounded-2xl border-2 border-white/90" />
        <Text className="mt-3 text-sm text-white">Fit the paper inside the frame</Text>
      </View>

      <View
        className="absolute inset-x-0 top-0 flex-row justify-between px-4"
        style={{ paddingTop: insets.top + 8 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close scanner"
          onPress={() => router.back()}
          className="h-12 w-12 items-center justify-center rounded-full bg-black/50"
        >
          <X size={24} color="#FFFFFF" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={torch ? 'Turn flash off' : 'Turn flash on'}
          onPress={() => setTorch((t) => !t)}
          className="h-12 w-12 items-center justify-center rounded-full bg-black/50"
        >
          {torch ? <Zap size={24} color="#FACC15" /> : <ZapOff size={24} color="#FFFFFF" />}
        </Pressable>
      </View>

      <View
        className="absolute inset-x-0 bottom-0 flex-row items-center justify-around px-6"
        style={{ paddingBottom: insets.bottom + 20 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose from gallery"
          onPress={() => void fromGallery()}
          className="h-14 w-14 items-center justify-center rounded-full bg-black/50"
        >
          <Images size={26} color="#FFFFFF" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Capture"
          disabled={busy}
          onPress={() => void capture()}
          className="h-20 w-20 items-center justify-center rounded-full border-4 border-white"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <View className="h-14 w-14 rounded-full bg-white" />
          )}
        </Pressable>
        <View className="h-14 w-14" />
      </View>
    </View>
  );
}
