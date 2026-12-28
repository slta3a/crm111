import { z } from 'zod';
import { normalizeEgyptianPhone } from '@insent/shared';

/** Password policy: ≥10 chars, letters + digits, not a common password. */
export const PASSWORD_MIN = 10;
const COMMON_PASSWORDS = new Set([
  'password', 'password1', '123456789', '1234567890', 'qwerty123',
  'insent123', 'insent2026', 'letmein123', 'abcd123456', 'a123456789',
]);

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN, { message: `Password must be at least ${PASSWORD_MIN} characters` })
  .max(128)
  .refine((v) => /[A-Za-z\u0600-\u06FF]/.test(v), 'Password must contain letters')
  .refine((v) => /\d/.test(v), 'Password must contain at least one digit')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'This password is too common');

export const EmailSchema = z.string().email().max(255).toLowerCase();

export const PhoneSchema = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || normalizeEgyptianPhone(v) !== null, {
    message: 'Invalid Egyptian mobile number',
  });

export const RegisterSchema = z.object({
  companyName: z.string().min(2).max(120),
  fullName: z.string().min(2).max(120),
  email: EmailSchema,
  phone: PhoneSchema,
  password: PasswordSchema,
  locale: z.enum(['ar', 'en']).default('ar'),
});

export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(128),
  /** required when the same email exists in multiple workspaces */
  workspaceId: z.string().optional(),
});

export const MfaLoginSchema = z.object({
  mfaToken: z.string().min(10),
  code: z.string().regex(/^\d{6}$/, '6-digit code required'),
});

export const ForgotPasswordSchema = z.object({ email: EmailSchema });

export const ResetPasswordSchema = z.object({
  token: z.string().min(20),
  password: PasswordSchema,
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: PasswordSchema,
});

export const Enable2faSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export const Disable2faSchema = z.object({
  password: z.string().min(1),
  code: z.string().regex(/^\d{6}$/),
});

export type RegisterDto = z.infer<typeof RegisterSchema>;
export type LoginDto = z.infer<typeof LoginSchema>;
