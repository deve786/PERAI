// Supabase Edge Function: hands out short-lived signed URLs for client-side-encrypted backup objects.
// It never receives backup contents, only object names (hashes) and sizes. Nothing is logged but metadata.
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { cloudRequestSchema, MAX_BACKUP_BYTES } from './shared/cloud-protocol.ts';

const BUCKET = 'cloud-backups';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData } = await userClient.auth.getUser();
  const user = userData.user;
  if (!user?.id) return json(401, { error: 'unauthorized' });
  // Backups belong to an email account; the anonymous sessions used for smart reading cannot use them.
  if (user.is_anonymous) return json(403, { error: 'account_required' });
  const folder = user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const parsed = cloudRequestSchema.safeParse(body);
  if (!parsed.success) return json(400, { error: 'invalid_request' });
  const r = parsed.data;
  const storage = createClient(url, serviceKey).storage.from(BUCKET);

  /** All objects of this backup with sizes (folder "f/" is listed separately). */
  const listAll = async () => {
    const out: { name: string; size: number; updated_at: string | null }[] = [];
    for (const prefix of [folder, `${folder}/f`]) {
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await storage.list(prefix, { limit: 1000, offset });
        if (error) throw error;
        for (const o of data ?? []) {
          if (o.id === null) continue; // a folder
          const rel = prefix === folder ? o.name : `f/${o.name}`;
          out.push({
            name: rel,
            size: Number((o.metadata as { size?: number } | null)?.size ?? 0),
            updated_at: o.updated_at ?? null,
          });
        }
        if ((data?.length ?? 0) < 1000) break;
      }
    }
    return out;
  };

  try {
    if (r.action === 'list') return json(200, { objects: await listAll() });

    if (r.action === 'sign_put') {
      if (r.total_bytes > MAX_BACKUP_BYTES)
        return json(413, { error: 'backup_too_large', limit_bytes: MAX_BACKUP_BYTES });
      const urls: Record<string, { token: string; path: string }> = {};
      for (const name of r.names) {
        const { data, error } = await storage.createSignedUploadUrl(`${folder}/${name}`, {
          upsert: true,
        });
        if (error || !data) throw error ?? new Error('sign_failed');
        urls[name] = { token: data.token, path: data.path };
      }
      return json(200, { urls });
    }

    if (r.action === 'sign_get') {
      const urls: Record<string, string> = {};
      for (const name of r.names) {
        const { data, error } = await storage.createSignedUrl(`${folder}/${name}`, 900);
        if (error || !data) return json(404, { error: 'not_found', name });
        urls[name] = data.signedUrl;
      }
      return json(200, { urls });
    }

    // delete_all
    const all = await listAll();
    const paths = all.map((o) => `${folder}/${o.name}`);
    for (let i = 0; i < paths.length; i += 100) await storage.remove(paths.slice(i, i + 100));
    return json(200, { deleted: paths.length });
  } catch (e) {
    console.log(
      JSON.stringify({
        fn: 'cloud-backup',
        action: r.action,
        error: e instanceof Error ? e.message.slice(0, 120) : 'error',
      }),
    );
    return json(502, { error: 'storage_error' });
  }
});
