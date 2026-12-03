# CareVault backend (Supabase)

One Edge Function, `parse-document`, is the LLM proxy. The app never holds an API key.
It stores nothing: OCR text and images live in memory for the request only, and only metadata is logged.

## One-time setup

1. Create a project at https://supabase.com.
2. **Authentication → Providers → Anonymous sign-ins → Enable.**
3. Install the CLI and link the project:
   ```bash
   npm i -g supabase
   supabase login
   supabase link --project-ref <your-project-ref>
   ```
4. Create the rate-limit tables:
   ```bash
   supabase db push
   ```
5. Set the secrets (never commit these):
   ```bash
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase secrets set LLM_MODEL=claude-haiku-5-5   # optional, this is the default
   ```
6. Deploy (copies the shared schemas into the function first):
   ```bash
   ./supabase/sync-shared.sh && supabase functions deploy parse-document
   ```
7. Put the project URL and anon key in the app's EAS environment (`EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_ANON_KEY`) — Project Settings → API.

## Providers and models

The function supports Anthropic (Claude) and Google (Gemini). Set the secret for each provider you want to offer:

```bash
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase secrets set GEMINI_API_KEY=...          # Google AI Studio key
```

Users pick the provider and model in the app (Settings → Smart reading → Model). The server only accepts ids listed in
`shared/models.ts`; edit that list when providers add or retire models, then run `./supabase/sync-shared.sh` and redeploy.
A provider with no key is shown in the app as "Not set up on the server yet". `LLM_PROVIDER` / `LLM_MODEL` set the
server default for apps that do not choose.

Usage per provider and model (reads and tokens, no text) is kept in `usage_model` and shown in the app.

## Limits

50 parses per user per day, 10 per minute (`public.consume_quota`). Input: OCR text ≤ 20,000 characters,
image ≤ 2 MB. Model call timeout 25 s with one repair retry when the output does not match the schema.

## Swapping the model provider

`provider.ts` defines `LlmProvider`. Add another implementation (Gemini, OpenAI) that returns the tool-call
arguments and select it in `index.ts`; the schemas in `shared/schemas.ts` stay the same.
