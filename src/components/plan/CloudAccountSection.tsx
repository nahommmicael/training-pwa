import React, { useState } from 'react';
import { Cloud, CloudOff, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../../cloud/AuthContext';
import { useI18n } from '../../i18n';
import { ModalSheet } from '../ui/ModalSheet';

type AuthMode = 'magic' | 'signin' | 'signup';

function formatSyncTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CloudAccountSection: React.FC<{
  onStatus?: (msg: string) => void;
}> = ({ onStatus }) => {
  const { language } = useI18n();
  const isEn = language === 'en';
  const {
    isConfigured,
    user,
    syncStatus,
    lastSyncedAt,
    syncError,
    signInWithEmail,
    signUpWithEmail,
    sendMagicLink,
    signInWithGoogle,
    signOut,
    syncNow,
  } = useAuth();

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('magic');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || submitting) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      if (authMode === 'magic') {
        const res = await sendMagicLink(email);
        if (res.error) {
          setFeedback({ kind: 'error', text: res.error });
        } else {
          setFeedback({
            kind: 'ok',
            text: isEn
              ? 'Check your inbox — tap the link to sign in.'
              : 'Schau in dein Postfach — tippe den Link an, um dich anzumelden.',
          });
        }
      } else if (authMode === 'signin') {
        const res = await signInWithEmail(email, password);
        if (res.error) {
          setFeedback({ kind: 'error', text: res.error });
        } else {
          setAuthOpen(false);
          setPassword('');
          onStatus?.(
            isEn
              ? 'Signed in — syncing your data.'
              : 'Angemeldet — Daten werden synchronisiert.',
          );
        }
      } else {
        const res = await signUpWithEmail(email, password);
        if (res.error) {
          setFeedback({ kind: 'error', text: res.error });
        } else if (res.needsEmailConfirm) {
          setFeedback({
            kind: 'ok',
            text: isEn
              ? 'Account created! Please confirm your email address.'
              : 'Konto erstellt! Bitte bestätige kurz deine E-Mail-Adresse.',
          });
        } else {
          setAuthOpen(false);
          setPassword('');
          onStatus?.(
            isEn
              ? 'Account created & signed in.'
              : 'Konto erstellt & angemeldet.',
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setFeedback(null);
    const res = await signInWithGoogle();
    if (res.error) setFeedback({ kind: 'error', text: res.error });
  };

  const handleManualSync = async () => {
    const res = await syncNow();
    if (!res) return;
    if (res.ok) {
      const totalChanges =
        res.pushedLogs + res.pulledLogs + res.pushedMetrics + res.pulledMetrics;
      onStatus?.(
        totalChanges === 0
          ? isEn
            ? 'Already up to date.'
            : 'Alles ist bereits aktuell.'
          : isEn
            ? `Synced (${res.pulledLogs} pulled, ${res.pushedLogs} pushed).`
            : `Synchronisiert (${res.pulledLogs} empfangen, ${res.pushedLogs} gesendet).`,
      );
    } else if (res.error === 'offline') {
      onStatus?.(
        isEn
          ? 'Offline — changes stay saved locally.'
          : 'Offline — alles bleibt sicher lokal gespeichert.',
      );
    }
  };

  if (!isConfigured) {
    return (
      <div className="rounded-2xl bg-black/40 border border-white/[0.06] px-3.5 py-3 flex items-center gap-2.5">
        <CloudOff className="h-4 w-4 text-ink-secondary shrink-0" />
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-white">
            {isEn ? 'Local mode · Cloud sync ready' : 'Lokal aktiv · Cloud-Sync bereit'}
          </p>
          <p className="text-[11px] text-ink-secondary">
            {isEn
              ? 'Add Supabase keys in .env.local to enable multi-device sync.'
              : 'Supabase-Keys in .env.local hinterlegen, um geräteübergreifend zu synchronisieren.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-3 space-y-2.5">
        {!user ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Cloud
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--app-action)' }}
              />
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-white">
                  {isEn ? 'Account & Cloud Sync' : 'Account & Cloud-Sync'}
                </p>
                <p className="text-[11px] text-ink-secondary">
                  {isEn
                    ? 'Optional · keeps local data 100% safe'
                    : 'Optional · lokale Daten bleiben sicher'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setAuthOpen(true);
              }}
              className="h-9 rounded-full bg-white px-3.5 text-[12.5px] font-semibold text-black shrink-0 active:scale-[0.97] transition-transform"
            >
              {isEn ? 'Sign in' : 'Anmelden'}
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Cloud
                  className={`h-4 w-4 shrink-0 ${
                    syncStatus === 'error'
                      ? 'text-accent-red'
                      : syncStatus === 'offline'
                        ? 'text-accent-amber'
                        : ''
                  }`}
                  style={
                    syncStatus === 'synced' || syncStatus === 'syncing' || syncStatus === 'idle'
                      ? { color: 'var(--app-action)' }
                      : undefined
                  }
                />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white truncate">
                    {user.email ?? (isEn ? 'Signed in' : 'Angemeldet')}
                  </p>
                  <p className="text-[11px] text-ink-secondary tabular-nums">
                    {syncStatus === 'syncing'
                      ? isEn
                        ? 'Syncing…'
                        : 'Synchronisiere…'
                      : syncStatus === 'offline'
                        ? isEn
                          ? 'Offline · saved locally'
                          : 'Offline · lokal gespeichert'
                        : syncStatus === 'error'
                          ? syncError ?? (isEn ? 'Sync error' : 'Sync-Fehler')
                          : lastSyncedAt
                            ? isEn
                              ? `Synced · ${formatSyncTime(lastSyncedAt)}`
                              : `Synchronisiert · ${formatSyncTime(lastSyncedAt)}`
                            : isEn
                              ? 'Connected'
                              : 'Verbunden'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label={isEn ? 'Sign out' : 'Abmelden'}
                className="h-9 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 text-[12px] font-medium text-ink-secondary flex items-center gap-1.5 shrink-0 active:bg-white/[0.12]"
              >
                <LogOut className="h-3.5 w-3.5" />
                {isEn ? 'Sign out' : 'Abmelden'}
              </button>
            </div>
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={() => void handleManualSync()}
              className="w-full h-9 rounded-full bg-white/[0.08] text-[12.5px] font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50 active:bg-white/[0.14]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              {isEn ? 'Sync now' : 'Jetzt synchronisieren'}
            </button>
          </>
        )}
      </div>

      <ModalSheet
        open={authOpen}
        onClose={() => {
          if (!submitting) setAuthOpen(false);
        }}
        title={isEn ? 'Account & Cloud Sync' : 'Account & Cloud-Sync'}
        subtitle={
          isEn
            ? 'Your local workouts merge automatically — nothing is lost.'
            : 'Deine lokalen Trainings werden beim Anmelden automatisch zusammengeführt — nichts geht verloren.'
        }
      >
        <div className="space-y-3.5 pb-2">
          <div className="relative grid grid-cols-3 rounded-full bg-white/[0.06] p-1">
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-[#23262e] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{
                transform: `translate3d(${
                  authMode === 'signin' ? 100 : authMode === 'signup' ? 200 : 0
                }%, 0, 0)`,
              }}
            />
            {(
              [
                ['magic', 'Magic Link'],
                ['signin', isEn ? 'Sign in' : 'Login'],
                ['signup', isEn ? 'Sign up' : 'Neu'],
              ] as Array<[AuthMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setAuthMode(mode);
                  setFeedback(null);
                }}
                className={`relative z-10 h-8 rounded-full text-[12px] font-semibold transition-colors ${
                  authMode === mode ? 'text-white' : 'text-ink-secondary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-2.5">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={isEn ? 'Email address' : 'E-Mail-Adresse'}
              className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-3 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
            />
            {authMode !== 'magic' && (
              <input
                type="password"
                required
                minLength={6}
                autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEn ? 'Password (min. 6 chars)' : 'Passwort (mind. 6 Zeichen)'}
                className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-3 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
              />
            )}

            {feedback && (
              <p
                className={`rounded-2xl px-3.5 py-2.5 text-[12.5px] ${
                  feedback.kind === 'error'
                    ? 'bg-accent-red/15 text-red-200 border border-accent-red/25'
                    : 'bg-accent-green/15 text-green-200 border border-accent-green/25'
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-full bg-white text-[15px] font-semibold text-black flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.98] transition-transform"
            >
              <Mail className="h-4 w-4" />
              {submitting
                ? isEn
                  ? 'Please wait…'
                  : 'Bitte warten…'
                : authMode === 'magic'
                  ? isEn
                    ? 'Send magic link'
                    : 'Anmelde-Link senden'
                  : authMode === 'signin'
                    ? isEn
                      ? 'Sign in'
                      : 'Anmelden'
                    : isEn
                      ? 'Create account'
                      : 'Konto erstellen'}
            </button>
          </form>

          <div className="flex items-center gap-2 text-[11px] text-ink-tertiary px-1">
            <span className="h-px flex-1 bg-white/[0.08]" />
            <span>{isEn ? 'or' : 'oder'}</span>
            <span className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogle()}
            className="w-full h-11 rounded-full bg-white/[0.08] border border-white/[0.10] text-[14px] font-semibold text-white active:bg-white/[0.14]"
          >
            {isEn ? 'Continue with Google' : 'Mit Google fortfahren'}
          </button>
        </div>
      </ModalSheet>
    </>
  );
};
