import { Sparkles, FileSearch } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@cv/components/ui/Text';

import { Button } from '@cv/components/ui';
import { useDb } from '@cv/db/DbProvider';
import { confirmAsync } from '@cv/lib/confirm';
import { toast } from '@cv/store/toast';

import {
  canReadWithAi,
  fetchMedicinesOnDevice,
  fetchMedicinesWithAi,
} from '../../../medicines/fetchFromVisit';
import { rescheduleDoseNotifications } from '../../../medicines/doseNotifications';
import { checkDraft, type MedicineDraft } from '../../../medicines/model';
import { insertMedicineDrafts } from '../../../medicines/queries';
import { reindexVisit } from '../../../search/indexer';
import type { Suggestion } from '../../../ocr/aiTicket';
import { MedicineRows } from '../MedicineRows';

interface Props {
  visitId: string;
  profileId: string;
  /** Names already saved for this visit, so nothing is added twice. */
  existing: string[];
  /** Called after medicines were saved. */
  onSaved: () => void;
}

/** "Fetch medicines from the papers" for a visit that is already saved. */
export function FetchMedicines({ visitId, profileId, existing, onSaved }: Props) {
  const db = useDb();
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<MedicineDraft[] | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  const run = async (mode: 'phone' | 'ai') => {
    if (busy) return;
    setBusy(true);
    try {
      let found: MedicineDraft[] = [];
      let sugg: Suggestion[] = [];
      if (mode === 'phone') {
        found = await fetchMedicinesOnDevice(db, visitId, existing);
        if (found.length === 0 && canReadWithAi()) {
          const ok = await confirmAsync(
            'No medicines found on the phone',
            'Handwriting is hard for the on-phone reader. Read the paper with AI? This sends one photo of it to Google Gemini.',
            'Read with AI',
          );
          if (!ok) return;
          mode = 'ai';
        }
      }
      if (mode === 'ai') {
        if (found.length === 0) {
          const ok = await confirmAsync(
            'Read the paper with AI?',
            'This sends one photo of the prescription to Google Gemini. It reads what is written; please check every medicine against the paper.',
            'Read with AI',
          );
          if (!ok) return;
          const ai = await fetchMedicinesWithAi(db, visitId, existing);
          found = ai.drafts;
          sugg = ai.suggestions;
        }
      }
      if (found.length === 0 && sugg.length === 0) {
        toast.info('No medicines found on this visit’s papers. You can add them by hand.');
        return;
      }
      setSuggestions(sugg);
      setDrafts(found);
    } catch {
      toast.error('Could not read the papers. Check the internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!drafts || busy) return;
    const bad = drafts.map((d) => ({ d, e: checkDraft(d).errors[0] })).find((x) => x.e);
    if (bad) {
      toast.error(`${bad.d.name || 'Medicine'}: ${bad.e}`);
      return;
    }
    setBusy(true);
    try {
      await db.transaction(async (tx) => {
        await insertMedicineDrafts(tx, drafts, { profileId, visitId, documentId: null });
        await reindexVisit(tx, visitId);
      });
      await rescheduleDoseNotifications(db);
      toast.success(drafts.length === 1 ? 'Medicine added' : `${drafts.length} medicines added`);
      setDrafts(null);
      setSuggestions([]);
      onSaved();
    } catch {
      toast.error('Could not save the medicines. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (drafts) {
    return (
      <View className="gap-3">
        <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">
          Found on the papers
        </Text>
        <MedicineRows value={drafts} onChange={setDrafts} suggestions={suggestions} />
        <Button
          title="Save these medicines"
          fullWidth
          loading={busy}
          disabled={drafts.length === 0}
          onPress={() => void save()}
        />
        <Button
          title="Discard"
          variant="ghost"
          fullWidth
          disabled={busy}
          onPress={() => {
            setDrafts(null);
            setSuggestions([]);
          }}
        />
      </View>
    );
  }

  return (
    <View className="gap-2">
      <Button
        title="Fetch medicines from the papers"
        icon={FileSearch}
        variant="secondary"
        fullWidth
        loading={busy}
        onPress={() => void run('phone')}
      />
      {canReadWithAi() ? (
        <Button
          title="Check the prescription with AI"
          icon={Sparkles}
          variant="secondary"
          fullWidth
          disabled={busy}
          onPress={() => void run('ai')}
        />
      ) : null}
    </View>
  );
}
