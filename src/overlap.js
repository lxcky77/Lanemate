// The overlap rules: which Jira ticket keys a pull request carries, and whether and why two
// pull requests overlap. Pure functions with no Forge imports, so they run under `npm test`.

// A key is a project prefix, a hyphen and a number: PROJ-1. It must stand alone, so "XPROJ-1"
// and "PROJ-1a" carry no key. The look-arounds are used instead of \b because \b treats "_" as
// part of a word, and "PROJ-1_login" is a common branch name.
const KEY = '[A-Za-z][A-Za-z0-9]+-\\d+';
const ALONE_BEFORE = '(?<![A-Za-z0-9])';
const ALONE_AFTER = '(?![A-Za-z0-9])';

// Written in capitals, a key counts anywhere in the title or the branch name.
const UPPERCASE_KEY = new RegExp(`${ALONE_BEFORE}[A-Z][A-Z0-9]+-\\d+${ALONE_AFTER}`, 'g');

// In any other letter case, a key counts only in the branch name, and only at the start of the
// branch name or right after a "/": feature/proj-1-login carries PROJ-1. That is where Jira and
// Bitbucket put the key. Without this limit every "word-number" would be a key, such as "step-2"
// in feature/retry-step-2. Titles are ordinary sentences, so there only capitals count.
const BRANCH_START_KEY = new RegExp(`(?:^|/)(${KEY})${ALONE_AFTER}`, 'g');

// Technical terms that look like keys: UTF-8, SHA-256, ISO-8601. A short list of well-known
// prefixes is simpler and more predictable than guessing from the text around the match. The
// price is that a Jira project with one of these prefixes is not recognised.
const NOT_PROJECTS = new Set([
  'AES', 'BASE', 'CP', 'CVE', 'CWE', 'ECMA', 'GMT', 'HTTP', 'IEEE', 'ISO', 'MD', 'PEP', 'RFC',
  'RSA', 'SHA', 'SSL', 'TLS', 'UCS', 'UTC', 'UTF', 'WCAG',
]);

const isTicket = (key) => !NOT_PROJECTS.has(key.slice(0, key.lastIndexOf('-')));

// Returns every ticket key of a pull request in capitals, each one once: the keys of the title
// first, then those of the branch name.
export const findTickets = (title, branch) => {
  const found = [
    ...(title || '').matchAll(UPPERCASE_KEY),
    ...(branch || '').matchAll(UPPERCASE_KEY),
  ].map((match) => match[0]);
  for (const match of (branch || '').matchAll(BRANCH_START_KEY)) {
    found.push(match[1].toUpperCase());
  }
  return [...new Set(found)].filter(isTicket);
};

// Records saved before `tickets` existed hold only `ticket`
const ticketsOf = (record) => {
  if (Array.isArray(record.tickets)) return record.tickets;
  return record.ticket ? [record.ticket] : [];
};

// Decides whether two pull request records overlap. Returns
//   { kind: 'ticket', ticket }  when they share a ticket key (the first shared key),
//   { kind: 'files', files }    when they change the same files (all shared paths),
//   null                        when they do not overlap.
// A shared ticket comes before shared files.
export const findOverlap = (a, b) => {
  const otherTickets = ticketsOf(b);
  const ticket = ticketsOf(a).find((key) => otherTickets.includes(key));
  if (ticket) return { kind: 'ticket', ticket };

  const otherFiles = b.files || [];
  const files = (a.files || []).filter((file) => otherFiles.includes(file));
  return files.length > 0 ? { kind: 'files', files } : null;
};

// The short reason shown in a warning comment
export const describeOverlap = (overlap) => {
  if (overlap.kind === 'ticket') return `both work on ${overlap.ticket}`;
  const more = overlap.files.length > 3 ? ' and more' : '';
  return `both change ${overlap.files.slice(0, 3).join(', ')}${more}`;
};
