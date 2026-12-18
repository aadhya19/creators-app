/** Client-side mirrors of the server's rules, for instant feedback. The server stays the source of truth. */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Za-z]/.test(password)) return 'Password must include a letter.';
  if (!/\d/.test(password)) return 'Password must include a number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include a symbol.';
  return null;
}

export const PASSWORD_HINT = 'Use 8 or more characters with a mix of letters, numbers & symbols.';

export function usernameProblem(username: string): string | null {
  if (username.length < 3) return 'Username must be at least 3 characters.';
  if (username.length > 30) return 'Username must be at most 30 characters.';
  if (!/^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$/.test(username)) return 'Use lowercase letters, numbers, dots and underscores.';
  return null;
}

/** Normalises free text into a username candidate: "Aanya Kapoor" → "aanya.kapoor". */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9._]+/g, '.')
    .replace(/^[._]+|[._]+$/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, 30);
