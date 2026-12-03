import NetInfo from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useDb } from '@cv/db/DbProvider';
import { useAppStore } from '@cv/store/app';

import { processTranscriptions } from '../voice/transcriber';
import { processPendingJobs } from './processor';
import { useAiJobsPending } from './useAiJobsPending';

/** Mount once: keeps the AI job queue moving while the app is open and unlocked. */
export function AiJobRunner() {
  const db = useDb();
  const unlocked = useAppStore((s) => s.onboardingDone && !s.locked && !s.needsPin);
  const pending = useAiJobsPending();

  useEffect(() => {
    if (!unlocked) return;
    void processPendingJobs(db).then(() => processTranscriptions(db));
    const net = NetInfo.addEventListener((s) => {
      if (s.isConnected) void processPendingJobs(db).then(() => processTranscriptions(db));
    });
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void processPendingJobs(db).then(() => processTranscriptions(db));
    });
    // Backoff retries and newly queued jobs
    const timer = setInterval(() => void processPendingJobs(db), pending ? 20_000 : 120_000);
    return () => {
      net();
      app.remove();
      clearInterval(timer);
    };
  }, [db, unlocked, pending]);

  return null;
}
