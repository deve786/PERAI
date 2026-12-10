import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, type ThemeMode } from '@/expense/theme';
import { Button, Card, Field, ListCard, ListRow, Row, Screen, Segmented, T, TopBar } from '@/expense/ui';
import { fmtMoney } from '@/expense/stats';
import { checkForOtaUpdate, updateInfo } from '@/expense/ota';
import { ASK_MODEL, hasApiKey, testAiConnection } from '@/expense/ai/client';
import { clearAiLogs, getAiLogs, subscribeAiLogs, type AiLogEntry } from '@/expense/ai/logger';
import { currentEmail, isConfigured as backupConfigured } from '@/sync/client';
import { lastSyncedAt } from '@/sync/sync';
import { getDb as getHealthDb } from '@cv/db/client';
import { getSetting as getHealthSetting, setSetting as setHealthSetting } from '@cv/features/settings/queries';
import { shortDate, timeLabel } from '@/format';
import { showDialog } from '@/dialogStore';
import {
  getTitleLanguage,
  getVoiceLanguage,
  setTitleLanguage,
  setVoiceLanguage,
  TITLE_LANGUAGES,
  VOICE_LANGUAGES,
  AI_MODELS,
  getSelectedAiModel,
  setSelectedAiModel,
  getGroqApiKey,
  setGroqApiKey,
  getTelegramAutoSyncInterval,
  type TitleLanguage,
  type VoiceLanguage,
  type AiModelChoice,
} from '@/settings';
import { setSelectedModelInMemory, EXTRACT_MODEL, setGroqApiKeyInMemory } from '@/ai/client';
import { APP_BUILD, APP_VERSION } from '@/appVersion';
import { KeyboardLift } from '@/components/KeyboardLift';

const SYMBOLS = ['₹', '$', '€', '£'] as const;
const SYMBOL_OPTIONS = SYMBOLS.map((s) => ({ key: s, label: s }));

const MODES: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

const TITLE_OPTIONS = TITLE_LANGUAGES.map((o) => ({ key: o.value, label: o.label }));

/** Grey sentence-case heading above a settings card. */
function GroupLabel({ children }: { children: string }) {
  return (
    <T size={14} weight="600" sub style={{ marginTop: 20, marginBottom: 6 }}>
      {children}
    </T>
  );
}

export default function Settings() {
  const { c, mode, setMode, symbol, setSymbol, budget, setBudget } = useTheme();
  const router = useRouter();
  const [budgetText, setBudgetText] = useState(budget ? String(budget) : '');
  const [editingBudget, setEditingBudget] = useState(false);
  const [choosingVoice, setChoosingVoice] = useState(false);
  const [aiLogs, setAiLogs] = useState<AiLogEntry[]>(() => getAiLogs());
  const [testingAi, setTestingAi] = useState(false);
  const info = updateInfo();
  const hasKey = hasApiKey();

  /** null means the recognizer follows the phone, which is how it shipped. */
  const [voice, setVoice] = useState<VoiceLanguage | null>(null);
  const [titles, setTitles] = useState<TitleLanguage>('english');
  const [selectedAskModel, setSelectedAskModel] = useState<AiModelChoice>('gemini-3.5-flash-lite');
  const [choosingModel, setChoosingModel] = useState(false);
  const [groqKey, setGroqKey] = useState('');
  const [editingGroqKey, setEditingGroqKey] = useState(false);
  const [groqKeyText, setGroqKeyText] = useState('');
  const [telegramInterval, setTelegramInterval] = useState(5);
  const [backupLine, setBackupLine] = useState<string>('Notes, money and health records');
  const [askHealth, setAskHealth] = useState<boolean | null>(null);
  const [showAiLog, setShowAiLog] = useState(false);

  useEffect(() => {
    void getVoiceLanguage().then(setVoice);
    void getTitleLanguage().then(setTitles);
    void getTelegramAutoSyncInterval().then(setTelegramInterval);
    // One line about the backup, so its state is visible without opening it.
    void (async () => {
      if (!backupConfigured()) return setBackupLine('On this phone only');
      const [who, last] = await Promise.all([currentEmail().catch(() => null), lastSyncedAt().catch(() => null)]);
      setBackupLine(!who ? 'Not signed in' : last ? `Last backup ${shortDate(last)}, ${timeLabel(last)}` : 'Signed in');
    })();
    void (async () => {
      try {
        setAskHealth((await getHealthSetting(await getHealthDb(), 'ask_include_health')) !== 'false');
      } catch {
        setAskHealth(null);
      }
    })();
    void getSelectedAiModel().then((m) => {
      setSelectedAskModel(m);
      setSelectedModelInMemory(m);
    });
    void getGroqApiKey().then((k) => {
      setGroqKey(k);
      setGroqKeyText(k);
      setGroqApiKeyInMemory(k);
    });
  }, []);

  async function chooseVoice(language: VoiceLanguage | null) {
    setVoice(language);
    await setVoiceLanguage(language);
  }

  async function chooseTitles(language: TitleLanguage) {
    setTitles(language);
    await setTitleLanguage(language);
  }

  async function saveGroqKey() {
    const clean = groqKeyText.trim();
    setGroqKey(clean);
    setGroqApiKeyInMemory(clean);
    await setGroqApiKey(clean);
    setEditingGroqKey(false);
    showDialog({
      title: 'Groq Key Saved',
      message: clean
        ? 'Groq API key configured. Llama 3.3 70B & 8B are ready to use!'
        : 'Groq API key cleared.',
    });
  }

  async function chooseAskModel(model: AiModelChoice) {
    const chosen = AI_MODELS.find((m) => m.value === model);
    if (chosen?.provider === 'groq' && !groqKey) {
      setEditingGroqKey(true);
      showDialog({
        title: 'Groq Key Required',
        message: 'To use Llama on Groq (~1s responses), please paste your free API key from console.groq.com/keys below.',
      });
      return;
    }
    setSelectedAskModel(model);
    setSelectedModelInMemory(model);
    await setSelectedAiModel(model);
    showDialog({
      title: 'AI Model Updated',
      message: `Ask model set to ${chosen?.label ?? model}.`,
    });
  }

  useEffect(() => {
    return subscribeAiLogs(() => {
      setAiLogs(getAiLogs());
    });
  }, []);

  function saveBudget() {
    const n = parseFloat(budgetText);
    const clean = isNaN(n) || n < 0 ? 0 : n;
    setBudget(clean);
    setEditingBudget(false);
    showDialog({
      title: 'Saved',
      message: clean > 0 ? `Budget set to ${symbol}${clean}.` : 'Budget cleared.',
    });
  }

  async function chooseAskHealth(on: boolean) {
    setAskHealth(on);
    try {
      await setHealthSetting(await getHealthDb(), 'ask_include_health', on ? 'true' : 'false');
    } catch {
      setAskHealth(!on);
    }
  }

  async function testAi() {
    setTestingAi(true);
    try {
      const res = await testAiConnection();
      showDialog({ title: res.ok ? 'AI connected' : 'AI test failed', message: res.message });
    } catch (e) {
      showDialog({ title: 'AI test failed', message: String(e instanceof Error ? e.message : e) });
    } finally {
      setTestingAi(false);
    }
  }

  const voiceLabel =
    voice === null ? "Phone's own" : VOICE_LANGUAGES.find((o) => o.value === voice)?.label ?? voice;
  const chevron = (open: boolean) => (
    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.faint} />
  );

  return (
    <Screen>
      <TopBar title="Settings" onBack={() => router.back()} />
      <KeyboardLift style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingTop: 0, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* The one place everything is backed up and restored. */}
          <GroupLabel>Backup</GroupLabel>
          <ListCard>
            <ListRow
              icon="cloud-done-outline"
              iconColor={c.accent}
              label="Backup & restore"
              sub={backupLine}
              onPress={() => router.push('/account')}
              last
            />
          </ListCard>

          <GroupLabel>Appearance</GroupLabel>
          <Card style={{ padding: 10 }}>
            <Segmented options={MODES} value={mode} onChange={setMode} />
          </Card>

          <GroupLabel>Voice & language</GroupLabel>
          <ListCard>
            {/* What the recognizer listens for. Malayalam spoken into the English
                recognizer comes back in English letters, which the app reads. */}
            <ListRow
              icon="mic-outline"
              label="Language you speak"
              value={voiceLabel}
              onPress={() => setChoosingVoice((v) => !v)}
              chevron={false}
              right={chevron(choosingVoice)}
            />
            {choosingVoice ? (
              <View style={{ paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
                {[{ value: null, label: "Phone's own" }, ...VOICE_LANGUAGES].map((option) => {
                  const on = voice === option.value;
                  return (
                    <Pressable
                      key={option.label}
                      onPress={() => void chooseVoice(option.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => ({
                        minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10,
                        paddingLeft: 4, opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={on ? c.accent : c.faint}
                      />
                      <T size={15} weight={on ? '600' : '400'}>{option.label}</T>
                    </Pressable>
                  );
                })}
                <T size={13} sub style={{ marginTop: 4, lineHeight: 18 }}>
                  {voice === null
                    ? 'Follows your phone. Malayalam spoken to it comes back in English letters.'
                    : VOICE_LANGUAGES.find((o) => o.value === voice)?.hint}
                </T>
              </View>
            ) : null}
            <ListRow
              icon="text-outline"
              label="Save titles in"
              last
              right={
                <Segmented
                  options={TITLE_OPTIONS}
                  value={titles}
                  onChange={(v) => void chooseTitles(v)}
                  style={{ width: 196 }}
                />
              }
            />
          </ListCard>
          <T size={13} sub style={{ marginTop: 6, lineHeight: 18 }}>
            Your note is always kept word for word, whichever you pick. Names are never translated.
          </T>

          <GroupLabel>Money</GroupLabel>
          <ListCard>
            <ListRow
              icon="speedometer-outline"
              label="Monthly budget"
              value={budget > 0 ? fmtMoney(budget, symbol) : 'Not set'}
              onPress={() => setEditingBudget((v) => !v)}
              chevron={false}
              right={chevron(editingBudget)}
            />
            {editingBudget ? (
              <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <T size={13} sub style={{ marginBottom: 10, lineHeight: 18 }}>
                  Sets the progress bar on Money. Leave empty for no budget.
                </T>
                <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                  <Field
                    value={budgetText}
                    onChangeText={setBudgetText}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    autoFocus
                    containerStyle={{ flex: 1, marginBottom: 0 }}
                  />
                  <Button title="Save" onPress={saveBudget} />
                </Row>
              </View>
            ) : null}
            <ListRow
              icon="cash-outline"
              label="Currency"
              last
              right={
                <Segmented
                  options={SYMBOL_OPTIONS}
                  value={(SYMBOLS as readonly string[]).includes(symbol) ? (symbol as (typeof SYMBOLS)[number]) : '₹'}
                  onChange={(s) => setSymbol(s)}
                  style={{ width: 168 }}
                />
              }
            />
          </ListCard>

          <GroupLabel>Health</GroupLabel>
          <ListCard>
            <ListRow
              icon="medkit-outline"
              label="Health settings"
              sub="Family profiles, PIN lock, reminders"
              onPress={() => router.push('/carevault/settings' as never)}
            />
            <ListRow
              icon="sparkles-outline"
              label="Use health records in Ask"
              sub="Visits, medicines and labs can answer your questions"
              last
              right={
                <Switch
                  accessibilityLabel="Use health records in Ask"
                  value={askHealth === true}
                  disabled={askHealth === null}
                  onValueChange={(v) => void chooseAskHealth(v)}
                  trackColor={{ true: c.accent }}
                />
              }
            />
          </ListCard>

          <GroupLabel>Ask & AI</GroupLabel>
          <ListCard>
            <ListRow
              icon="documents-outline"
              label="Data sources"
              value="Docs · Sites · Telegram"
              onPress={() => router.push('/data-sources' as any)}
            />
            <ListRow
              icon="paper-plane-outline"
              label="Telegram auto-update"
              value={telegramInterval > 0 ? `Every ${telegramInterval} min` : 'Off'}
              onPress={() => router.push('/data-sources' as any)}
            />
            <ListRow
              icon="chatbubbles-outline"
              label="Ask model"
              value={AI_MODELS.find((m) => m.value === selectedAskModel)?.label ?? selectedAskModel}
              onPress={() => setChoosingModel((v) => !v)}
              chevron={false}
              right={chevron(choosingModel)}
            />
            {choosingModel ? (
              <View style={{ paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
                {AI_MODELS.map((opt) => {
                  const on = selectedAskModel === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => void chooseAskModel(opt.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => ({
                        paddingVertical: 10,
                        paddingHorizontal: 4,
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        gap: 12,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={20}
                        color={on ? c.accent : c.faint}
                        style={{ marginTop: 2 }}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                          <T size={15} weight={on ? '700' : '500'} style={{ color: on ? c.accent : c.text }}>
                            {opt.label}
                          </T>
                          <T size={12} weight="600" style={{ color: on ? c.good : c.sub }}>
                            {opt.speed}
                          </T>
                        </Row>
                        <T size={13} sub style={{ lineHeight: 18 }}>{opt.desc}</T>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <ListRow
              icon="key-outline"
              label="Groq API key"
              value={groqKey ? 'Set' : 'Not set'}
              onPress={() => setEditingGroqKey((v) => !v)}
              chevron={false}
              right={chevron(editingGroqKey)}
            />
            {editingGroqKey ? (
              <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <T size={13} sub style={{ marginBottom: 10, lineHeight: 18 }}>
                  Enables ultra-fast Llama 3.3 70B & 8B (~1s response time). Get a free key at console.groq.com/keys.
                </T>
                <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                  <Field
                    value={groqKeyText}
                    onChangeText={setGroqKeyText}
                    placeholder="gsk_..."
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    containerStyle={{ flex: 1, marginBottom: 0 }}
                  />
                  <Button title="Save" onPress={() => void saveGroqKey()} />
                </Row>
              </View>
            ) : null}
            <ListRow
              icon="flash-outline"
              label="Gemini API"
              right={
                <Row style={{ gap: 6 }}>
                  <Ionicons
                    name={hasKey ? 'checkmark-circle' : 'alert-circle'}
                    size={16}
                    color={hasKey ? c.good : c.danger}
                  />
                  <T size={15} weight="600" style={{ color: hasKey ? c.good : c.danger }}>
                    {hasKey ? 'Ready' : 'Missing key'}
                  </T>
                </Row>
              }
            />
            <ListRow
              icon="pulse-outline"
              label={testingAi ? 'Testing…' : 'Test AI connection'}
              onPress={testingAi ? undefined : () => void testAi()}
              last
            />
          </ListCard>

          <GroupLabel>App</GroupLabel>
          <ListCard>
            {info.channel && info.channel !== 'n/a' ? (
              <ListRow icon="git-branch-outline" label="Update channel" value={info.channel} />
            ) : null}
            <ListRow
              icon="cloud-download-outline"
              label="Check for updates"
              onPress={() => void checkForOtaUpdate()}
            />
            <ListRow icon="sparkles-outline" label="What's new" onPress={() => router.push('/expense/whats-new')} />
            <ListRow
              icon="information-circle-outline"
              label="Version"
              right={<T size={15} sub tabular>{APP_VERSION} · build {APP_BUILD}</T>}
              last
            />
          </ListCard>

          <GroupLabel>Troubleshooting</GroupLabel>
          <ListCard>
            <ListRow icon="list-outline" label="Activity log" onPress={() => router.push('/logs')} />
            <ListRow
              icon="hardware-chip-outline"
              label="AI log"
              value={aiLogs.length > 0 ? String(aiLogs.length) : 'Empty'}
              sub={`Extract model: ${EXTRACT_MODEL}`}
              onPress={() => setShowAiLog((v) => !v)}
              chevron={false}
              right={chevron(showAiLog)}
              last={aiLogs.length === 0 || !showAiLog}
            />
            {showAiLog && aiLogs.length > 0 ? (
              <ListRow icon="trash-outline" label="Clear AI log" onPress={() => clearAiLogs()} chevron={false} last />
            ) : null}
          </ListCard>
          {showAiLog ? (
            <View style={{ marginTop: 10 }}>
            {aiLogs.length === 0 ? (
              <T size={13} sub style={{ lineHeight: 18 }}>
                No AI activity logged yet. Type an expense title to trigger auto-categorisation.
              </T>
            ) : (
              <View style={{ gap: 8 }}>
                {aiLogs.slice(0, 10).map((log) => {
                  const isErr = log.status === 'error';
                  return (
                    <Card
                      key={log.id}
                      style={{
                        padding: 12,
                        gap: 2,
                        borderColor: isErr ? c.danger : c.line,
                        backgroundColor: isErr ? `${c.danger}14` : c.card,
                      }}
                    >
                      <Row style={{ justifyContent: 'space-between', marginBottom: 2 }}>
                        <Row style={{ gap: 6 }}>
                          <Ionicons
                            name={isErr ? 'close-circle' : 'checkmark-circle'}
                            size={16}
                            color={isErr ? c.danger : c.good}
                          />
                          <T size={14} weight="600" style={{ color: isErr ? c.danger : c.good }}>
                            {isErr ? 'Failed' : 'Suggested'}
                          </T>
                        </Row>
                        <T size={12} sub tabular>{log.timestamp}</T>
                      </Row>
                      {log.title ? <T size={14}>Query: &quot;{log.title}&quot;</T> : null}
                      {log.result ? (
                        <T size={14} weight="600" style={{ color: c.good }}>Category: {log.result}</T>
                      ) : null}
                      {log.error ? (
                        <T size={13} style={{ color: c.danger, lineHeight: 18 }}>Issue: {log.error}</T>
                      ) : null}
                    </Card>
                  );
                })}
              </View>
            )}
            </View>
          ) : null}

          <T size={13} sub style={{ marginTop: 24, textAlign: 'center', lineHeight: 18 }}>
            One app and one backup — notes, money and health records together.
          </T>
        </ScrollView>
      </KeyboardLift>
    </Screen>
  );
}
