import { useState } from 'react';
import { Text } from '@cv/components/ui/Text';

import { paiseToInputText, parseRupeesToPaise } from '@cv/lib/money';
import { strings } from '@cv/lib/strings';

import { Input, type InputProps } from './Input';

interface AmountInputProps extends Omit<InputProps, 'value' | 'onChangeText' | 'prefix'> {
  /** Amount in integer paise, or null when empty. */
  valuePaise: number | null;
  onChangePaise: (paise: number | null) => void;
}

/** Rupee amount field. Keeps raw text while typing; emits integer paise (never floats). */
export function AmountInput({ valuePaise, onChangePaise, error, ...rest }: AmountInputProps) {
  const [text, setText] = useState(paiseToInputText(valuePaise));
  const [invalid, setInvalid] = useState(false);
  const [lastEmitted, setLastEmitted] = useState<number | null>(valuePaise);

  // Parent changed the value (OCR prefill, form reset): adopt it. Our own emits are skipped.
  if (valuePaise !== lastEmitted) {
    setLastEmitted(valuePaise);
    setText(paiseToInputText(valuePaise));
    setInvalid(false);
  }

  const handleChange = (next: string) => {
    const cleaned = next.replace(/[^\d.]/g, '');
    setText(cleaned);
    if (cleaned === '') {
      setInvalid(false);
      setLastEmitted(null);
      onChangePaise(null);
      return;
    }
    const paise = parseRupeesToPaise(cleaned);
    setInvalid(paise === null);
    if (paise !== null) {
      setLastEmitted(paise);
      onChangePaise(paise);
    }
  };

  return (
    <Input
      keyboardType="decimal-pad"
      inputMode="decimal"
      placeholder="0"
      prefix={<Text className="mr-1 text-base text-neutral-500">{strings.common.rupeeSymbol}</Text>}
      value={text}
      onChangeText={handleChange}
      error={error ?? (invalid ? strings.errors.invalidAmount : undefined)}
      {...rest}
    />
  );
}
