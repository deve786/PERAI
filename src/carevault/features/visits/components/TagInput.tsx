import { useState } from 'react';
import { View } from 'react-native';

import { Chip, Input } from '@cv/components/ui';
import { useDbQuery } from '@cv/db/useDbQuery';

import { listTagNames } from '../saveVisit';

interface Props {
  value: string[];
  onChange: (tags: string[]) => void;
}

/** Create-on-type tag chips: type and press enter/comma; tap a chip to remove it. */
export function TagInput({ value, onChange }: Props) {
  const [text, setText] = useState('');
  const known = useDbQuery((db) => listTagNames(db), []);
  const has = (name: string) => value.some((t) => t.toLowerCase() === name.toLowerCase());

  const commit = (raw: string) => {
    const name = raw.trim().replace(/,$/, '').trim();
    setText('');
    if (name && !has(name)) onChange([...value, name]);
  };

  const suggestions = (known.data ?? []).filter((t) => !has(t)).slice(0, 8);

  return (
    <View className="gap-2">
      <Input
        placeholder="Add a tag (e.g. fever, knee)"
        value={text}
        onChangeText={(t) => (t.endsWith(',') ? commit(t) : setText(t))}
        onSubmitEditing={() => commit(text)}
        returnKeyType="done"
        blurOnSubmit={false}
        autoCapitalize="none"
      />
      {value.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {value.map((t) => (
            <Chip
              key={t}
              label={`${t}  ×`}
              accessibilityLabel={`Remove tag ${t}`}
              selected
              onPress={() => onChange(value.filter((x) => x !== t))}
            />
          ))}
        </View>
      ) : null}
      {suggestions.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {suggestions.map((t) => (
            <Chip key={t} label={t} small onPress={() => onChange([...value, t])} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
