import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { FOUND_IN_LABEL, highlightParts, postLink, splitPost, type FoundIn } from '@/sources/keywordLogic';
import { getKeywordHit, resolveServerPost, type KeywordHitDetail } from '@/sources/telegramKeywords';
import { fullDateLabel, timeLabel } from '@/format';
import { FONTS, radius, useTheme } from '@/expense/theme';
import { Card, Empty, Row, Screen, T, TopBar } from '@/expense/ui';

const SECTION_ICON: Record<FoundIn, keyof typeof Ionicons.glyphMap> = {
  message: 'chatbubble-ellipses-outline',
  photo: 'image-outline',
  pdf: 'document-text-outline',
};

/**
 * One Telegram post that matched a keyword, in full: what the post said, the
 * text read from its photo and its PDF — each part on its own, with every
 * keyword it matched highlighted — and its photos, files and link.
 * What a keyword notification opens.
 */
export default function TelegramAlertScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [hit, setHit] = useState<KeywordHitDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setLoading(true);
      // A server push opens as "post:<channel>:<number>": find the match, fetching the post first if need be.
      const key = String(id);
      const lookup = key.startsWith('post:')
        ? (() => {
            const [, channel, num] = key.split(':');
            return resolveServerPost(channel, Number(num)).then((hitId) => (hitId ? getKeywordHit(hitId) : null));
          })()
        : getKeywordHit(key);
      lookup
        .then((h) => {
          if (live) setHit(h);
        })
        .catch(() => {})
        .finally(() => {
          if (live) setLoading(false);
        });
      return () => {
        live = false;
      };
    }, [id])
  );

  const goToList = () => router.replace('/telegram-alerts' as never);

  if (loading) {
    return (
      <Screen>
        <TopBar title="Telegram alert" onBack={() => router.back()} />
        <ActivityIndicator style={{ marginTop: 40 }} color={c.accent} />
      </Screen>
    );
  }

  if (!hit) {
    return (
      <Screen>
        <TopBar title="Telegram alert" onBack={() => router.back()} />
        <Empty
          icon="notifications-off-outline"
          title="This post is no longer saved"
          hint="Its channel may have been removed or cleared."
          action={{ label: 'See all alerts', onPress: goToList }}
        />
      </Screen>
    );
  }

  const parts = splitPost(hit.messageText);
  const link = postLink(hit.channelUsername, hit.messageId);
  const words = hit.allKeywords.length > 0 ? hit.allKeywords : [hit.keyword];

  /** A run of text with every matched keyword picked out. */
  const highlighted = (text: string) => {
    let runs: { text: string; hit: boolean }[] = [{ text, hit: false }];
    for (const w of words) {
      runs = runs.flatMap((r) => (r.hit ? [r] : highlightParts(r.text, w)));
    }
    return (
      <Text style={[styles.body, { color: c.text }]} selectable>
        {runs.map((r, i) =>
          r.hit ? (
            <Text key={i} style={{ backgroundColor: c.accentSoft, color: c.accent, fontFamily: FONTS.sansSemi }}>
              {r.text}
            </Text>
          ) : (
            r.text
          )
        )}
      </Text>
    );
  };

  const share = () => {
    const plain = parts.sections.map((s) => (s.kind === 'message' ? s.text : `${s.title}:\n${s.text}`)).join('\n\n');
    void Share.share({ message: `${hit.channelName} · ${fullDateLabel(hit.messageDate)}\n\n${plain}${link ? `\n\n${link}` : ''}` });
  };

  return (
    <Screen>
      <TopBar
        title={hit.channelName}
        subtitle={`${fullDateLabel(hit.messageDate)}, ${timeLabel(hit.messageDate)}`}
        onBack={() => router.back()}
        right={
          <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share this post">
            <Ionicons name="share-outline" size={22} color={c.accent} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        {/* Why you were told */}
        <Card style={{ gap: 8 }}>
          <Row style={{ alignItems: 'center', gap: 8 }}>
            <Ionicons name="notifications" size={18} color={c.accent} />
            <T size={15} weight="700" style={{ flex: 1 }}>
              Matched {words.map((w) => `“${w}”`).join(', ')}
            </T>
          </Row>
          <T size={13} sub>{FOUND_IN_LABEL[hit.foundIn]} · {hit.channelName}</T>
        </Card>

        {parts.sections.length === 0 ? (
          <Card>
            <T size={14} sub>This post has no text, only attachments.</T>
          </Card>
        ) : null}

        {parts.sections.map((s, i) => (
          <Card key={i} style={{ gap: 10 }}>
            <Row style={{ alignItems: 'center', gap: 8 }}>
              <Ionicons name={SECTION_ICON[s.kind]} size={17} color={c.sub} />
              <T size={13} weight="700" sub style={{ flex: 1 }}>{s.title}</T>
            </Row>
            {highlighted(s.text)}
          </Card>
        ))}

        {parts.photos.length > 0 ? (
          <View style={{ gap: 10 }}>
            {parts.photos.map((uri) => (
              <Pressable key={uri} onPress={() => void Linking.openURL(uri)} accessibilityRole="imagebutton" accessibilityLabel="Open the photo">
                <Image source={{ uri }} style={[styles.photo, { backgroundColor: c.well }]} resizeMode="contain" />
              </Pressable>
            ))}
          </View>
        ) : null}

        {parts.documents.length > 0 ? (
          <Card style={{ gap: 8 }}>
            {parts.documents.map((d) => (
              <Row key={d} style={{ alignItems: 'center', gap: 8 }}>
                <Ionicons name="attach" size={18} color={c.sub} />
                <T size={14} style={{ flex: 1 }}>{d}</T>
              </Row>
            ))}
          </Card>
        ) : null}

        {link ? (
          <Pressable
            onPress={() => void Linking.openURL(link)}
            accessibilityRole="link"
            style={({ pressed }) => [styles.action, { backgroundColor: c.solid, opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons name="paper-plane-outline" size={18} color={c.inkText} />
            <T size={15} weight="700" style={{ color: c.inkText }}>Open in Telegram</T>
          </Pressable>
        ) : null}
        {parts.links.map((l) => (
          <Pressable
            key={l}
            onPress={() => void Linking.openURL(l)}
            accessibilityRole="link"
            style={({ pressed }) => [styles.action, { borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="open-outline" size={18} color={c.accent} />
            <T size={14} weight="600" numberOfLines={1} style={{ color: c.accent, flexShrink: 1 }}>Open attachment</T>
          </Pressable>
        ))}

        <Pressable onPress={goToList} accessibilityRole="button" style={({ pressed }) => [styles.more, { opacity: pressed ? 0.6 : 1 }]}>
          <T size={14} weight="600" style={{ color: c.accent }}>See all keyword alerts</T>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 48, gap: 12 },
  body: { fontFamily: FONTS.sans, fontSize: 16, lineHeight: 24 },
  photo: { width: '100%', height: 320, borderRadius: radius.lg },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: radius.md, paddingHorizontal: 16 },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
