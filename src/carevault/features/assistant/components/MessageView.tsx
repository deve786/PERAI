import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Copy,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react-native';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useThemeColors } from '@cv/components/ui';
import { Text } from '@cv/components/ui/Text';
import Markdown from 'react-native-markdown-display';
import { LineChart } from 'react-native-gifted-charts';
import { eq } from 'drizzle-orm';

import { useDb } from '@cv/db/DbProvider';
import { expenses, labValues, type ChatMessage } from '@cv/db/schema';
import { toast } from '@cv/store/toast';

import { displayText, type Citation } from '../citations';
import { setFeedback } from '../chatQueries';

const parse = <T,>(s: string | null, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Numeric series from a lab or vitals tool result (≥ 3 points), drawn on the phone. */
export function chartSeries(tools: ChatMessage[]): { title: string; values: number[] } | null {
  for (const t of [...tools].reverse()) {
    if (t.toolName !== 'get_lab_values' && t.toolName !== 'get_vitals') continue;
    const data = parse<{ rows?: Record<string, unknown>[]; type?: string }>(t.toolResultJson, {});
    const rows = (data.rows ?? []).filter((r) => typeof (r.value ?? r.average) === 'number');
    if (rows.length >= 3) {
      return {
        title:
          t.toolName === 'get_vitals'
            ? `Readings (${data.type ?? ''})`
            : String(rows[0].test ?? 'Lab results'),
        values: rows.map((r) => Number(r.value ?? r.average)),
      };
    }
  }
  return null;
}

interface Props {
  message: ChatMessage;
  /** Tool rows that produced this answer (for the inline chart). */
  tools: ChatMessage[];
  onRegenerate?: () => void;
}

export function MessageView({ message: m, tools, onRegenerate }: Props) {
  const router = useRouter();
  const db = useDb();
  const dark = useThemeColors().dark;
  const { width } = useWindowDimensions();

  if (m.role === 'user') {
    return (
      <View className="max-w-[85%] self-end rounded-card bg-accent px-4 py-3">
        <Text className="text-base text-white">{m.content}</Text>
      </View>
    );
  }
  if (m.role === 'system_notice') {
    return <Text className="text-center text-sm text-neutral-500">{m.content}</Text>;
  }
  if (m.role !== 'assistant') return null;

  const citations = parse<Citation[]>(m.citationsJson, []);
  const series = chartSeries(tools);
  const text = displayText(m.content, citations);
  const color = dark ? '#F5F5F5' : '#171717';

  const open = async (c: Citation) => {
    if (c.type === 'visit') return router.push(`/carevault/visit/${c.id}`);
    if (c.type === 'medicine') return router.push(`/carevault/medicine/${c.id}`);
    if (c.type === 'document') return router.push(`/carevault/document/${c.id}`);
    if (c.type === 'vital') return router.push('/carevault/vitals');
    if (c.type === 'lab_value') {
      const l = await db.select().from(labValues).where(eq(labValues.id, c.id)).get();
      if (l)
        router.push({
          pathname: '/carevault/labs/[code]',
          params: { code: l.testCode ?? `raw:${l.testNameRaw.toLowerCase()}` },
        });
      return;
    }
    if (c.type === 'expense') {
      const e = await db.select().from(expenses).where(eq(expenses.id, c.id)).get();
      if (e) router.push(`/carevault/visit/${e.visitId}`);
    }
  };

  return (
    <View className="max-w-[95%] gap-2 self-start rounded-card border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
      <View className="flex-row items-center gap-1">
        <Sparkles size={14} color="#3E7A5A" />
        <Text className="text-xs font-semibold text-accent">AI</Text>
        {m.error ? <Text className="text-xs text-red-600"> · {m.error}</Text> : null}
      </View>
      <Markdown
        style={{
          body: { color, fontSize: 16, lineHeight: 23 },
          table: { borderColor: '#9CA3AF' },
          tr: { borderColor: '#9CA3AF' },
        }}
      >
        {text || '…'}
      </Markdown>
      {series ? (
        <View accessibilityLabel={`${series.title}: ${series.values.join(', ')}`}>
          <Text className="text-xs text-neutral-500">{series.title}</Text>
          <LineChart
            data={series.values.map((v) => ({ value: v }))}
            width={Math.min(width - 120, 260)}
            height={90}
            hideRules
            hideDataPoints={false}
            color="#3E7A5A"
            thickness={2}
            spacing={Math.max(20, 220 / series.values.length)}
            initialSpacing={6}
            yAxisTextStyle={{ color: '#6B7280', fontSize: 9 }}
            isAnimated={false}
          />
        </View>
      ) : null}
      {citations.length ? (
        <View className="flex-row flex-wrap gap-2">
          {citations.map((c, i) => (
            <Pressable
              key={`${c.type}:${c.id}`}
              accessibilityRole="link"
              accessibilityLabel={`Source ${i + 1}: ${c.label}`}
              onPress={() => void open(c)}
              className="min-h-9 justify-center rounded-full border border-accent px-3"
            >
              <Text className="text-sm text-accent">
                [{i + 1}] {c.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View className="flex-row items-center gap-1">
        {m.error === null && m.content && citations.length === 0 && /\d/.test(m.content) ? (
          <View className="mr-auto flex-row items-center gap-1">
            <AlertTriangle size={14} color="#B45309" />
            <Text className="text-xs text-amber-700">No source cited</Text>
          </View>
        ) : (
          <View className="mr-auto" />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy answer"
          className="h-10 w-10 items-center justify-center"
          onPress={() => void Clipboard.setStringAsync(text).then(() => toast.info('Copied'))}
        >
          <Copy size={18} color="#6B7280" />
        </Pressable>
        {onRegenerate ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ask again"
            className="h-10 w-10 items-center justify-center"
            onPress={onRegenerate}
          >
            <RefreshCw size={18} color="#6B7280" />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Helpful"
          className="h-10 w-10 items-center justify-center"
          onPress={() => void setFeedback(db, m.id, m.feedback === 'up' ? null : 'up')}
        >
          <ThumbsUp size={18} color={m.feedback === 'up' ? '#3E7A5A' : '#6B7280'} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Not helpful"
          className="h-10 w-10 items-center justify-center"
          onPress={() => void setFeedback(db, m.id, m.feedback === 'down' ? null : 'down')}
        >
          <ThumbsDown size={18} color={m.feedback === 'down' ? '#DC2626' : '#6B7280'} />
        </Pressable>
      </View>
    </View>
  );
}
