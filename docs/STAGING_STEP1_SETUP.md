# Step 1 Staging Setup Runbook — Auth, Roles, Passwords, Gmail SMTP & Admin MFA

> **Strict Security Rules:**
> - **NEVER** use wildcard `*.workers.dev` in Redirect URLs, CORS, CSP, or Turnstile. Use ONLY the exact full hostname of your staging Worker (e.g., `https://eelu-exams-staging.<your-subdomain>.workers.dev`).
> - `http://localhost:5173` is allowed on **Staging ONLY** — never add `localhost` to Production.
> - Never paste keys/passwords in chat or commit `.env` / `.dev.vars`.

---

## 1. Install Official CLIs & Sign In (Run Yourself)

```powershell
winget install GitHub.cli
pnpm add -D supabase wrangler
gh auth login
pnpm exec supabase login
pnpm exec wrangler login
```

---

## 2. Link & Push Migrations to Supabase **Staging**

```powershell
# Replace <STAGING_PROJECT_REF> with your staging project ref from Supabase Dashboard -> Project Settings
pnpm exec supabase link --project-ref <STAGING_PROJECT_REF>
pnpm exec supabase db push
```

Verify `0001_initial_schema.sql`, `0002_auth_roles_mfa_hardening.sql`, and `0003_rate_limit_buckets.sql` applied cleanly.

---

## 3. Configure Supabase Auth (Staging Dashboard)

1. **Authentication → URL Configuration:**
   - **Site URL:** `https://eelu-exams-staging.<your-subdomain>.workers.dev`
   - **Redirect URLs (EXACT hostnames only — NO wildcards!):**
     - `https://eelu-exams-staging.<your-subdomain>.workers.dev/`
     - `https://eelu-exams-staging.<your-subdomain>.workers.dev/reset-password`
     - `http://localhost:5173/` *(Staging ONLY)*
     - `http://localhost:5173/reset-password` *(Staging ONLY)*

2. **Authentication → Providers → Google (Main Login Option):**
   - Create OAuth 2.0 Web Client in Google Cloud Console.
   - Authorized redirect URI in Google Cloud: `https://<STAGING_PROJECT_REF>.supabase.co/auth/v1/callback`
   - Paste Client ID & Client Secret in Supabase Dashboard → Providers → Google.

3. **Authentication → Providers → Email & Password Security:**
   - Enable **Confirm email**, set minimum password length ≥ 8.
   - Enable **Secure password change** (*Require reauthentication when changing password*) AND **Require current password** (if available on your plan). Note: `Secure password change` treats sessions created within the last **24 hours** as recent.
   - Enable **TOTP MFA** under **Authentication → Multi-Factor** (and enroll a **2nd backup TOTP factor** on your admin account in `/account`).

4. **Authentication → Attack Protection & Rate Limits:**
   - Enable **Cloudflare Turnstile**, paste your Turnstile Secret Key (widget hostnames set ONLY to exact `eelu-exams-staging.<your-subdomain>.workers.dev` and `localhost` for Staging). This protects **direct browser calls using the `anon` key** (login, signup, direct `/recover`).
   - **Important:** Because Supabase Auth's `verifyCaptcha` middleware skips CAPTCHA when `service_role` is used (which our Worker uses for `Sb-Forwarded-For`), our Worker ALSO sets `TURNSTILE_SECRET_KEY` and verifies Turnstile **once** on `/api/auth/forgot-password` before calling `/auth/v1/recover` — so Turnstile is verified **once** on every path and never skipped!
   - Under **Authentication → Rate Limits**:
     - **Enable `IP Address Forwarding`** (CRITICAL! The Worker sends `Sb-Forwarded-For: <CF-Connecting-IP>` with `service_role` so Supabase rate-limits each student by their real IP instead of treating all users as one Worker IP).
     - Tighten limits (e.g. token sign-ins, signups, and password recoveries) to match `PLAN.md`.

5. **Authentication → SMTP Settings (Gmail SMTP + App Password):**
   - Enable Custom SMTP:
     - **Host:** `smtp.gmail.com`
     - **Port:** `465` (SSL)
     - **Username:** your Gmail address
     - **Password:** your 16-char Google App Password (requires 2FA on Gmail)
     - **Sender email:** same Gmail address
     - **Sender name:** `EELU EXAMS`

6. **Authentication → Email Templates (Scanner-Safe Arabic Reset Template):**
   - For **Reset Password**, use `{{ .TokenHash }}` pointing to `/reset-password` (NOT `{{ .ConfirmationURL }}`), PLUS include the 6-digit `{{ .Token }}` code so automated email link scanners can NEVER consume the single-use token:
     ```html
     <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; line-height: 1.8;">
       <h2>إعادة تعيين كلمة السر — EELU EXAMS</h2>
       <p>تلقينا طلباً لإعادة تعيين كلمة السر لحسابك.</p>
       <p>
         <a href="{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery"
            style="display:inline-block;padding:12px 20px;background:#0861C5;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">
           الانتقال لصفحة تعيين كلمة سر جديدة
         </a>
       </p>
       <p>أو أدخل رمز التحقق مباشرة في صفحة إعادة التعيين: <strong dir="ltr">{{ .Token }}</strong></p>
       <p style="color:#64748b;font-size:12px;">الرابط والرمز صالحان لمرة واحدة ولمدة قصيرة. إذا لم تطلب ذلك تجاهل هذه الرسالة.</p>
     </div>
     ```

---

## 4. Configure & Deploy Cloudflare Worker (Staging)

1. Update exact staging hostname in `wrangler.toml` under `[env.staging.vars]`:
   - `APP_ORIGIN = "https://eelu-exams-staging.<your-subdomain>.workers.dev"`
   - `SUPABASE_URL = "https://<STAGING_PROJECT_REF>.supabase.co"`
   - `ALLOW_LOCALHOST = "true"` *(Staging ONLY — always `"false"` in production!)*
2. Set Worker Secrets via CLI (you enter values directly in terminal):
   ```powershell
   pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY --env staging
   pnpm exec wrangler secret put TURNSTILE_SECRET_KEY --env staging
   pnpm exec wrangler secret put RATE_LIMIT_PEPPER --env staging
   pnpm exec wrangler secret put GMAIL_USER --env staging
   pnpm exec wrangler secret put GMAIL_APP_PASSWORD --env staging
   ```
3. To run the **Real Staging SQL/RLS Integration Tests** locally (refuses to run against production!):
   - Copy `.env.staging.test.example` → `.env.staging.test` (gitignored), fill in your **Staging** URL, anon key, and service role key.
   - Run:
     ```powershell
     pnpm test:staging
     ```
3. Create local `.env.local` (gitignored) with ONLY the 3 public `VITE_*` variables for building the staging bundle, then deploy:
   ```powershell
   pnpm build
   pnpm exec wrangler deploy --env staging
   ```

---

## 5. Safely Promote Your Account to the First Admin

1. Open your deployed Staging URL and sign in once with your Google account (or email/password).
2. In Supabase Dashboard → **Authentication → Users**, copy your User UID.
3. Run this single command in **Supabase SQL Editor**:
   ```sql
   update public.user_roles
   set role = 'admin', updated_at = now()
   where user_id = '<YOUR-USER-UUID>';
   ```
4. Refresh the app, open `/account` (or `/admin`), and complete **TOTP MFA setup** with Google Authenticator / Authy. Once verified (`aal2`), admin access unlocks automatically on the server.
