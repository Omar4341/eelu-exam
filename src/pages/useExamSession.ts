import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { examDraft } from '../lib/examDraft';
import type { AnswerDraft } from '../lib/examPayload';
import { isAllowedImageUpload } from '../lib/grading';
import { isSupabaseConfigured } from '../lib/supabase';
import { fileService } from '../services/fileService';
import type { AnswerPayload } from '../types/domain';

type SyncState = 'saved' | 'pending' | 'syncing' | 'offline_local' | 'error';

export function useExamSession(examId: string) {
  const navigate = useNavigate();
  const { currentUser, isGuest, exams, attempts, getQuestionsForExam, startOrResumeAttempt,
    saveAttemptAnswers, lockAndCheckAnswer, submitAttempt } = useApp();
  const userId = currentUser?.userId;
  const exam = exams.find(e => e.id === examId);
  const questions = useMemo(() => getQuestionsForExam(examId), [examId, getQuestionsForExam]);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [localAnswers, setLocalAnswers] = useState<AnswerDraft>({});
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [lastSavedTime, setLastSavedTime] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [savingToExit, setSavingToExit] = useState(false);
  const [lockErrors, setLockErrors] = useState<Record<string, string>>({});
  const [pendingLocks, setPendingLocks] = useState<ReadonlySet<string>>(new Set());
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const mounted = useRef(false);
  const draft = useRef<ReturnType<typeof examDraft> | null>(null);
  const nextSeq = useRef(1);
  const index = useRef(0);
  const latest = useRef<AnswerDraft>({});
  const dirty = useRef(false);
  const localCopy = useRef(false);
  const offset = useRef(0);
  const expired = useRef(false);
  const submitting = useRef(false);
  const exiting = useRef(false);
  const pendingUpload = useRef(false);
  const saving = useRef<{ snapshot: AnswerDraft; promise: Promise<boolean> } | null>(null);
  const locking = useRef(new Set<string>());
  const activeAttempt = attempts.find(a => a.id === attemptId && a.examId === examId && a.userId === (userId ?? 'guest'));
  const instantCheck = exam?.allowInstantCheck !== false;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (attemptId || initError) return;
    let cancelled = false;
    void startOrResumeAttempt(examId).then(result => {
      if (cancelled) return;
      if (!result.attempt) {
        setInitError(result.error);
        return;
      }
      const attempt = result.attempt;
      const store = examDraft(userId, attempt.id);
      const restored = store.restore(attempt, result.questions);
      draft.current = store;
      offset.current = result.clockOffsetMs ?? 0;
      nextSeq.current = restored.nextSeq;
      latest.current = restored.answers;
      index.current = restored.index;
      dirty.current = restored.dirty;
      localCopy.current = restored.dirty;
      setLocalAnswers(restored.answers);
      setCurrentIndex(restored.index);
      setAttemptId(attempt.id);
      if (restored.dirty) setSyncState(navigator.onLine ? 'pending' : 'offline_local');
      else if (Object.keys(attempt.answers).length && attempt.lastSyncedAt) {
        setLastSavedTime(new Date(attempt.lastSyncedAt).toLocaleTimeString('ar-EG'));
        if (isSupabaseConfigured) store.markSynced(restored.index);
      }
    });
    return () => { cancelled = true; };
  }, [attemptId, examId, initError, startOrResumeAttempt, userId]);

  function remember() {
    if (isGuest || submitting.current) return;
    const answers = dirty.current || !isSupabaseConfigured ? latest.current : {};
    localCopy.current = draft.current?.save(answers, index.current) ?? false;
    setStorageFailed(!localCopy.current);
  }

  const syncDraft = useCallback(async (): Promise<boolean> => {
    if (!attemptId || submitting.current || expired.current) return false;
    if (!dirty.current) return true;
    if (!isGuest && isSupabaseConfigured && !navigator.onLine) {
      setSyncState(localCopy.current ? 'offline_local' : 'error');
      return false;
    }
    const snapshot = latest.current;
    setSyncState('syncing');
    const result = await saveAttemptAnswers(attemptId, snapshot);
    if (!mounted.current || submitting.current || latest.current !== snapshot) return false;
    if (!result.ok) {
      setSyncState('error');
      return false;
    }
    dirty.current = false;
    if (isSupabaseConfigured) draft.current?.markSynced(index.current);
    setSyncState('saved');
    setLastSavedTime(new Date().toLocaleTimeString('ar-EG'));
    return true;
  }, [attemptId, isGuest, saveAttemptAnswers]);

  const syncNow = useCallback(() => {
    const snapshot = latest.current;
    // Reuse an in-flight autosave for an unchanged snapshot, including on save and exit.
    if (saving.current?.snapshot === snapshot) return saving.current.promise;
    const promise = syncDraft().finally(() => {
      if (saving.current?.promise === promise) saving.current = null;
    });
    saving.current = { snapshot, promise };
    return promise;
  }, [syncDraft]);

  const handleSubmit = useCallback(async () => {
    if (!attemptId || submitting.current || exiting.current) return;
    setConfirmSubmitOpen(true);
    if (pendingUpload.current && !expired.current) {
      setSubmitError('انتظر انتهاء رفع الصورة ثم أكّد التسليم.');
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    const result = await submitAttempt(attemptId, latest.current);
    if (result.attempt) {
      draft.current?.clearSubmitted(result.attempt);
      dirty.current = false;
      if (mounted.current) navigate('/results/' + result.attempt.id, { replace: true });
      return;
    }
    submitting.current = false;
    if (!mounted.current) return;
    setSubmitError(result.error);
    setIsSubmitting(false);
    if (dirty.current) setSyncState('error');
  }, [attemptId, navigate, submitAttempt]);

  useEffect(() => {
    if (!attemptId) return;
    const interval = window.setInterval(() => { if (!exiting.current) void syncNow(); }, 12_000);
    const online = () => { if (expired.current) void handleSubmit(); else void syncNow(); };
    const hide = () => { if (document.hidden) void syncNow(); };
    const confirmLeave = (event: BeforeUnloadEvent) => {
      if (submitting.current || pendingUpload.current || (dirty.current && !localCopy.current) || isGuest) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', confirmLeave);
    if (dirty.current) void syncNow();
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('online', online);
      window.removeEventListener('beforeunload', confirmLeave);
    };
  }, [attemptId, handleSubmit, isGuest, syncNow]);

  useEffect(() => {
    if (!activeAttempt?.endsAt || activeAttempt.status !== 'in_progress') return;
    const deadline = Date.parse(activeAttempt.endsAt);
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now() - offset.current) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0 && !expired.current) {
        expired.current = true;
        void handleSubmit();
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [activeAttempt?.endsAt, activeAttempt?.status, handleSubmit]);

  function canEdit(questionId: string) {
    return mounted.current && !expired.current && !submitting.current && !exiting.current &&
      activeAttempt?.status === 'in_progress' && !activeAttempt.answers[questionId]?.locked && !locking.current.has(questionId);
  }

  async function handleConfirmAndLock(questionId: string) {
    const q = questions.find((x) => x.id === questionId);
    const isCoding = q?.questionType === 'coding';
    const existingItem = latest.current[questionId];
    const item =
      existingItem ??
      (isCoding
        ? { payload: { type: 'coding', code: '' } as AnswerPayload, clientSeq: nextSeq.current++ }
        : undefined);
    if (!instantCheck || !attemptId || !canEdit(questionId) || !item) return;
    locking.current.add(questionId);
    setPendingLocks(new Set(locking.current));
    setLockErrors(prev => ({ ...prev, [questionId]: '' }));
    const result = await lockAndCheckAnswer(attemptId, questionId, item.payload, item.clientSeq);
    locking.current.delete(questionId);
    if (!mounted.current) return;
    setPendingLocks(new Set(locking.current));
    if (!result.ok) {
      setLockErrors(prev => ({ ...prev, [questionId]: result.error }));
      return;
    }
    if (result.answer) {
      const { payload, clientSeq } = result.answer;
      // For coding questions, preserve any edits the student typed while reveal was in-flight
      const liveCode = latest.current[questionId];
      if (!isCoding || !liveCode || liveCode.clientSeq <= clientSeq) {
        latest.current = { ...latest.current, [questionId]: { payload, clientSeq } };
      }
      nextSeq.current = Math.max(nextSeq.current, clientSeq + 1);
      setLocalAnswers(latest.current);
      remember();
      // Other questions can change while the server is confirming this lock.
      if (dirty.current) void syncNow();
    }
  }

  function updateAnswer(questionId: string, payload: AnswerPayload, instantLock = false) {
    if (!canEdit(questionId)) return;
    latest.current = { ...latest.current, [questionId]: { payload, clientSeq: nextSeq.current++ } };
    dirty.current = true;
    setLocalAnswers(latest.current);
    setLockErrors(prev => prev[questionId] ? { ...prev, [questionId]: '' } : prev);
    remember();
    setSyncState(navigator.onLine || isGuest ? 'pending' : localCopy.current ? 'offline_local' : 'error');
    if (instantLock && instantCheck) void handleConfirmAndLock(questionId);
  }

  function moveTo(idx: number) {
    if (!activeAttempt || idx < 0 || idx >= activeAttempt.questionOrder.length) return;
    index.current = idx;
    setCurrentIndex(idx);
    remember();
    void syncNow();
  }

  async function handleSaveAndExit() {
    if (exiting.current || submitting.current || pendingUpload.current) return;
    if (isGuest) {
      if (window.confirm('الخروج ينهي التدريب ويفقدك إجابات الزائر. هل تريد الخروج؟')) navigate('/');
      return;
    }
    if (expired.current) {
      setConfirmSubmitOpen(true);
      return;
    }
    exiting.current = true;
    setSavingToExit(true);
    remember();
    const ok = await syncNow();
    exiting.current = false;
    if (!mounted.current) return;
    setSavingToExit(false);
    if (expired.current) void handleSubmit();
    else if (ok) navigate('/');
  }

  async function handleEssayImageUpload(questionId: string, file: File) {
    if (isGuest || !attemptId || pendingUpload.current || !canEdit(questionId)) return;
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setUploadError(check.reason ?? 'ملف غير مسموح.');
      return;
    }
    pendingUpload.current = true;
    setUploading(true);
    setUploadError('');
    try {
      let url: string;
      let name = file.name;
      if (isSupabaseConfigured) {
        const result = await fileService.uploadFile(file, { purpose: 'essay_attachment', attemptId, examId });
        if (!result.ok || !result.url) throw new Error('Upload failed');
        url = result.url;
        name = result.originalFilename ?? name;
      } else {
        url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reader.onabort = () => reject(new Error('Read failed'));
          reader.readAsDataURL(file);
        });
      }
      if (!mounted.current) return;
      const previous = latest.current[questionId]?.payload;
      updateAnswer(questionId, { type: 'essay', text: previous?.type === 'essay' ? previous.text : '',
        attachmentDataUrl: url, attachmentName: name });
    } catch {
      if (mounted.current) setUploadError('تعذّر إرفاق الصورة. أعد المحاولة قبل التسليم.');
    } finally {
      pendingUpload.current = false;
      if (mounted.current) {
        setUploading(false);
        if (expired.current && !submitting.current) {
          setUploadError('انتهى الوقت قبل اكتمال المرفق. لم تتم إضافته إلى الإجابة.');
        }
      }
    }
  }

  return {
    exam, questions, activeAttempt, currentIndex, localAnswers, moveTo, instantCheck, pendingLocks, lockErrors,
    initError, retryStart: () => setInitError(null),
    syncNow, syncState, storageFailed, lastSavedTime, remainingSeconds, confirmSubmitOpen, setConfirmSubmitOpen,
    handleSubmit, isSubmitting, submitError, savingToExit, handleSaveAndExit, handleConfirmAndLock, updateAnswer,
    uploading, uploadError, handleEssayImageUpload,
  };
}
