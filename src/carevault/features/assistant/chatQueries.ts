import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import {
  chatMessages,
  chatThreads,
  type ChatMessage,
  type ChatRole,
  type ChatThread,
} from '@cv/db/schema';
import { newId, nowIso } from '@cv/lib/ids';

import type { Citation } from './citations';

export async function createThread(db: Db, profileId: string, title: string): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.insert(chatThreads).values({
    id,
    createdAt: now,
    updatedAt: now,
    profileId,
    title: title.slice(0, 80) || 'New chat',
    lastMessageAt: now,
  });
  return id;
}

export async function listThreads(db: Db, profileId: string): Promise<ChatThread[]> {
  return db
    .select()
    .from(chatThreads)
    .where(and(eq(chatThreads.profileId, profileId), isNull(chatThreads.deletedAt)))
    .orderBy(desc(chatThreads.pinned), desc(chatThreads.lastMessageAt));
}

export async function getThread(db: Db, id: string): Promise<ChatThread | null> {
  return (await db.select().from(chatThreads).where(eq(chatThreads.id, id)).get()) ?? null;
}

export async function listMessages(db: Db, threadId: string): Promise<ChatMessage[]> {
  return db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.threadId, threadId), isNull(chatMessages.deletedAt)))
    .orderBy(asc(chatMessages.createdAt));
}

export async function addMessage(
  db: Db,
  threadId: string,
  m: {
    role: ChatRole;
    content: string;
    citations?: Citation[];
    toolName?: string;
    toolArgs?: unknown;
    toolResult?: unknown;
    model?: string | null;
    tokensIn?: number;
    tokensOut?: number;
    error?: string | null;
  },
): Promise<string> {
  const id = newId();
  const now = nowIso();
  await db.insert(chatMessages).values({
    id,
    createdAt: now,
    updatedAt: now,
    threadId,
    role: m.role,
    content: m.content,
    citationsJson: m.citations ? JSON.stringify(m.citations) : null,
    toolName: m.toolName ?? null,
    toolArgsJson: m.toolArgs === undefined ? null : JSON.stringify(m.toolArgs),
    toolResultJson: m.toolResult === undefined ? null : JSON.stringify(m.toolResult),
    model: m.model ?? null,
    tokensIn: m.tokensIn ?? null,
    tokensOut: m.tokensOut ?? null,
    error: m.error ?? null,
  });
  await db
    .update(chatThreads)
    .set({ lastMessageAt: now, updatedAt: now })
    .where(eq(chatThreads.id, threadId));
  return id;
}

export async function setFeedback(
  db: Db,
  messageId: string,
  feedback: 'up' | 'down' | null,
): Promise<void> {
  await db
    .update(chatMessages)
    .set({ feedback, updatedAt: nowIso() })
    .where(eq(chatMessages.id, messageId));
}

export async function deleteThread(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db
    .update(chatThreads)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(chatThreads.id, id));
}

export async function setPinned(db: Db, id: string, pinned: boolean): Promise<void> {
  await db.update(chatThreads).set({ pinned, updatedAt: nowIso() }).where(eq(chatThreads.id, id));
}

export async function renameThread(db: Db, id: string, title: string): Promise<void> {
  await db
    .update(chatThreads)
    .set({ title: title.slice(0, 80), updatedAt: nowIso() })
    .where(eq(chatThreads.id, id));
}
