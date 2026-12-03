# CareVault backend (kept from the standalone app)

These Supabase edge functions and migrations back CareVault's AI, transcription
and cloud-backup features. They deploy to CareVault's own Supabase project, not
PERAI's. In the merged app, point the client at that project with:

    EXPO_PUBLIC_CAREVAULT_SUPABASE_URL
    EXPO_PUBLIC_CAREVAULT_SUPABASE_ANON_KEY

`src/carevault/shared/` is the shared code `sync-shared.sh` copies into the
functions; update its source path there if you run it.
