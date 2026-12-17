import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { RotateCw } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { ActivityIndicator, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';

interface Props {
  uri: string;
  width: number;
  height: number;
  onDone: (result: { uri: string }) => void;
  onRetake: () => void;
}

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

type Handle = 'tl' | 'tr' | 'bl' | 'br' | 't' | 'b' | 'l' | 'r';

const MIN = 80;
const HANDLE = 44;

/** Manual crop: drag the four corner handles, rotate in 90° steps, then "Use photo". */
export function CropView({ uri, width, height, onDone, onRetake }: Props) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [src, setSrc] = useState({ uri, width, height });
  const [busy, setBusy] = useState(false);

  // Where the image is drawn inside the container (contentFit="contain").
  const fit = useMemo(() => {
    if (!box.w || !box.h) return null;
    const scale = Math.min(box.w / src.width, box.h / src.height);
    const w = src.width * scale;
    const h = src.height * scale;
    return { scale, w, h, x: (box.w - w) / 2, y: (box.h - h) / 2 };
  }, [box, src.width, src.height]);

  const [rect, setRect] = useState<Rect | null>(null);
  const live = useRef<Rect | null>(null);
  const start = useRef<Rect | null>(null);
  const fitRef = useRef(fit);

  const current: Rect | null =
    rect ?? (fit ? { l: fit.x, t: fit.y, r: fit.x + fit.w, b: fit.y + fit.h } : null);

  useEffect(() => {
    live.current = current;
    fitRef.current = fit;
  });

  const onLayout = (e: LayoutChangeEvent) => {
    setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
    setRect(null);
  };

  const beginDrag = () => {
    start.current = live.current ? { ...live.current } : null;
  };

  const drag = (corner: Handle, dx: number, dy: number) => {
    const f = fitRef.current;
    const s0 = start.current;
    if (!f || !s0) return;
    const next = { ...s0 };
    if (corner === 'tl' || corner === 'bl' || corner === 'l')
      next.l = Math.min(Math.max(s0.l + dx, f.x), s0.r - MIN);
    if (corner === 'tr' || corner === 'br' || corner === 'r')
      next.r = Math.max(Math.min(s0.r + dx, f.x + f.w), s0.l + MIN);
    if (corner === 'tl' || corner === 'tr' || corner === 't')
      next.t = Math.min(Math.max(s0.t + dy, f.y), s0.b - MIN);
    if (corner === 'bl' || corner === 'br' || corner === 'b')
      next.b = Math.max(Math.min(s0.b + dy, f.y + f.h), s0.t + MIN);
    setRect(next);
  };

  const gestureFor = (corner: Handle) =>
    Gesture.Pan()
      .onBegin(() => {
        scheduleOnRN(beginDrag);
      })
      .onUpdate((e) => {
        scheduleOnRN(drag, corner, e.translationX, e.translationY);
      });

  const rotate = async () => {
    setBusy(true);
    try {
      const ref = await ImageManipulator.manipulate(src.uri).rotate(90).renderAsync();
      const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
      setSrc({ uri: saved.uri, width: saved.width, height: saved.height });
      setRect(null);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!fit || !current) return;
    setBusy(true);
    try {
      const originX = Math.max(0, Math.round((current.l - fit.x) / fit.scale));
      const originY = Math.max(0, Math.round((current.t - fit.y) / fit.scale));
      const w = Math.min(src.width - originX, Math.round((current.r - current.l) / fit.scale));
      const h = Math.min(src.height - originY, Math.round((current.b - current.t) / fit.scale));
      const ref = await ImageManipulator.manipulate(src.uri)
        .crop({ originX, originY, width: w, height: h })
        .renderAsync();
      const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
      onDone({ uri: saved.uri });
    } finally {
      setBusy(false);
    }
  };

  // Gestures only touch refs inside their callbacks, never while rendering.
  /* eslint-disable react-hooks/refs */
  const gestures = {
    tl: gestureFor('tl'),
    tr: gestureFor('tr'),
    bl: gestureFor('bl'),
    br: gestureFor('br'),
    t: gestureFor('t'),
    b: gestureFor('b'),
    l: gestureFor('l'),
    r: gestureFor('r'),
  };
  /* eslint-enable react-hooks/refs */

  const midX = current ? (current.l + current.r) / 2 : 0;
  const midY = current ? (current.t + current.b) / 2 : 0;
  // Corners resize two sides at once; the side handles move one edge, so the
  // crop can be any shape, not only a fixed ratio.
  const corners: { key: Handle; x: number; y: number; edge?: boolean }[] = current
    ? [
        { key: 'tl', x: current.l, y: current.t },
        { key: 'tr', x: current.r, y: current.t },
        { key: 'bl', x: current.l, y: current.b },
        { key: 'br', x: current.r, y: current.b },
        { key: 't', x: midX, y: current.t, edge: true },
        { key: 'b', x: midX, y: current.b, edge: true },
        { key: 'l', x: current.l, y: midY, edge: true },
        { key: 'r', x: current.r, y: midY, edge: true },
      ]
    : [];

  return (
    <View className="flex-1 bg-black">
      <View className="flex-1" onLayout={onLayout}>
        <Image
          source={{ uri: src.uri }}
          style={{ width: '100%', height: '100%' }}
          contentFit="contain"
        />
        {current ? (
          <>
            <View
              pointerEvents="none"
              className="absolute border-2 border-white"
              style={{
                left: current.l,
                top: current.t,
                width: current.r - current.l,
                height: current.b - current.t,
              }}
            />
            {corners.map((c) => (
              <GestureDetector key={c.key} gesture={gestures[c.key]}>
                <View
                  accessibilityLabel={`Crop handle ${c.key}`}
                  className="absolute items-center justify-center"
                  style={{
                    left: c.x - HANDLE / 2,
                    top: c.y - HANDLE / 2,
                    width: HANDLE,
                    height: HANDLE,
                  }}
                >
                  <View
                    className={
                      c.edge
                        ? c.key === 't' || c.key === 'b'
                          ? 'h-2 w-8 rounded-full border border-white bg-accent'
                          : 'h-8 w-2 rounded-full border border-white bg-accent'
                        : 'h-6 w-6 rounded-full border-2 border-white bg-accent'
                    }
                  />
                </View>
              </GestureDetector>
            ))}
          </>
        ) : null}
        {busy ? (
          <View className="absolute inset-0 items-center justify-center bg-black/40">
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        ) : null}
      </View>

      <View className="flex-row items-center justify-between gap-2 px-4 py-4">
        <Button title="Retake" variant="ghost" onPress={onRetake} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Rotate"
          onPress={() => void rotate()}
          className="h-12 w-12 items-center justify-center rounded-full bg-neutral-800"
        >
          <RotateCw size={22} color="#FFFFFF" />
        </Pressable>
        <Button title="Use photo" onPress={() => void confirm()} />
      </View>
      <Text className="pb-3 text-center text-xs text-neutral-400">
        Drag the corners or edges to crop
      </Text>
    </View>
  );
}
