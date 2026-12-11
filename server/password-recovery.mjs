import { randomInt } from 'node:crypto';

export const PASSWORD_RECOVERY_CODE_TTL_MS = 10 * 60 * 1000;
export const PASSWORD_RECOVERY_CODE_LENGTH = 8;
export const PASSWORD_RECOVERY_MAX_ATTEMPTS = 5;
export const PASSWORD_RECOVERY_RATE_WINDOW_MS = 60 * 60 * 1000;
export const PASSWORD_RECOVERY_ACCOUNT_LIMIT = 3;
export const PASSWORD_RECOVERY_IP_LIMIT = 20;
export const PASSWORD_RECOVERY_RESEND_DELAY_MS = 60 * 1000;
export const PASSWORD_RECOVERY_MESSAGE =
  'If an account matches, a recovery code has been sent to its registered email address.';
export const PASSWORD_RECOVERY_INVALID_MESSAGE = 'The recovery code is invalid or expired.';

export function createPasswordRecoveryCode() {
  return randomInt(0, 10 ** PASSWORD_RECOVERY_CODE_LENGTH)
    .toString()
    .padStart(PASSWORD_RECOVERY_CODE_LENGTH, '0');
}

export async function sendPasswordRecoveryCode({ to, code }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    throw new Error('Password recovery email is not configured.');
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Your FLi Pinnacle password recovery code',
      text: `Your FLi Pinnacle password recovery code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`
    })
  });
  if (!response.ok) {
    throw new Error(`Password recovery email provider returned ${response.status}.`);
  }
}
