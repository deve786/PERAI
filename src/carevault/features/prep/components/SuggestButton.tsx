import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';

import { Button } from '@cv/components/ui';

import { aiBackendConfigured } from '../../ai/config';

/** "Suggest questions (AI)" — shown only when the assistant is turned on. */
export function SuggestButton({ onSuggest }: { onSuggest: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (!aiBackendConfigured()) return null;
  return (
    <Button
      title="Suggest questions (AI)"
      icon={Sparkles}
      variant="secondary"
      loading={busy}
      onPress={async () => {
        setBusy(true);
        await onSuggest();
        setBusy(false);
      }}
    />
  );
}
