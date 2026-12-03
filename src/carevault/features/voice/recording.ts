import { RecordingPresets, type RecordingOptions } from 'expo-audio';

/** 16 kHz mono AAC (m4a), small enough for 10-minute notes. */
export const VOICE_RECORDING: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: { ...RecordingPresets.HIGH_QUALITY.android, extension: '.m4a', sampleRate: 16000 },
  ios: { ...RecordingPresets.HIGH_QUALITY.ios, extension: '.m4a', sampleRate: 16000 },
};

export const MAX_SECONDS = 600;

export const clock = (sec: number): string =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Metering dBFS (-160…0) → 0…1 for the level bar. */
export const levelFrom = (db: number | undefined): number =>
  db === undefined ? 0 : Math.max(0, Math.min(1, (db + 60) / 60));
