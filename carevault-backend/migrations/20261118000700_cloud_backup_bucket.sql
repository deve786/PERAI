-- Private bucket for client-side-encrypted backups. Objects live under <backup_id>/… where backup_id
-- is a SHA-256 of the user's recovery key, so a path cannot be guessed. Contents are AES-GCM encrypted
-- on the phone; the server never sees plaintext or file names.
insert into storage.buckets (id, name, public, file_size_limit)
values ('cloud-backups', 'cloud-backups', false, 104857600)
on conflict (id) do update set public = false, file_size_limit = 104857600;
-- No storage policies: only the Edge Function (service role) creates signed URLs.
