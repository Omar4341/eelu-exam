import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const NEUTRAL_FORGOT_PASSWORD_MESSAGE =
  'إذا كان هذا البريد الإلكتروني مسجلاً لدينا، فستصلك رسالة تحتوي على رابط ورمز إعادة تعيين كلمة السر خلال دقائق.';

export const MIN_PASSWORD_LENGTH = 8;

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  error?: string;
  code?: string;
}

export interface MfaFactorSummary {
  id: string;
  friendlyName?: string;
  status: string;
}

export interface MfaStatus {
  currentLevel: 'aal1' | 'aal2' | null;
  nextLevel: 'aal1' | 'aal2' | null;
  verifiedTotpFactors: MfaFactorSummary[];
}

export interface TotpEnrollmentData {
  factorId: string;
  qrCode: string;
  secret: string;
}

export interface PasswordResetDeps {
  verifyOtp: (
    params:
      | { token_hash: string; type: 'recovery' }
      | { email: string; token: string; type: 'recovery' }
  ) => Promise<{ error: { message?: string } | null }>;
  updatePassword: (password: string) => Promise<{ error: { message?: string } | null }>;
  signOutOthers: () => Promise<void>;
  notifyPasswordChanged: () => Promise<void>;
}

/**
 * Core scanner-safe password reset executor (purely testable with injected deps).
 * Consumes single-use token_hash or 6-digit code ONLY on explicit user submit,
 * sets the new password, signs out all other sessions, and triggers the security alert email.
 */
export async function executePasswordReset(
  input:
    | { mode: 'token_hash'; tokenHash: string; newPassword: string }
    | { mode: 'otp_code'; email: string; otpCode: string; newPassword: string },
  deps: PasswordResetDeps
): Promise<AuthActionResult> {
  if (input.newPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      code: 'WEAK_PASSWORD',
      error: `كلمة السر الجديدة يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
    };
  }

  const verifyParams =
    input.mode === 'token_hash'
      ? ({ token_hash: input.tokenHash.trim(), type: 'recovery' } as const)
      : ({ email: input.email.trim().toLowerCase(), token: input.otpCode.trim(), type: 'recovery' } as const);

  const verified = await deps.verifyOtp(verifyParams);
  if (verified.error) {
    return {
      ok: false,
      code: 'TOKEN_INVALID_OR_EXPIRED',
      error: 'الرابط أو الرمز غير صالح أو منتهي الصلاحية أو تم استخدامه مسبقاً. يرجى طلب رابط جديد.',
    };
  }

  const updated = await deps.updatePassword(input.newPassword);
  if (updated.error) {
    return {
      ok: false,
      code: 'UPDATE_FAILED',
      error: 'تعذر تحديث كلمة السر. تأكد أن كلمة السر الجديدة مختلفة وقوية ثم حاول مجدداً.',
    };
  }

  await deps.signOutOthers();
  await deps.notifyPasswordChanged();

  return {
    ok: true,
    message: 'تم تعيين كلمة السر الجديدة بنجاح، وتم تسجيل خروج جميع الأجهزة الأخرى لحمايتك.',
  };
}

async function triggerPasswordChangedAlert(accessToken: string | undefined): Promise<void> {
  if (!accessToken) return;
  try {
    await fetch('/api/auth/password-changed-alert', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });
  } catch {
    // Best-effort notification; never block password update completion
  }
}

export const authService = {
  async signInWithGoogle(): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'تسجيل الدخول بـ Google يتطلب ربط Supabase.' };
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
    if (error) {
      return { ok: false, error: 'تعذر بدء تسجيل الدخول بحساب Google. حاول مرة أخرى.' };
    }
    return { ok: true };
  },

  async signInWithPassword(
    email: string,
    password: string,
    captchaToken?: string
  ): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
      options: captchaToken ? { captchaToken } : undefined,
    });
    if (error) {
      return { ok: false, error: 'البريد الإلكتروني أو كلمة السر غير صحيحة.' };
    }
    return { ok: true };
  },

  async signUpWithPassword(input: {
    email: string;
    password: string;
    fullName: string;
    academicYearId: number;
    captchaToken?: string;
  }): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    if (input.password.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `كلمة السر يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
      };
    }
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
        data: {
          full_name: input.fullName.trim(),
          academic_year_id: input.academicYearId,
        },
        ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
      },
    });
    if (error) {
      return {
        ok: false,
        error: 'تعذر إنشاء الحساب. تأكد من صحة البيانات أو جرّب تسجيل الدخول بـ Google.',
      };
    }
    const needsEmailConfirm = !data.session;
    return {
      ok: true,
      message: needsEmailConfirm
        ? 'تم إنشاء حسابك! يرجى مراجعة بريدك الإلكتروني لتأكيد الحساب قبل تسجيل الدخول.'
        : 'تم إنشاء حسابك وتسجيل الدخول بنجاح.',
    };
  },

  /**
   * "نسيت كلمة السر": calls Worker endpoint (rate-limited + Turnstile),
   * ALWAYS returning the exact same neutral message whether the email exists or not.
   */
  async requestPasswordReset(email: string, turnstileToken?: string): Promise<AuthActionResult> {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح.' };
    }

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalized, turnstileToken }),
      });

      if (res.status === 429 || res.status === 400) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
        return {
          ok: false,
          code: data.code,
          error: data.error ?? 'يرجى الانتظار ثم إعادة المحاولة.',
        };
      }

      if (res.ok) {
        return { ok: true, message: NEUTRAL_FORGOT_PASSWORD_MESSAGE };
      }
    } catch {
      // Fallback below ONLY when local vite dev runs without Worker
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.auth.resetPasswordForEmail(normalized, {
          redirectTo: `${window.location.origin}/reset-password`,
          ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
        });
      } catch {
        // Swallow to guarantee identical neutral response
      }
    }

    return { ok: true, message: NEUTRAL_FORGOT_PASSWORD_MESSAGE };
  },

  async completePasswordReset(
    input:
      | { mode: 'token_hash'; tokenHash: string; newPassword: string }
      | { mode: 'otp_code'; email: string; otpCode: string; newPassword: string }
  ): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'إعادة تعيين كلمة السر تتطلب اتصال Supabase.' };
    }
    const client = supabase;
    return executePasswordReset(input, {
      verifyOtp: async (params) => client.auth.verifyOtp(params),
      updatePassword: async (password) => client.auth.updateUser({ password }),
      signOutOthers: async () => {
        await client.auth.signOut({ scope: 'others' });
      },
      notifyPasswordChanged: async () => {
        const { data } = await client.auth.getSession();
        await triggerPasswordChangedAlert(data.session?.access_token);
      },
    });
  },

  /**
   * Sends a built-in Supabase reauthentication code (for Google/SSO users who don't have a current password).
   */
  async requestReauthenticationCode(): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    const { error } = await supabase.auth.reauthenticate();
    if (error) {
      return { ok: false, error: 'تعذر إرسال رمز تأكيد الهوية. حاول بعد قليل.' };
    }
    return {
      ok: true,
      message: 'تم إرسال رمز تأكيد الهوية إلى بريدك الإلكتروني المسجّل.',
    };
  },

  /**
   * Logged-in password change: confirms identity first (current password OR reauth nonce),
   * updates password via Supabase Auth, signs out other devices, and emails security alert.
   */
  async changeOwnPassword(input: {
    email: string;
    currentPassword?: string;
    reauthNonce?: string;
    newPassword: string;
  }): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'تغيير كلمة السر متاح بعد ربط Supabase.' };
    }
    if (input.newPassword.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false,
        error: `كلمة السر الجديدة يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
      };
    }

    if (input.currentPassword) {
      const check = await supabase.auth.signInWithPassword({
        email: input.email.trim().toLowerCase(),
        password: input.currentPassword,
      });
      if (check.error) {
        return { ok: false, error: 'كلمة السر الحالية غير صحيحة.' };
      }
    } else if (!input.reauthNonce?.trim()) {
      return {
        ok: false,
        error: 'يرجى تأكيد هويتك بكلمة السر الحالية أو رمز التأكيد المرسل لبريدك.',
      };
    }

    const { error } = await supabase.auth.updateUser({
      password: input.newPassword,
      ...(input.reauthNonce?.trim() ? { nonce: input.reauthNonce.trim() } : {}),
    });

    if (error) {
      const msg = (error.message ?? '').toLowerCase();
      if (msg.includes('reauth')) {
        return {
          ok: false,
          code: 'REAUTH_REQUIRED',
          error:
            'يتطلب الخادم تأكيد هويتك برمز عبر البريد الإلكتروني قبل تغيير كلمة السر (لأن جلستك أقدم من 24 ساعة). اختر «برمز تأكيد عبر الإيميل» ثم اضغط «إرسال رمز لبريدي».',
        };
      }
      return {
        ok: false,
        error: 'تعذر تغيير كلمة السر. تأكد من صحة رمز التأكيد وأن كلمة السر الجديدة قوية.',
      };
    }

    await supabase.auth.signOut({ scope: 'others' });
    const { data } = await supabase.auth.getSession();
    await triggerPasswordChangedAlert(data.session?.access_token);

    return {
      ok: true,
      message: 'تم تغيير كلمة السر بنجاح، وتم تسجيل خروج جميع الأجهزة الأخرى وإرسال إشعار لبريدك.',
    };
  },

  async getMfaStatus(): Promise<MfaStatus> {
    if (!isSupabaseConfigured || !supabase) {
      return { currentLevel: null, nextLevel: null, verifiedTotpFactors: [] };
    }
    const [aalRes, factorsRes] = await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ]);
    const verifiedTotpFactors: MfaFactorSummary[] = (factorsRes.data?.totp ?? [])
      .filter((f) => f.status === 'verified')
      .map((f) => ({
        id: f.id,
        friendlyName: f.friendly_name,
        status: f.status,
      }));
    return {
      currentLevel: (aalRes.data?.currentLevel as 'aal1' | 'aal2' | null) ?? null,
      nextLevel: (aalRes.data?.nextLevel as 'aal1' | 'aal2' | null) ?? null,
      verifiedTotpFactors,
    };
  },

  async enrollAdminTotp(
    friendlyName = 'Etqan Admin Authenticator'
  ): Promise<{ ok: true; data: TotpEnrollmentData } | { ok: false; error: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    const cleanName = friendlyName.trim().slice(0, 60) || 'Etqan Admin Authenticator';
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: cleanName,
    });
    if (error || !data) {
      return { ok: false, error: 'تعذر إنشاء مفتاح التحقق بخطوتين.' };
    }
    return {
      ok: true,
      data: {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      },
    };
  },

  async unenrollAdminTotp(factorId: string): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    const status = await authService.getMfaStatus();
    if (status.verifiedTotpFactors.length <= 1) {
      return {
        ok: false,
        error: 'لا يمكن حذف آخر عامل تحقق (MFA) لحساب الأدمن. أضف عاملاً احتياطياً أولاً.',
      };
    }
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      return { ok: false, error: 'تعذر حذف عامل التحقق. تأكد أن جلستك موثقة (AAL2).' };
    }
    return { ok: true, message: 'تم حذف عامل التحقق بنجاح.' };
  },

  async verifyAdminTotp(factorId: string, code: string): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase غير مربوط حالياً.' };
    }
    const cleanCode = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      return { ok: false, error: 'يرجى إدخال رمز مكون من 6 أرقام من تطبيق المصادقة.' };
    }
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: cleanCode,
    });
    if (error) {
      return { ok: false, error: 'الرمز غير صحيح أو منتهي الصلاحية. حاول مرة أخرى.' };
    }
    return { ok: true, message: 'تم تفعيل وتأكيد التحقق بخطوتين (MFA) بنجاح.' };
  },

  /**
   * Admin-only button: asks the Worker to send a reset link to the user's registered email.
   * Never exposes/sets/accepts passwords or target emails from the client.
   */
  async adminSendPasswordReset(targetUserId: string): Promise<AuthActionResult> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        ok: false,
        error: 'إرسال رابط إعادة تعيين كلمة السر يعمل بعد ربط Supabase والـ Worker على Staging.',
      };
    }
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      return { ok: false, error: 'يرجى تسجيل الدخول مجدداً.' };
    }

    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(targetUserId)}/send-password-reset`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        code?: string;
      };
      if (!res.ok || !payload.ok) {
        return {
          ok: false,
          code: payload.code,
          error: payload.error ?? 'تعذر إرسال رابط إعادة تعيين كلمة السر.',
        };
      }
      return {
        ok: true,
        message: payload.message ?? 'تم إرسال رابط إعادة تعيين كلمة السر إلى بريد المستخدم المسجّل.',
      };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخادم المصادقة. تأكد من تشغيل الـ Worker.' };
    }
  },
};
