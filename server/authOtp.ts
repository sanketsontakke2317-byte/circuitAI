import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

interface OtpRecord {
  otpHash: string;
  salt: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  maxAttempts: number;
  verified: boolean;
  verificationToken: string | null;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_ATTEMPTS = 5;

const otpStore = new Map<string, OtpRecord>();

function hashOtp(otp: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(otp).digest('hex');
}

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) {
    throw new Error(
      'SMTP email service is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in your .env file.'
    );
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendPasswordResetOtp(
  rawEmail: string
): Promise<{ ok: true; cooldownSeconds: number } | { ok: false; status: number; error: string; retryAfterSeconds?: number }> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }

  const existing = otpStore.get(email);
  const now = Date.now();
  if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
    return {
      ok: false,
      status: 429,
      error: `Please wait ${retryAfterSeconds}s before requesting another verification code.`,
      retryAfterSeconds,
    };
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtp(otp, salt);

  try {
    const transporter = createSmtpTransporter();
    const fromAddress = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim();

    await transporter.sendMail({
      from: `"CircuitAI Security" <${fromAddress}>`,
      to: email,
      subject: 'CircuitAI Password Reset Verification Code',
      text: `Your CircuitAI verification code is: ${otp}\n\nThis code will expire in 5 minutes. If you did not request a password reset, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #1d4ed8; margin: 0 0 12px;">CircuitAI Password Reset</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.5;">
            Use the 6-digit verification code below to reset your password:
          </p>
          <div style="margin: 20px 0; padding: 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1e40af;">
            ${otp}
          </div>
          <p style="color: #64748b; font-size: 12px;">
            This code expires in <strong>5 minutes</strong>. Never share this code with anyone.
          </p>
        </div>
      `,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to send verification email.';
    return { ok: false, status: 500, error: message };
  }

  otpStore.set(email, {
    otpHash,
    salt,
    expiresAt: now + OTP_TTL_MS,
    lastSentAt: now,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    verified: false,
    verificationToken: null,
  });

  return { ok: true, cooldownSeconds: 30 };
}

export function verifyPasswordResetOtp(
  rawEmail: string,
  rawOtp: string
): { ok: true; verificationToken: string } | { ok: false; status: number; error: string } {
  const email = rawEmail.trim().toLowerCase();
  const otp = rawOtp.trim();

  const record = otpStore.get(email);
  if (!record) {
    return { ok: false, status: 400, error: 'No verification code found. Please request a new code.' };
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(email);
    return { ok: false, status: 400, error: 'Verification code has expired. Please request a new code.' };
  }

  if (record.attempts >= record.maxAttempts) {
    otpStore.delete(email);
    return { ok: false, status: 429, error: 'Too many incorrect attempts. Please request a new verification code.' };
  }

  const candidateHash = hashOtp(otp, record.salt);
  if (candidateHash !== record.otpHash) {
    record.attempts += 1;
    const remaining = record.maxAttempts - record.attempts;
    if (remaining <= 0) {
      otpStore.delete(email);
      return { ok: false, status: 429, error: 'Too many incorrect attempts. Please request a new verification code.' };
    }
    return {
      ok: false,
      status: 400,
      error: `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  const verificationToken = crypto.randomBytes(24).toString('hex');
  record.verified = true;
  record.verificationToken = verificationToken;
  return { ok: true, verificationToken };
}

export function consumeResetVerificationToken(rawEmail: string, token: string): boolean {
  const email = rawEmail.trim().toLowerCase();
  const record = otpStore.get(email);
  if (!record || !record.verified || !record.verificationToken) return false;
  if (Date.now() > record.expiresAt + 5 * 60 * 1000) {
    otpStore.delete(email);
    return false;
  }
  if (record.verificationToken !== token) return false;
  otpStore.delete(email);
  return true;
}
