import test from 'node:test';
import assert from 'node:assert/strict';

import { describeOverlap, findOverlap, findTickets } from '../src/overlap.js';

// Builds a record the way onPullRequest stores it
const record = (title, branch, files = []) => {
  const tickets = findTickets(title, branch);
  return { title, branch, tickets, ticket: tickets[0] ?? null, files };
};

// ---------- ticket keys ----------

test('finds a key in the title and in the branch name', () => {
  assert.deepEqual(findTickets('PROJ-1 Add login', 'feature/login'), ['PROJ-1']);
  assert.deepEqual(findTickets('Add login', 'feature/PROJ-1-login'), ['PROJ-1']);
});

test('a title and branch without a key carry no ticket', () => {
  assert.deepEqual(findTickets('Add login', 'feature/login'), []);
  assert.deepEqual(findTickets('(no title)', ''), []);
  assert.deepEqual(findTickets(undefined, undefined), []);
});

test('technical terms such as UTF-8, SHA-256 and ISO-8601 are not keys', () => {
  assert.deepEqual(findTickets('Read files as UTF-8', 'fix/encoding'), []);
  assert.deepEqual(findTickets('Use SHA-256 and ISO-8601 dates', 'feature/hashes'), []);
  assert.deepEqual(findTickets('Fix encoding', 'fix/utf-8-encoding'), []);
  assert.deepEqual(findTickets('Fix encoding', 'fix/UTF-8'), []);
});

test('a real key next to a technical term still counts', () => {
  assert.deepEqual(findTickets('PROJ-7 Read files as UTF-8', 'fix/encoding'), ['PROJ-7']);
});

test('every key counts, title first, each one once', () => {
  assert.deepEqual(findTickets('PROJ-1 and PROJ-2: login', 'feature/OPS-9-PROJ-1-login'), [
    'PROJ-1',
    'PROJ-2',
    'OPS-9',
  ]);
});

test('a lowercase key at the start of a branch name part counts', () => {
  assert.deepEqual(findTickets('Add login', 'feature/proj-1-login'), ['PROJ-1']);
  assert.deepEqual(findTickets('Add login', 'proj-1-login'), ['PROJ-1']);
  assert.deepEqual(findTickets('Add login', 'feature/Proj-1_login'), ['PROJ-1']);
  assert.deepEqual(findTickets('PROJ-1 Add login', 'feature/proj-1-login'), ['PROJ-1']);
});

test('lowercase words elsewhere are not keys', () => {
  // In a title
  assert.deepEqual(findTickets('Retry step-2 of the login', 'feature/retry'), []);
  assert.deepEqual(findTickets('proj-1 add login', 'feature/login'), []);
  // Later in a branch name part
  assert.deepEqual(findTickets('Retry', 'feature/retry-step-2'), []);
  assert.deepEqual(findTickets('Add login', 'feature/proj-1-login-2'), ['PROJ-1']);
});

test('known limit: a word and a number at the start of a branch name part read as a key', () => {
  // fix/login-2 has the same shape as feature/proj-1-login, so the rules cannot tell them apart
  assert.deepEqual(findTickets('Fix the login', 'fix/login-2'), ['LOGIN-2']);
});

test('a key counts at a word boundary only', () => {
  assert.deepEqual(findTickets('XPROJ-1a fix', 'feature/login'), []);
  assert.deepEqual(findTickets('myPROJ-1 fix', 'feature/login'), []);
  assert.deepEqual(findTickets('PROJ-12abc fix', 'feature/login'), []);
  assert.deepEqual(findTickets('A-1 fix', 'feature/login'), []);
  // Punctuation and underscores end a key
  assert.deepEqual(findTickets('[PROJ-1] fix (PROJ-2), PROJ-3.', 'feature/PROJ-4_login'), [
    'PROJ-1',
    'PROJ-2',
    'PROJ-3',
    'PROJ-4',
  ]);
});

// ---------- overlap between two pull requests ----------

test('two pull requests that change the same file overlap by files', () => {
  const a = record('Add login', 'feature/login', ['src/app.js', 'src/login.js']);
  const b = record('Add logout', 'feature/logout', ['src/app.js', 'src/logout.js']);
  const overlap = findOverlap(a, b);
  assert.deepEqual(overlap, { kind: 'files', files: ['src/app.js'] });
  assert.equal(describeOverlap(overlap), 'both change src/app.js');
});

test('two pull requests on the same ticket overlap, even with different files', () => {
  const a = record('PROJ-1 Add login', 'feature/login', ['src/login.js']);
  const b = record('Add login tests', 'feature/PROJ-1-tests', ['test/login.test.js']);
  const overlap = findOverlap(a, b);
  assert.deepEqual(overlap, { kind: 'ticket', ticket: 'PROJ-1' });
  assert.equal(describeOverlap(overlap), 'both work on PROJ-1');
});

test('different files and different tickets do not overlap', () => {
  const a = record('PROJ-1 Add login', 'feature/login', ['src/login.js']);
  const b = record('PROJ-2 Add logout', 'feature/logout', ['src/logout.js']);
  assert.equal(findOverlap(a, b), null);
});

test('pull requests without a ticket key do not overlap by ticket', () => {
  const a = record('Add login', 'feature/login', ['src/login.js']);
  const b = record('Add logout', 'feature/logout', ['src/logout.js']);
  assert.equal(a.ticket, null);
  assert.equal(findOverlap(a, b), null);
});

test('pull requests without a ticket key still overlap by files', () => {
  const a = record('Add login', 'feature/login', ['src/app.js']);
  const b = record('Add logout', 'feature/logout', ['src/app.js']);
  assert.deepEqual(findOverlap(a, b), { kind: 'files', files: ['src/app.js'] });
});

test('one shared key is enough, and it need not be the first', () => {
  const a = record('PROJ-1 PROJ-2 Add login', 'feature/login');
  const b = record('PROJ-3 Follow-up', 'feature/PROJ-2-follow-up');
  assert.deepEqual(findOverlap(a, b), { kind: 'ticket', ticket: 'PROJ-2' });
});

test('a lowercase branch key matches a key in capitals', () => {
  const a = record('Add login', 'feature/proj-1-login');
  const b = record('PROJ-1 Add login tests', 'feature/tests');
  assert.deepEqual(findOverlap(a, b), { kind: 'ticket', ticket: 'PROJ-1' });
});

test('two pull requests that both mention UTF-8 do not overlap', () => {
  const a = record('Read files as UTF-8', 'fix/read', ['src/read.js']);
  const b = record('Write files as UTF-8', 'fix/write', ['src/write.js']);
  assert.equal(findOverlap(a, b), null);
});

test('a shared ticket comes before shared files', () => {
  const a = record('PROJ-1 Add login', 'feature/login', ['src/app.js']);
  const b = record('PROJ-1 Add tests', 'feature/tests', ['src/app.js']);
  assert.deepEqual(findOverlap(a, b), { kind: 'ticket', ticket: 'PROJ-1' });
});

test('overlap is the same in both directions', () => {
  const a = record('PROJ-1 Add login', 'feature/login', ['src/login.js']);
  const b = record('Add tests', 'feature/PROJ-1-tests', ['src/tests.js']);
  assert.deepEqual(findOverlap(a, b), findOverlap(b, a));
});

test('records saved before `tickets` existed still match', () => {
  const old = { ticket: 'PROJ-1', files: ['src/login.js'] };
  const oldWithoutTicket = { ticket: null, files: ['src/app.js'] };
  const current = record('PROJ-1 PROJ-2 Add tests', 'feature/tests', ['src/app.js']);
  assert.deepEqual(findOverlap(old, current), { kind: 'ticket', ticket: 'PROJ-1' });
  assert.deepEqual(findOverlap(current, old), { kind: 'ticket', ticket: 'PROJ-1' });
  assert.deepEqual(findOverlap(old, { ...old }), { kind: 'ticket', ticket: 'PROJ-1' });
  assert.deepEqual(findOverlap(oldWithoutTicket, current), { kind: 'files', files: ['src/app.js'] });
  assert.equal(findOverlap(old, oldWithoutTicket), null);
});

// ---------- wording ----------

test('the file reason names up to three files', () => {
  assert.equal(
    describeOverlap({ kind: 'files', files: ['a', 'b', 'c'] }),
    'both change a, b, c'
  );
  assert.equal(
    describeOverlap({ kind: 'files', files: ['a', 'b', 'c', 'd'] }),
    'both change a, b, c and more'
  );
});
