'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import { z } from 'zod';
import { API_BASE, apiPost, errCode } from '@/lib/api';
import { dictValue, getDict, isLocale } from '@/lib/i18n';
import { SpinnerButton } from '@/components/SpinnerButton';

type Step = 'password' | 'enroll' | 'code';

interface LoginResponse {
  mustEnroll2FA?: boolean;
  enrollToken?: string;
  mfaRequired?: boolean;
  mfaToken?: string;
}

interface EnrollResponse {
  qrDataUrl?: string;
  otpauthUrl?: string;
}

/**
 * Mandatory-2FA login (docs/API.md §9):
 *  password -> {mustEnroll2FA, enrollToken} -> /auth/2fa/enroll (QR) -> /auth/2fa/complete
 *           -> {mfaRequired, mfaToken}    -> /auth/login/2fa
 */
export default function LoginPage() {
  const { locale: rawLocale } = useParams<{ locale: string }>();
  const locale = isLocale(rawLocale) ? rawLocale : 'ar';
  const dict = getDict(locale);
  const dashboardHref = `/${locale}/dashboard`;

  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [enrollToken, setEnrollToken] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [qr, setQr] = useState<EnrollResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    code?: string;
  }>({});

  // Already signed in? Go straight to the dashboard (raw fetch: never
  // triggers the api wrapper's 401->refresh->login redirect loop).
  useEffect(() => {
    fetch(`${API_BASE}/auth/me`, { credentials: 'include' })
      .then((r) => {
        if (r.ok) window.location.replace(dashboardHref);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const errorText = errorKey
    ? dictValue(dict, `login.error.${errorKey}`) ?? dict['login.error.default']
    : null;

  const passwordSchema = z.object({
    email: z.string().trim().email(dict['login.err.emailInvalid']),
    password: z.string().min(1, dict['login.err.passwordRequired']),
  });
  const codeSchema = z.string().trim().regex(/^\d{6}$/, dict['login.err.codeRequired']);

  const inputClass = (hasError?: boolean) =>
    `h-10 w-full rounded-lg border bg-card px-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-primary/40 ${
      hasError ? 'border-danger' : 'border-line'
    }`;

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    setErrorKey(null);
    const parsed = passwordSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) {
        errs[issue.path[0] as 'email' | 'password'] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const res = await apiPost<LoginResponse>('/auth/login', {
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (res.mustEnroll2FA && res.enrollToken) {
        setEnrollToken(res.enrollToken);
        setStep('enroll');
        try {
          setQr(
            await apiPost<EnrollResponse>('/auth/2fa/enroll', {
              enrollToken: res.enrollToken,
              email: parsed.data.email,
            }),
          );
        } catch (err) {
          setErrorKey(errCode(err));
        }
        return;
      }
      if (res.mfaRequired && res.mfaToken) {
        setMfaToken(res.mfaToken);
        setStep('code');
        return;
      }
      setErrorKey('default');
    } catch (err) {
      setErrorKey(errCode(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitEnroll(e: FormEvent) {
    e.preventDefault();
    setErrorKey(null);
    const parsedCode = codeSchema.safeParse(code);
    if (!parsedCode.success) {
      setFieldErrors({ code: parsedCode.error.issues[0]?.message });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await apiPost('/auth/2fa/complete', {
        enrollToken,
        email,
        code: parsedCode.data,
      });
      window.location.assign(dashboardHref);
    } catch (err) {
      setErrorKey(errCode(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    setErrorKey(null);
    const parsedCode = codeSchema.safeParse(code);
    if (!parsedCode.success) {
      setFieldErrors({ code: parsedCode.error.issues[0]?.message });
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await apiPost('/auth/login/2fa', {
        mfaToken,
        email,
        code: parsedCode.data,
      });
      window.location.assign(dashboardHref);
    } catch (err) {
      setErrorKey(errCode(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-white">
            I
          </span>
          <div>
            <h1 className="text-xl font-semibold">{dict['app.name']}</h1>
            <p className="mt-1 text-xs leading-5 text-muted">
              {dict['login.subtitle']}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-card p-6">
          {/* Step indicator */}
          <div className="mb-5 flex items-center gap-2">
            <StepPill
              index={1}
              label={dict['login.step1']}
              state={step === 'password' ? 'active' : 'done'}
            />
            <div className="h-px flex-1 bg-line" />
            <StepPill
              index={2}
              label={dict['login.step2']}
              state={step === 'password' ? 'todo' : 'active'}
            />
          </div>

          {errorText ? (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-danger"
            >
              {errorText}
            </div>
          ) : null}

          {step === 'password' ? (
            <form onSubmit={submitPassword} noValidate>
              <div className="mb-4">
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  {dict['login.email']}
                </label>
                <input
                  id="login-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={dict['login.emailPlaceholder']}
                  className={inputClass(Boolean(fieldErrors.email))}
                />
                {fieldErrors.email ? (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.email}</p>
                ) : null}
              </div>
              <div className="mb-5">
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  {dict['login.password']}
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={dict['login.passwordPlaceholder']}
                  className={inputClass(Boolean(fieldErrors.password))}
                />
                {fieldErrors.password ? (
                  <p className="mt-1 text-xs text-danger">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>
              <SpinnerButton type="submit" size="lg" className="w-full" loading={busy}>
                {busy ? dict['login.signingIn'] : dict['login.signIn']}
              </SpinnerButton>
            </form>
          ) : null}

          {step === 'enroll' ? (
            <form onSubmit={submitEnroll} noValidate>
              <h2 className="text-base font-semibold">{dict['login.enrollTitle']}</h2>
              <p className="mt-1.5 text-xs leading-5 text-muted">
                {dict['login.enrollDesc']}
              </p>
              <div className="mt-4 flex justify-center">
                {qr?.qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qr.qrDataUrl}
                    alt="QR"
                    className="h-44 w-44 rounded-lg border border-line bg-white p-2"
                  />
                ) : (
                  <div className="flex h-44 w-44 items-center justify-center rounded-lg border border-line bg-base text-xs text-muted">
                    {dict['common.loading']}
                  </div>
                )}
              </div>
              {qr?.otpauthUrl ? (
                <div className="mt-3">
                  <p className="text-[11px] font-medium text-muted">
                    {dict['login.enrollManual']}
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1 break-all rounded-lg bg-base px-3 py-2 font-mono text-[11px] leading-4 text-muted"
                  >
                    {qr.otpauthUrl}
                  </p>
                </div>
              ) : null}
              <div className="mt-4">
                <label
                  htmlFor="enroll-code"
                  className="mb-1.5 block text-xs font-medium text-muted"
                >
                  {dict['login.codeTitle']}
                </label>
                <input
                  id="enroll-code"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={dict['login.codePlaceholder']}
                  className={`${inputClass(Boolean(fieldErrors.code))} text-center text-lg font-semibold tracking-[0.4em]`}
                />
                {fieldErrors.code ? (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.code}</p>
                ) : null}
              </div>
              <SpinnerButton
                type="submit"
                size="lg"
                className="mt-5 w-full"
                loading={busy}
              >
                {busy ? dict['login.verifying'] : dict['login.confirmEnroll']}
              </SpinnerButton>
            </form>
          ) : null}

          {step === 'code' ? (
            <form onSubmit={submitCode} noValidate>
              <h2 className="text-base font-semibold">{dict['login.codeTitle']}</h2>
              <p className="mt-1.5 text-xs leading-5 text-muted">
                {dict['login.codeDesc']}
              </p>
              <div className="mt-4">
                <input
                  id="mfa-code"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={dict['login.codePlaceholder']}
                  aria-label={dict['login.codeTitle']}
                  className={`${inputClass(Boolean(fieldErrors.code))} h-12 text-center text-lg font-semibold tracking-[0.4em]`}
                />
                {fieldErrors.code ? (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.code}</p>
                ) : null}
              </div>
              <SpinnerButton
                type="submit"
                size="lg"
                className="mt-5 w-full"
                loading={busy}
              >
                {busy ? dict['login.verifying'] : dict['login.verifyCode']}
              </SpinnerButton>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StepPill({
  index,
  label,
  state,
}: {
  index: number;
  label: string;
  state: 'todo' | 'active' | 'done';
}) {
  const circleClass =
    state === 'active'
      ? 'bg-primary text-white'
      : state === 'done'
        ? 'bg-primary-soft text-primary'
        : 'border border-line bg-base text-muted';
  return (
    <div className="flex items-center gap-2">
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${circleClass}`}
      >
        {index}
      </span>
      <span
        className={`text-xs ${state === 'todo' ? 'text-muted' : 'font-medium'}`}
      >
        {label}
      </span>
    </div>
  );
}
