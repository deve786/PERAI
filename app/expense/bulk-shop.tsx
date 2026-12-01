import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { countShoplessMatching, setShopWhereTextMatches } from '@/expense/db';
import { deleteShopRule, listShopRules, saveShopRule, type ShopRule } from '@/expense/shopRules';
import { ShopPicker } from '@/expense/ShopPicker';
import { showSnackbar } from '@/snackbarStore';
import { useTheme } from '@/expense/theme';
import { Button, Card, Field, Label, ListCard, Row, Screen, T, TopBar } from '@/expense/ui';

/**
 * Shop rules: "when the note contains X, the shop is Y". Once a rule is saved,
 * a new expense whose note has that text gets the shop by itself, so it never
 * has to be picked each time. A rule can also fill the shop on past expenses.
 */
export default function ShopRulesScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [rules, setRules] = useState<ShopRule[]>([]);
  const [editing, setEditing] = useState<ShopRule | null>(null);
  const [text, setText] = useState('');
  const [shop, setShop] = useState('');
  const [fillPast, setFillPast] = useState(true);
  const [count, setCount] = useState(0);
  const [result, setResult] = useState('');
  // Rules deleted but still within the Undo window.
  const [hidden, setHidden] = useState<string[]>([]);

  const load = useCallback(async () => setRules(await listShopRules()), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useEffect(() => {
    countShoplessMatching(text).then(setCount).catch(() => setCount(0));
  }, [text, result]);

  const reset = () => {
    setEditing(null);
    setText('');
    setShop('');
  };

  async function save() {
    const matchText = text.trim();
    if (!matchText || !shop.trim()) return;
    await saveShopRule({ id: editing?.id, matchText, shop });
    let message = `Saved: note contains “${matchText}” → ${shop.trim()}.`;
    if (fillPast && count > 0) {
      const n = await setShopWhereTextMatches(matchText, shop);
      message += ` ${n} past expense${n === 1 ? '' : 's'} updated.`;
    }
    setResult(message);
    reset();
    await load();
  }

  function remove(rule: ShopRule) {
    setHidden((h) => [...h, rule.id]);
    if (editing?.id === rule.id) reset();
    showSnackbar({
      message: 'Rule deleted',
      onAction: () => setHidden((h) => h.filter((id) => id !== rule.id)),
      onCommit: async () => {
        await deleteShopRule(rule.id);
        setHidden((h) => h.filter((id) => id !== rule.id));
        await load();
      },
    });
  }

  const shown = rules.filter((r) => !hidden.includes(r.id));
  const canSave = text.trim().length > 0 && shop.trim().length > 0;

  return (
    <Screen>
      <TopBar title="Shop rules" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <T size={14} sub style={{ lineHeight: 20 }}>
          When an expense’s note has the text, the shop fills in by itself, so you do not pick it every time. A shop you choose yourself is never changed.
        </T>

        {shown.length > 0 ? (
          <ListCard>
            {shown.map((r, i) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  setEditing(r);
                  setText(r.match_text);
                  setShop(r.shop);
                  setResult('');
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 8,
                  borderBottomWidth: i === shown.length - 1 ? 0 : 1, borderBottomColor: c.line, opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name="storefront-outline" size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <T size={15} weight="700" numberOfLines={1}>{r.shop}</T>
                  <T size={13} sub numberOfLines={1}>Note contains “{r.match_text}”</T>
                </View>
                <Pressable onPress={() => remove(r)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Delete rule for ${r.match_text}`}>
                  <Ionicons name="trash-outline" size={19} color={c.faint} />
                </Pressable>
              </Pressable>
            ))}
          </ListCard>
        ) : (
          <T size={13} sub>No rules yet. Add one below, or pick a shop on a new expense and tap “Always use…”.</T>
        )}

        <Card style={{ gap: 0 }}>
          <T size={16} weight="700" style={{ marginBottom: 10 }}>{editing ? 'Change rule' : 'Add a rule'}</T>
          <Label>Note contains</Label>
          <Field value={text} onChangeText={(v) => { setText(v); setResult(''); }} placeholder="e.g. YAASEEN RUVAGE" containerStyle={{ marginBottom: 0 }} />
          <ShopPicker value={shop} onChange={setShop} />

          <Pressable
            onPress={() => setFillPast((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: fillPast }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginTop: 14, opacity: pressed ? 0.6 : 1 })}
          >
            <View style={{
              width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
              borderColor: fillPast ? c.accent : c.border, backgroundColor: fillPast ? c.accent : 'transparent',
            }}>
              {fillPast ? <Ionicons name="checkmark" size={15} color={c.inkText} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <T size={15}>Also fill past expenses</T>
              <T size={13} sub>{text.trim() ? `${count} past expense${count === 1 ? '' : 's'} with no shop match` : 'Type the note text to see how many match'}</T>
            </View>
          </Pressable>

          <Row style={{ gap: 10, marginTop: 14 }}>
            {editing ? <Button title="Cancel" kind="ghost" onPress={reset} style={{ flex: 1 }} /> : null}
            <Button title={editing ? 'Save changes' : 'Save rule'} disabled={!canSave} onPress={() => void save()} style={{ flex: 1 }} />
          </Row>
          {result ? <T size={14} style={{ marginTop: 12, color: c.accent }}>{result}</T> : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}
