'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { z } from 'zod';
import type { Dictionary, Locale } from '@/lib/i18n';
import { apiUrl } from '@/lib/urls';

const phoneRegex = /^01[0125][0-9]{8}$/;

const contactSchema = z.object({
  fullName: z.string().trim().max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().regex(phoneRegex),
  companyName: z.string().trim().max(160),
  industry: z.string().trim().max(60),
  employees: z.string().trim().max(30),
  message: z.string().trim().max(2000),
  companyWebsite: z.string(),
});

type ContactFormValues = z.infer<typeof contactSchema>;
type Status = 'idle' | 'sending' | 'success' | 'error';
type FieldErrors = Partial<Record<'email' | 'phone', string>>;

const emptyValues: ContactFormValues = {
  fullName: '',
  email: '',
  phone: '',
  companyName: '',
  industry: '',
  employees: '',
  message: '',
  companyWebsite: '',
};

const inputClass = (hasError: boolean) =>
  `h-11 w-full rounded-lg border bg-card px-3.5 text-sm text-textPrimary transition-colors duration-150 placeholder:text-textSecondary/70 focus:outline-none focus:ring-2 focus:ring-primary/20 ${
    hasError ? 'border-danger' : 'border-border focus:border-primary'
  }`;

export default function ContactForm({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const [values, setValues] = useState<ContactFormValues>(emptyValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [serverError, setServerError] = useState<string | null>(null);

  const industries = [
    { value: 'real-estate-development', label: dict.ctInd1 },
    { value: 'brokerage-marketing', label: dict.ctInd2 },
    { value: 'contracting', label: dict.ctInd3 },
    { value: 'investment', label: dict.ctInd4 },
    { value: 'other', label: dict.ctInd5 },
  ];
  const employees = [
    { value: '1-5', label: dict.ctEmp1 },
    { value: '6-15', label: dict.ctEmp2 },
    { value: '16-50', label: dict.ctEmp3 },
    { value: '50+', label: dict.ctEmp4 },
  ];

  function update(field: keyof ContactFormValues, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    setServerError(null);

    const parsed = contactSchema.safeParse(values);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'email' && !next.email) next.email = dict.ctErrEmail;
        if (field === 'phone' && !next.phone) next.phone = dict.ctErrPhone;
      }
      setErrors(next);
      if (Object.keys(next).length > 0) return;
    } else {
      setErrors({});
    }

    // Honeypot: if filled by a bot, pretend success and never send.
    if (values.companyWebsite.trim() !== '') {
      setStatus('success');
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch(`${apiUrl}/v1/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Insent-Client': 'web' },
        body: JSON.stringify({
          fullName: values.fullName,
          email: values.email,
          phone: values.phone,
          companyName: values.companyName,
          industry: values.industry,
          employees: values.employees,
          message: values.message,
          locale,
        }),
      });

      if (response.ok) {
        setStatus('success');
      } else if (response.status === 429) {
        setServerError(dict.ctErrRate);
        setStatus('error');
      } else {
        setServerError(dict.ctErrGeneric);
        setStatus('error');
      }
    } catch {
      setServerError(dict.ctErrGeneric);
      setStatus('error');
    }
  }

  if (status === 'success') {
    return (
      <div className="grid place-items-center rounded-xl border border-border bg-card p-10 text-center" role="status">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-primarySoft text-primary">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <h3 className="mt-5 text-lg font-semibold">{dict.ctSuccessTitle}</h3>
        <p className="mt-2 max-w-sm text-sm leading-6 text-textSecondary">{dict.ctSuccessSub}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={status === 'sending'}
      className="rounded-xl border border-border bg-card p-6"
    >
      {/* Honeypot field — must stay empty; hidden from humans. */}
      <div aria-hidden="true" className="h-0 w-0 overflow-hidden opacity-0">
        <label htmlFor="ct-companyWebsite">{dict.ctWebsite}</label>
        <input
          id="ct-companyWebsite"
          name="companyWebsite"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.companyWebsite}
          onChange={(event) => update('companyWebsite', event.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ct-name" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctName} <span className="font-normal text-textSecondary/80">({dict.ctOptional})</span>
          </label>
          <input
            id="ct-name"
            name="name"
            type="text"
            value={values.fullName}
            onChange={(event) => update('fullName', event.target.value)}
            placeholder={dict.ctNamePh}
            className={inputClass(false)}
          />
        </div>

        <div>
          <label htmlFor="ct-company" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctCompany} <span className="font-normal text-textSecondary/80">({dict.ctOptional})</span>
          </label>
          <input
            id="ct-company"
            name="company"
            type="text"
            value={values.companyName}
            onChange={(event) => update('companyName', event.target.value)}
            placeholder={dict.ctCompanyPh}
            className={inputClass(false)}
          />
        </div>

        <div>
          <label htmlFor="ct-email" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctEmail} <span aria-hidden="true" className="text-danger">*</span>
          </label>
          <input
            id="ct-email"
            name="email"
            type="email"
            dir="ltr"
            value={values.email}
            onChange={(event) => update('email', event.target.value)}
            placeholder={dict.ctEmailPh}
            className={inputClass(Boolean(errors.email))}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'ct-email-error' : undefined}
          />
          {errors.email && (
            <p id="ct-email-error" role="alert" className="mt-1.5 text-xs text-danger">
              {errors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="ct-phone" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctPhone} <span aria-hidden="true" className="text-danger">*</span>
          </label>
          <input
            id="ct-phone"
            name="phone"
            type="tel"
            dir="ltr"
            inputMode="tel"
            value={values.phone}
            onChange={(event) => update('phone', event.target.value)}
            placeholder={dict.ctPhonePh}
            className={inputClass(Boolean(errors.phone))}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={errors.phone ? 'ct-phone-error' : 'ct-phone-hint'}
          />
          {errors.phone ? (
            <p id="ct-phone-error" role="alert" className="mt-1.5 text-xs text-danger">
              {errors.phone}
            </p>
          ) : (
            <p id="ct-phone-hint" className="mt-1.5 text-xs text-textSecondary">
              {dict.ctPhoneHint}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="ct-industry" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctIndustry} <span className="font-normal text-textSecondary/80">({dict.ctOptional})</span>
          </label>
          <select
            id="ct-industry"
            name="industry"
            value={values.industry}
            onChange={(event) => update('industry', event.target.value)}
            className={inputClass(false)}
          >
            <option value="">{dict.ctSelectPh}</option>
            {industries.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ct-employees" className="mb-1.5 block text-xs font-medium text-textSecondary">
            {dict.ctEmployees} <span className="font-normal text-textSecondary/80">({dict.ctOptional})</span>
          </label>
          <select
            id="ct-employees"
            name="employees"
            value={values.employees}
            onChange={(event) => update('employees', event.target.value)}
            className={inputClass(false)}
          >
            <option value="">{dict.ctSelectPh}</option>
            {employees.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="ct-message" className="mb-1.5 block text-xs font-medium text-textSecondary">
          {dict.ctMessage} <span className="font-normal text-textSecondary/80">({dict.ctOptional})</span>
        </label>
        <textarea
          id="ct-message"
          name="message"
          rows={4}
          value={values.message}
          onChange={(event) => update('message', event.target.value)}
          placeholder={dict.ctMessagePh}
          className="w-full resize-y rounded-lg border border-border bg-card px-3.5 py-3 text-sm text-textPrimary transition-colors duration-150 placeholder:text-textSecondary/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      {serverError && (
        <p role="alert" className="mt-4 rounded-lg bg-[#FEF2F2] px-4 py-3 text-sm leading-6 text-[#B91C1C]">
          {serverError}
        </p>
      )}

      <div className="mt-6 flex justify-end">
        <button
          type="submit"
          disabled={status === 'sending'}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-white transition-colors duration-150 hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {status === 'sending' && (
            <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
              <path
                d="M12 2a10 10 0 0 1 10 10"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          )}
          {status === 'sending' ? dict.ctSending : dict.ctSubmit}
        </button>
      </div>
    </form>
  );
}
