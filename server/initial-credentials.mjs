const DEFAULT_INITIAL_PASSWORD = '1234';
const MAX_INITIAL_PASSWORD_LENGTH = 128;
const PRODUCTION_MINIMUM_LENGTH = 12;

export function getInitialAccountPassword({ override, env = process.env } = {}) {
  const password = override || env.INITIAL_ACCOUNT_PASSWORD;
  const isVercelDeployment = env.VERCEL === '1';

  if (!password && isVercelDeployment) {
    throw new Error('Set INITIAL_ACCOUNT_PASSWORD in Vercel before initializing the database.');
  }

  const resolvedPassword = password || DEFAULT_INITIAL_PASSWORD;
  const minimumLength = isVercelDeployment ? PRODUCTION_MINIMUM_LENGTH : 4;
  const length = Array.from(resolvedPassword).length;
  if (length < minimumLength || length > MAX_INITIAL_PASSWORD_LENGTH) {
    throw new Error(
      `INITIAL_ACCOUNT_PASSWORD must be between ${minimumLength} and ${MAX_INITIAL_PASSWORD_LENGTH} characters.`
    );
  }

  return resolvedPassword;
}

export function validateSuperuserInitialPassword(password, env = process.env) {
  const minimumLength = env.VERCEL === '1' ? PRODUCTION_MINIMUM_LENGTH : 8;
  const length = Array.from(password).length;
  if (length < minimumLength || length > MAX_INITIAL_PASSWORD_LENGTH) {
    throw new Error(
      `SUPERUSER_INITIAL_PASSWORD must be between ${minimumLength} and ${MAX_INITIAL_PASSWORD_LENGTH} characters.`
    );
  }
}
