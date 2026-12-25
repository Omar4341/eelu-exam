import {
  buildApiHeaders,
  extractBearerToken,
  getClientIp,
  getTrustedCloudflareIp,
  hashRateLimitKey,
  jsonResponse,
  normalizeExactOrigin,
  verifySupabaseActor,
  type RateLimiterStore,
  type VerifiedActor,
  type WorkerEnv,
} from './security';
import { checkSocBan, deriveDeviceLabel, ingestServerSocEvent } from './soc';

export type FilePurpose =
  | 'folder_cover'
  | 'folder_resource'
  | 'question_image'
  | 'answer_image'
  | 'essay_attachment'
  | 'ticket_attachment';

export type AllowedMimeType = 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';

interface PurposePolicy {
  adminOnly: boolean;
  allowedMimes: readonly AllowedMimeType[];
  maxBytes: number;
  canAllowGuest: boolean;
  privateCache: boolean;
}

const MB = 1024 * 1024;
const USER_MAX_UPLOAD_FILES = 20;
const USER_MAX_UPLOAD_BYTES = 20 * MB;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PURPOSE_POLICIES: Record<FilePurpose, PurposePolicy> = {
  ticket_attachment: {
    adminOnly: false,
    allowedMimes: ['image/png', 'image/jpeg'],
    maxBytes: 2 * MB,
    canAllowGuest: false,
    privateCache: true,
  },
  essay_attachment: {
    adminOnly: false,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 2 * MB,
    canAllowGuest: false,
    privateCache: true,
  },
  folder_cover: {
    adminOnly: true,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 3 * MB,
    canAllowGuest: true,
    privateCache: false,
  },
  folder_resource: {
    adminOnly: true,
    allowedMimes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 15 * MB,
    canAllowGuest: true,
    privateCache: false,
  },
  question_image: {
    adminOnly: true,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 3 * MB,
    canAllowGuest: true,
    privateCache: false,
  },
  answer_image: {
    adminOnly: true,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 3 * MB,
    canAllowGuest: false,
    privateCache: true,
  },
};

const EXT_FOR_MIME: Record<AllowedMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const DANGEROUS_MARKUP_RE = /<\s*(?:!doctype\s+html|html\b|svg\b|script\b|\?xml\b)/i;

/**
 * Inspects actual binary header magic bytes (NEVER trusts client Content-Type or filename extension).
 * Explicitly rejects SVG, HTML, XML, and polyglot script payloads.
 */
export function detectValidatedFileType(
  bytes: Uint8Array,
  allowedMimes: readonly AllowedMimeType[]
): { ok: true; mime: AllowedMimeType; ext: string } | { ok: false; code: string; error: string } {
  if (bytes.byteLength < 12) {
    return {
      ok: false,
      code: 'INVALID_FILE',
      error: 'الملف تالف أو أصغر من الحجم الصالح.',
    };
  }

  // Defense-in-depth: scan leading 1024 bytes as ASCII to explicitly reject SVG / HTML / XML
  const headSlice = bytes.subarray(0, Math.min(bytes.byteLength, 1024));
  let asciiHead = '';
  for (let i = 0; i < headSlice.length; i++) {
    const b = headSlice[i];
    asciiHead += b >= 9 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  if (DANGEROUS_MARKUP_RE.test(asciiHead)) {
    return {
      ok: false,
      code: 'FORBIDDEN_FILE_TYPE',
      error: 'ملفات SVG أو HTML غير مسموح برفعها نهائياً لأسباب أمنية.',
    };
  }

  let detected: AllowedMimeType | null = null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detected = 'image/png';
  }
  // JPEG: FF D8 FF
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  else if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detected = 'image/webp';
  }
  // PDF: %PDF-
  else if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    detected = 'application/pdf';
  }

  if (!detected) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      error: 'صيغة الملف غير مدعومة أو لا تطابق محتواه الحقيقي.',
    };
  }

  if (!allowedMimes.includes(detected)) {
    return {
      ok: false,
      code: 'DISALLOWED_FOR_PURPOSE',
      error: 'نوع الملف غير مسموح به في هذا القسم.',
    };
  }

  return { ok: true, mime: detected, ext: EXT_FOR_MIME[detected] };
}

export function sanitizeDisplayFilename(raw: string, fallbackExt: string): string {
  const base = raw
    .replace(/[/\\]/g, '_')
    .replace(/[\r\n\t\0"]/g, '')
    .trim()
    .slice(0, 140);
  return base || `file.${fallbackExt}`;
}

function toSafeHeaderAsciiFilename(raw: string, ext: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  if (!cleaned) return `etqan-file.${ext}`;
  return cleaned.toLowerCase().endsWith(`.${ext}`) ? cleaned : `${cleaned}.${ext}`;
}

function isValidPurpose(val: string): val is FilePurpose {
  return Object.prototype.hasOwnProperty.call(PURPOSE_POLICIES, val);
}

function optionalUuid(raw: FormDataEntryValue | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return UUID_RE.test(trimmed) ? trimmed : null;
}

interface FileAssetRow {
  id: string;
  r2_key: string;
  owner_id: string;
  purpose: FilePurpose;
  mime_type: AllowedMimeType;
  size_bytes: number;
  original_filename: string;
  folder_id: string | null;
  exam_id: string | null;
  attempt_id: string | null;
  ticket_id: string | null;
  allow_guest: boolean;
}

/**
 * POST /api/files/upload
 * Authenticated multipart/form-data upload -> magic-bytes validated -> private R2 -> public.file_assets.
 */
export async function handleFileUpload(
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  if (!env.FILES_BUCKET) {
    return jsonResponse(
      { ok: false, code: 'STORAGE_UNAVAILABLE', error: 'تخزين الملفات غير مهيأ على الخادم حالياً.' },
      503,
      request,
      env
    );
  }

  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(
      { ok: false, code: 'SERVER_MISCONFIGURED', error: 'إعدادات الخادم غير مكتملة.' },
      500,
      request,
      env
    );
  }

  const verified = await verifySupabaseActor(request, env, fetchFn);
  if (!verified.ok) {
    return jsonResponse(
      { ok: false, code: verified.code, error: verified.error },
      verified.status,
      request,
      env
    );
  }
  const actor = verified.actor;
  const isVerifiedAdmin = actor.role === 'admin' && actor.aal === 'aal2';

  // Enforce active user ban before accepting any upload
  if (!isVerifiedAdmin) {
    const userBan = await checkSocBan({ userId: actor.userId }, env, fetchFn);
    if (userBan.banned) {
      return jsonResponse(
        { ok: false, code: 'BANNED', error: 'حسابك مقيّد حالياً من قِبل إدارة الأمان.' },
        403,
        request,
        env
      );
    }
  }

  // Persistent per-user rate limit: 20 uploads per hour (L6)
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('files:upload:user', actor.userId, pepper);
  const rl = await rateLimiter.consume(rlHash, 20, 3600);
  if (rl.storageError) {
    return jsonResponse(
      { ok: false, code: 'SERVICE_UNAVAILABLE', error: 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل.' },
      503,
      request,
      env
    );
  }
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: 'تم تجاوز حد رفع الملفات المسموح به. حاول لاحقاً.' },
      429,
      request,
      env,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse(
      { ok: false, code: 'INVALID_FORM', error: 'صيغة طلب رفع الملف غير صالحة.' },
      400,
      request,
      env
    );
  }

  const rawPurpose = String(form.get('purpose') ?? '').trim();
  if (!isValidPurpose(rawPurpose)) {
    return jsonResponse(
      { ok: false, code: 'INVALID_PURPOSE', error: 'نوع الغرض من الملف غير صالح.' },
      400,
      request,
      env
    );
  }
  const policy = PURPOSE_POLICIES[rawPurpose];

  if (policy.adminOnly) {
    if (actor.role !== 'admin') {
      return jsonResponse(
        { ok: false, code: 'FORBIDDEN', error: 'غير مصرح لك برفع ملفات المواد أو الامتحانات.' },
        403,
        request,
        env
      );
    }
    if (actor.aal !== 'aal2') {
      return jsonResponse(
        { ok: false, code: 'MFA_REQUIRED', error: 'يتطلب هذا الإجراء تفعيل التحقق بخطوتين (MFA).' },
        403,
        request,
        env
      );
    }
  }

  const fileEntry = form.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return jsonResponse(
      { ok: false, code: 'MISSING_FILE', error: 'يرجى اختيار ملف للرفع.' },
      400,
      request,
      env
    );
  }
  const uploadedFile = fileEntry as File;

  if (uploadedFile.size <= 0) {
    return jsonResponse(
      { ok: false, code: 'EMPTY_FILE', error: 'الملف فارغ.' },
      400,
      request,
      env
    );
  }
  if (uploadedFile.size > policy.maxBytes) {
    const maxMb = Math.round(policy.maxBytes / MB);
    return jsonResponse(
      {
        ok: false,
        code: 'FILE_TOO_LARGE',
        error: `حجم الملف يتجاوز الحد الأقصى المسموح به (${maxMb} ميجابايت).`,
      },
      413,
      request,
      env
    );
  }

  const folderId = optionalUuid(form.get('folderId'));
  const examId = optionalUuid(form.get('examId'));
  const attemptId = optionalUuid(form.get('attemptId'));
  const ticketId = optionalUuid(form.get('ticketId'));
  const allowGuest =
    policy.canAllowGuest && isVerifiedAdmin && String(form.get('allowGuest') ?? '') === 'true';

  const serviceHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  };

  // Enforce required context binding & ownership for student upload purposes (L6)
  if (rawPurpose === 'ticket_attachment' && !isVerifiedAdmin) {
    if (!ticketId) {
      return jsonResponse(
        { ok: false, code: 'MISSING_CONTEXT', error: 'معرّف التذكرة مطلوب لإرفاق ملف.' },
        400,
        request,
        env
      );
    }
    const tRes = await fetchFn(
      `${supabaseBase}/rest/v1/tickets?id=eq.${encodeURIComponent(ticketId)}&select=id,user_id,status&limit=1`,
      { method: 'GET', headers: serviceHeaders }
    );
    const tRows = tRes.ok
      ? ((await tRes.json()) as Array<{ id: string; user_id: string; status: string }>)
      : [];
    if (!tRows[0] || tRows[0].user_id !== actor.userId) {
      return jsonResponse(
        { ok: false, code: 'FORBIDDEN', error: 'لا يمكنك إرفاق ملف على تذكرة لا تخصك.' },
        403,
        request,
        env
      );
    }
    if (tRows[0].status === 'closed') {
      return jsonResponse(
        { ok: false, code: 'TICKET_CLOSED', error: 'لا يمكن إرفاق ملفات على تذكرة مغلقة.' },
        400,
        request,
        env
      );
    }
  }

  if (rawPurpose === 'essay_attachment' && !isVerifiedAdmin) {
    if (!attemptId) {
      return jsonResponse(
        { ok: false, code: 'MISSING_CONTEXT', error: 'معرّف المحاولة مطلوب لإرفاق صورة الإجابة.' },
        400,
        request,
        env
      );
    }
    const aRes = await fetchFn(
      `${supabaseBase}/rest/v1/attempts?id=eq.${encodeURIComponent(attemptId)}&select=id,user_id,status&limit=1`,
      { method: 'GET', headers: serviceHeaders }
    );
    const aRows = aRes.ok
      ? ((await aRes.json()) as Array<{ id: string; user_id: string; status: string }>)
      : [];
    if (!aRows[0] || aRows[0].user_id !== actor.userId || aRows[0].status !== 'in_progress') {
      return jsonResponse(
        { ok: false, code: 'FORBIDDEN', error: 'لا يمكنك إرفاق صورة على هذه المحاولة.' },
        403,
        request,
        env
      );
    }
  }

  // Enforce per-user total file count (20 files) & storage quota (20 MB) for non-admins (L6)
  if (!isVerifiedAdmin) {
    const quotaRes = await fetchFn(
      `${supabaseBase}/rest/v1/file_assets?owner_id=eq.${encodeURIComponent(actor.userId)}&select=size_bytes`,
      { method: 'GET', headers: serviceHeaders }
    );
    if (!quotaRes.ok) {
      return jsonResponse(
        { ok: false, code: 'SERVICE_UNAVAILABLE', error: 'تعذر التحقق من حصة التخزين حالياً.' },
        503,
        request,
        env
      );
    }
    const existingRows = (await quotaRes.json()) as Array<{ size_bytes?: number }>;
    const existingCount = Array.isArray(existingRows) ? existingRows.length : 0;
    const existingBytes = Array.isArray(existingRows)
      ? existingRows.reduce((acc, r) => acc + (typeof r.size_bytes === 'number' ? r.size_bytes : 0), 0)
      : 0;
    if (
      existingCount >= USER_MAX_UPLOAD_FILES ||
      existingBytes + uploadedFile.size > USER_MAX_UPLOAD_BYTES
    ) {
      return jsonResponse(
        {
          ok: false,
          code: 'QUOTA_EXCEEDED',
          error: 'تجاوزت الحد الأقصى لعدد أو مساحة الملفات المسموح بها لحسابك.',
        },
        429,
        request,
        env,
        { 'Retry-After': '3600' }
      );
    }
  }

  // Read full binary buffer & verify magic bytes (NEVER trust file.type or filename)
  const buf = await uploadedFile.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength > policy.maxBytes) {
    return jsonResponse(
      { ok: false, code: 'FILE_TOO_LARGE', error: 'حجم الملف يتجاوز الحد الأقصى المسموح به.' },
      413,
      request,
      env
    );
  }

  const detected = detectValidatedFileType(bytes, policy.allowedMimes);
  if (!detected.ok) {
    void ingestServerSocEvent(
      {
        action: 'upload_rejected',
        result: 'blocked',
        severity: detected.code === 'FORBIDDEN_FILE_TYPE' ? 'high' : 'medium',
        summary: `رفض رفع ملف (${detected.code}) في قسم ${rawPurpose}`,
        userId: actor.userId,
        actorEmail: actor.email,
        ipAddress: getTrustedCloudflareIp(request),
        deviceInfo: deriveDeviceLabel(request),
        metadata: { purpose: rawPurpose, code: detected.code },
      },
      env,
      fetchFn
    );
    return jsonResponse(
      { ok: false, code: detected.code, error: detected.error },
      415,
      request,
      env
    );
  }

  const fileId = crypto.randomUUID();
  const r2Key = `${rawPurpose}/${actor.userId}/${fileId}.${detected.ext}`;
  const displayName = sanitizeDisplayFilename(uploadedFile.name || '', detected.ext);

  try {
    await env.FILES_BUCKET.put(r2Key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
      },
      customMetadata: {
        ownerId: actor.userId,
        purpose: rawPurpose,
      },
    });
  } catch {
    return jsonResponse(
      { ok: false, code: 'R2_PUT_FAILED', error: 'تعذر حفظ الملف على خادم التخزين.' },
      502,
      request,
      env
    );
  }

  // Register metadata row in public.file_assets
  const insertRes = await fetchFn(`${supabaseBase}/rest/v1/file_assets`, {
    method: 'POST',
    headers: {
      ...serviceHeaders,
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      id: fileId,
      r2_key: r2Key,
      owner_id: actor.userId,
      purpose: rawPurpose,
      mime_type: detected.mime,
      size_bytes: bytes.byteLength,
      original_filename: displayName,
      folder_id: folderId,
      exam_id: examId,
      attempt_id: attemptId,
      ticket_id: ticketId,
      allow_guest: allowGuest,
    }),
  });

  if (!insertRes.ok) {
    // Clean up orphaned R2 object so storage stays consistent
    try {
      await env.FILES_BUCKET.delete(r2Key);
    } catch {
      // Best-effort cleanup
    }
    return jsonResponse(
      { ok: false, code: 'DB_REGISTER_FAILED', error: 'تعذر تسجيل بيانات الملف.' },
      502,
      request,
      env
    );
  }

  return jsonResponse(
    {
      ok: true,
      file: {
        id: fileId,
        url: `/api/files/${fileId}`,
        mimeType: detected.mime,
        sizeBytes: bytes.byteLength,
        originalFilename: displayName,
      },
    },
    201,
    request,
    env
  );
}

/**
 * Checks whether an authenticated user (non-verified-admin) is allowed to read a specific FileAssetRow.
 */
async function canStudentReadAsset(
  actor: VerifiedActor,
  asset: FileAssetRow,
  supabaseBase: string,
  serviceHeaders: Record<string, string>,
  fetchFn: typeof fetch
): Promise<boolean> {
  // Answer images are subject to the same review rules even for a former uploader.
  if (asset.owner_id === actor.userId && asset.purpose !== 'answer_image') return true;

  // Guest-enabled study content is readable by all logged-in users too
  if (
    asset.allow_guest &&
    (asset.purpose === 'folder_cover' ||
      asset.purpose === 'folder_resource' ||
      asset.purpose === 'question_image')
  ) {
    return true;
  }

  if (asset.purpose === 'essay_attachment') {
    // Strictly owner or verified admin only — NEVER another student!
    return false;
  }

  if (asset.purpose === 'ticket_attachment') {
    if (!asset.ticket_id) return false;
    const tRes = await fetchFn(
      `${supabaseBase}/rest/v1/tickets?id=eq.${encodeURIComponent(asset.ticket_id)}&select=user_id&limit=1`,
      { method: 'GET', headers: serviceHeaders }
    );
    const rows = tRes.ok ? ((await tRes.json()) as Array<{ user_id: string }>) : [];
    return rows[0]?.user_id === actor.userId;
  }

  if (asset.purpose === 'folder_cover' || asset.purpose === 'folder_resource') {
    if (!asset.folder_id) return false;
    const [pRes, fRes] = await Promise.all([
      fetchFn(
        `${supabaseBase}/rest/v1/profiles?user_id=eq.${encodeURIComponent(actor.userId)}&select=academic_year_id&limit=1`,
        { method: 'GET', headers: serviceHeaders }
      ),
      fetchFn(
        `${supabaseBase}/rest/v1/folders?id=eq.${encodeURIComponent(asset.folder_id)}&select=academic_year_id,is_archived,allow_guest&limit=1`,
        { method: 'GET', headers: serviceHeaders }
      ),
    ]);
    const pRows = pRes.ok ? ((await pRes.json()) as Array<{ academic_year_id: number | null }>) : [];
    const fRows = fRes.ok
      ? ((await fRes.json()) as Array<{ academic_year_id: number; is_archived: boolean; allow_guest: boolean }>)
      : [];
    const folder = fRows[0];
    if (!folder || folder.is_archived) return false;
    if (folder.allow_guest) return true;
    return pRows[0]?.academic_year_id === folder.academic_year_id;
  }

  if (asset.purpose === 'question_image') {
    if (!asset.exam_id) return false;
    const [pRes, eRes] = await Promise.all([
      fetchFn(
        `${supabaseBase}/rest/v1/profiles?user_id=eq.${encodeURIComponent(actor.userId)}&select=academic_year_id&limit=1`,
        { method: 'GET', headers: serviceHeaders }
      ),
      fetchFn(
        `${supabaseBase}/rest/v1/exams?id=eq.${encodeURIComponent(asset.exam_id)}&select=is_published,folder_id,allow_guest&limit=1`,
        { method: 'GET', headers: serviceHeaders }
      ),
    ]);
    const pRows = pRes.ok ? ((await pRes.json()) as Array<{ academic_year_id: number | null }>) : [];
    const eRows = eRes.ok
      ? ((await eRes.json()) as Array<{ is_published: boolean; folder_id: string; allow_guest: boolean }>)
      : [];
    const exam = eRows[0];
    if (!exam || !exam.is_published) return false;
    const fRes = await fetchFn(
      `${supabaseBase}/rest/v1/folders?id=eq.${encodeURIComponent(exam.folder_id)}&select=academic_year_id,is_archived,allow_guest&limit=1`,
      { method: 'GET', headers: serviceHeaders }
    );
    const fRows = fRes.ok
      ? ((await fRes.json()) as Array<{ academic_year_id: number; is_archived: boolean; allow_guest: boolean }>)
      : [];
    const folder = fRows[0];
    if (!folder || folder.is_archived) return false;
    if (exam.allow_guest && folder.allow_guest) return true;
    return pRows[0]?.academic_year_id === folder.academic_year_id;
  }

  if (asset.purpose === 'answer_image') {
    if (!asset.exam_id) return false;
    const examId = encodeURIComponent(asset.exam_id);
    const userId = encodeURIComponent(actor.userId);
    const options = { method: 'GET', headers: serviceHeaders };
    const [examRes, profileRes] = await Promise.all([
      fetchFn(supabaseBase + '/rest/v1/exams?id=eq.' + examId +
        '&select=review_policy,folders(academic_year_id,is_archived)&limit=1', options),
      fetchFn(supabaseBase + '/rest/v1/profiles?user_id=eq.' + userId + '&select=academic_year_id&limit=1', options),
    ]);
    if (!examRes.ok || !profileRes.ok) return false;
    const exams = await examRes.json() as Array<{
      review_policy: string; folders: { academic_year_id: number; is_archived: boolean } | null;
    }>;
    const profiles = await profileRes.json() as Array<{ academic_year_id: number | null }>;
    const folder = exams[0]?.folders;
    if (!folder || folder.is_archived !== false || !Number.isInteger(folder.academic_year_id) ||
        profiles[0]?.academic_year_id !== folder.academic_year_id) return false;
    const policy = exams[0].review_policy;
    if (policy !== 'after_submit' && policy !== 'after_grading') return false;
    const allowed = policy === 'after_submit' ? ['submitted', 'graded'] : ['graded'];
    // Filter before limiting so a long attempt history cannot hide a qualifying review.
    const attemptRes = await fetchFn(supabaseBase + '/rest/v1/attempts?exam_id=eq.' + examId +
      '&user_id=eq.' + userId + '&status=in.(' + allowed.join(',') + ')&select=status&limit=1', options);
    if (!attemptRes.ok) return false;
    const attempts = await attemptRes.json() as Array<{ status: string }>;
    return allowed.includes(attempts[0]?.status);
  }

  return false;
}

/**
 * GET /api/files/:id
 * Ownership & RLS-equivalent authorization enforced on the server before streaming from private R2.
 */
export async function handleFileDownload(
  fileId: string,
  request: Request,
  env: WorkerEnv,
  rateLimiter: RateLimiterStore,
  fetchFn: typeof fetch
): Promise<Response> {
  if (!UUID_RE.test(fileId)) {
    return jsonResponse({ ok: false, code: 'INVALID_ID', error: 'معرف الملف غير صالح.' }, 400, request, env);
  }
  if (!env.FILES_BUCKET) {
    return jsonResponse(
      { ok: false, code: 'STORAGE_UNAVAILABLE', error: 'تخزين الملفات غير مهيأ على الخادم حالياً.' },
      503,
      request,
      env
    );
  }
  const supabaseBase = normalizeExactOrigin(env.SUPABASE_URL);
  if (!supabaseBase || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ ok: false, error: 'إعدادات الخادم غير مكتملة.' }, 500, request, env);
  }

  // Rate limit downloads: 120 / min per IP
  const pepper = env.RATE_LIMIT_PEPPER ?? '';
  const rlHash = await hashRateLimitKey('files:download:ip', getClientIp(request), pepper);
  const rl = await rateLimiter.consume(rlHash, 120, 60);
  if (rl.storageError) {
    return jsonResponse({ ok: false, error: 'الخدمة غير متاحة مؤقتاً.' }, 503, request, env);
  }
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: 'طلبات كثيرة جداً، يرجى الانتظار.' },
      429,
      request,
      env,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const serviceHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  };

  const assetRes = await fetchFn(
    `${supabaseBase}/rest/v1/file_assets?id=eq.${encodeURIComponent(fileId)}&select=*&limit=1`,
    { method: 'GET', headers: serviceHeaders }
  );
  const rows = assetRes.ok ? ((await assetRes.json()) as FileAssetRow[]) : [];
  const asset = rows[0];
  if (!asset) {
    return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'الملف غير موجود.' }, 404, request, env);
  }

  const isPublicGuestAsset =
    asset.allow_guest &&
    (asset.purpose === 'folder_cover' ||
      asset.purpose === 'folder_resource' ||
      asset.purpose === 'question_image');

  const hasBearer = Boolean(extractBearerToken(request));
  if (!isPublicGuestAsset) {
    if (!hasBearer) {
      return jsonResponse(
        { ok: false, code: 'UNAUTHORIZED', error: 'يرجى تسجيل الدخول لعرض هذا الملف.' },
        401,
        request,
        env
      );
    }

    const verified = await verifySupabaseActor(request, env, fetchFn);
    if (!verified.ok) {
      return jsonResponse(
        { ok: false, code: verified.code, error: verified.error },
        verified.status,
        request,
        env
      );
    }

    const isVerifiedAdmin = verified.actor.role === 'admin' && verified.actor.aal === 'aal2';
    if (!isVerifiedAdmin) {
      const allowed = await canStudentReadAsset(
        verified.actor,
        asset,
        supabaseBase,
        serviceHeaders,
        fetchFn
      );
      if (!allowed) {
        return jsonResponse(
          { ok: false, code: 'FORBIDDEN', error: 'غير مصرح لك بالوصول إلى هذا الملف.' },
          403,
          request,
          env
        );
      }
    }
  }

  const r2Obj = await env.FILES_BUCKET.get(asset.r2_key);
  if (!r2Obj || !r2Obj.body) {
    return jsonResponse({ ok: false, code: 'NOT_FOUND', error: 'الملف غير موجود في التخزين.' }, 404, request, env);
  }

  const url = new URL(request.url);
  const forceDownload = url.searchParams.get('download') === '1';
  const ext = EXT_FOR_MIME[asset.mime_type] ?? 'bin';
  const safeName = toSafeHeaderAsciiFilename(asset.original_filename, ext);
  const disposition = forceDownload ? 'attachment' : 'inline';
  const policy = PURPOSE_POLICIES[asset.purpose];

  const headers = buildApiHeaders(request, env);
  headers.set('Content-Type', asset.mime_type);
  headers.set('Content-Disposition', `${disposition}; filename="${safeName}"`);
  headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set(
    'Cache-Control',
    policy?.privateCache ? 'private, no-store' : 'private, max-age=300'
  );
  if (r2Obj.size) {
    headers.set('Content-Length', String(r2Obj.size));
  }

  return new Response(r2Obj.body, { status: 200, headers });
}
