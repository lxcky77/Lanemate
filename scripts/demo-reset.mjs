#!/usr/bin/env node
// Puts the Lanemate demo repository into a clean state for a demo run.
//
//   node scripts/demo-reset.mjs                 clean up and prepare the two demo branches
//   node scripts/demo-reset.mjs --open-first    ...and open the first pull request
//   node scripts/demo-reset.mjs --open-both     ...and open both (for an unattended check)
//   node scripts/demo-reset.mjs --status        only list open pull requests and their comments
//
// It declines EVERY open pull request in the repository, so point it only at a demo repository.
// For any repository other than the default (lxcky/lanemate-demo) the reset refuses to run
// unless you also pass --yes-decline-all. --status only reads and needs no flag.
//
// Needs a Bitbucket-scoped Atlassian API token (read and write on repositories and pull requests):
//   BITBUCKET_EMAIL       your Atlassian account email
//   BITBUCKET_API_TOKEN   the token
// Optional: BITBUCKET_WORKSPACE (default lxcky), BITBUCKET_REPO (default lanemate-demo).

const DEFAULT_WORKSPACE = 'lxcky';
const DEFAULT_REPO = 'lanemate-demo';
const workspace = process.env.BITBUCKET_WORKSPACE || DEFAULT_WORKSPACE;
const repo = process.env.BITBUCKET_REPO || DEFAULT_REPO;
const email = process.env.BITBUCKET_EMAIL;
const token = process.env.BITBUCKET_API_TOKEN;
const args = new Set(process.argv.slice(2));

const SHARED_FILE = 'src/checkout.js';
const DEMO_PRS = [
  {
    branch: 'feature/SHOP-12-discount-codes',
    title: 'SHOP-12 Add discount codes to checkout',
    files: (stamp) => ({
      [SHARED_FILE]: checkoutSource(stamp, '  total = applyDiscount(total, cart.discountCode);\n'),
      'src/discount.js': `// Discount codes (${stamp})\nexport const applyDiscount = (total, code) => (code === 'WELCOME10' ? total * 0.9 : total);\n`,
    }),
  },
  {
    branch: 'fix/SHOP-19-rounding-bug',
    title: 'SHOP-19 Fix rounding of the checkout total',
    files: (stamp) => ({
      [SHARED_FILE]: checkoutSource(stamp, '  total = Math.round(total * 100) / 100;\n'),
    }),
  },
];

function checkoutSource(stamp, extraLine = '') {
  return (
    `// Checkout total (${stamp})\n` +
    'export const checkoutTotal = (cart) => {\n' +
    '  let total = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0);\n' +
    extraLine +
    '  return total;\n' +
    '};\n'
  );
}

if (!email || !token) {
  console.error('Set BITBUCKET_EMAIL and BITBUCKET_API_TOKEN first (see the top of this file).');
  process.exit(1);
}

// The reset declines every open pull request, so any repository other than the demo
// repository needs an explicit yes. This runs before the first network call. Bitbucket
// treats workspace and repository names as case-insensitive, so the comparison does too.
const isDefaultRepository =
  workspace.toLowerCase() === DEFAULT_WORKSPACE && repo.toLowerCase() === DEFAULT_REPO;
if (!args.has('--status') && !isDefaultRepository && !args.has('--yes-decline-all')) {
  console.error(
    `Refusing to reset ${workspace}/${repo}: it is not the default demo repository ` +
      `(${DEFAULT_WORKSPACE}/${DEFAULT_REPO}).\n` +
      `The reset declines EVERY open pull request in ${workspace}/${repo}, deletes the demo ` +
      `branches and commits to the main branch.\n` +
      'If that is what you want, run it again with --yes-decline-all. Nothing was changed.'
  );
  process.exit(1);
}

const base =`https://api.bitbucket.org/2.0/repositories/${workspace}/${repo}`;
const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;

async function bitbucket(path, { method = 'GET', json, form, allow = [] } = {}) {
  const headers = { Authorization: auth, Accept: 'application/json' };
  let body;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = new URLSearchParams(form);
  }
  const res = await fetch(path.startsWith('http') ? path : `${base}${path}`, { method, headers, body });
  if (!res.ok && !allow.includes(res.status)) {
    throw new Error(`${method} ${path} failed with ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function listAll(path) {
  const values = [];
  let next = path;
  while (next) {
    const { data } = await bitbucket(next);
    values.push(...(data.values || []));
    next = data.next;
  }
  return values;
}

const openPullRequests = () => listAll('/pullrequests?state=OPEN&pagelen=50');

async function showStatus() {
  const prs = await openPullRequests();
  if (prs.length === 0) {
    console.log('No open pull requests.');
    return;
  }
  for (const pr of prs) {
    console.log(`#${pr.id} ${pr.title} (${pr.source.branch.name})`);
    const comments = await listAll(`/pullrequests/${pr.id}/comments?pagelen=50`);
    for (const comment of comments) {
      console.log(`    ${comment.user?.display_name || 'unknown'}: ${comment.content?.raw}`);
    }
  }
}

async function openPullRequest({ branch, title }, destination) {
  const { data } = await bitbucket('/pullrequests', {
    method: 'POST',
    json: {
      title,
      source: { branch: { name: branch } },
      destination: { branch: { name: destination } },
    },
  });
  console.log(`Opened pull request #${data.id}: ${data.links.html.href}`);
}

async function reset() {
  const { data: repository } = await bitbucket('');
  const main = repository.mainbranch.name;
  console.log(`Resetting ${workspace}/${repo} (main branch: ${main})`);

  for (const pr of await openPullRequests()) {
    await bitbucket(`/pullrequests/${pr.id}/decline`, { method: 'POST' });
    console.log(`Declined pull request #${pr.id} (${pr.title})`);
  }

  for (const { branch } of DEMO_PRS) {
    const { status } = await bitbucket(`/refs/branches/${encodeURIComponent(branch)}`, {
      method: 'DELETE',
      allow: [404],
    });
    if (status !== 404) console.log(`Deleted branch ${branch}`);
  }

  // A new stamp on every run, so each branch always differs from main
  const stamp = `demo run ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`;

  // Put the shared file back to its starting state on main
  await bitbucket('/src', {
    method: 'POST',
    form: { [SHARED_FILE]: checkoutSource(stamp), branch: main, message: 'Reset checkout for the demo' },
  });
  const { data: mainRef } = await bitbucket(`/refs/branches/${encodeURIComponent(main)}`);
  const parent = mainRef.target.hash;

  for (const pr of DEMO_PRS) {
    await bitbucket('/src', {
      method: 'POST',
      form: { ...pr.files(stamp), branch: pr.branch, parents: parent, message: pr.title },
    });
    console.log(`Prepared branch ${pr.branch}`);
  }

  if (args.has('--open-first') || args.has('--open-both')) await openPullRequest(DEMO_PRS[0], main);
  if (args.has('--open-both')) await openPullRequest(DEMO_PRS[1], main);

  console.log('Done. The repository is ready for a demo run.');
}

try {
  await (args.has('--status') ? showStatus() : reset());
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
