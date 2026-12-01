import type * as SQLite from 'expo-sqlite';
import { getDb, uuid } from './db';
import { matchShopRule, type ShopRule } from './shopRulesLogic';

export type { ShopRule } from './shopRulesLogic';

/** Kept on this phone only, like the shop field itself. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS shop_rules (
    id TEXT PRIMARY KEY NOT NULL,
    match_text TEXT NOT NULL,
    shop TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`;

async function ready(): Promise<SQLite.SQLiteDatabase> {
  const db = await getDb();
  await db.execAsync(SCHEMA);
  return db;
}

export async function listShopRules(): Promise<ShopRule[]> {
  const db = await ready();
  return db.getAllAsync<ShopRule>('SELECT * FROM shop_rules ORDER BY LOWER(shop), LOWER(match_text)');
}

/** Add a rule, or change the shop of one that already has this text. */
export async function saveShopRule(input: { id?: string | null; matchText: string; shop: string }): Promise<string | null> {
  const text = input.matchText.replace(/\s+/g, ' ').trim();
  const shop = input.shop.trim();
  if (!text || !shop) return null;
  const db = await ready();
  if (input.id) {
    await db.runAsync('UPDATE shop_rules SET match_text = ?, shop = ? WHERE id = ?', text, shop, input.id);
    return input.id;
  }
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM shop_rules WHERE LOWER(match_text) = LOWER(?)', text);
  if (existing) {
    await db.runAsync('UPDATE shop_rules SET shop = ? WHERE id = ?', shop, existing.id);
    return existing.id;
  }
  const id = uuid();
  await db.runAsync('INSERT INTO shop_rules (id, match_text, shop, created_at) VALUES (?, ?, ?, ?)', id, text, shop, new Date().toISOString());
  return id;
}

export async function deleteShopRule(id: string): Promise<void> {
  const db = await ready();
  await db.runAsync('DELETE FROM shop_rules WHERE id = ?', id);
}

/** The rule for this note, if any — what the expense form uses as you type. */
export async function findShopRule(note: string, notes?: string): Promise<ShopRule | null> {
  return matchShopRule(await listShopRules(), note, notes);
}
