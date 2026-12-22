import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const workerDir = resolve(__dirname, '..');
const repoRoot = resolve(workerDir, '../..');
const wranglerTomlPath = resolve(workerDir, 'wrangler.toml');
const devVarsPath = resolve(workerDir, '.dev.vars');
const rootEnvPath = resolve(repoRoot, '.env');

const PLACEHOLDER_DB_ID = '00000000-0000-0000-0000-000000000000';
const DEFAULT_WORKER_URL = 'https://matchup-push.tennis-weekend-id.workers.dev';
const DEFAULT_VAPID_SUBJECT = 'https://tennis-weekend-id.github.io/matchup/';
const DB_NAME = 'matchup-push';

function runWrangler(args, options = {}) {
  const isWin = process.platform === 'win32';
  const localBin = resolve(
    workerDir,
    'node_modules',
    '.bin',
    isWin ? 'wrangler.cmd' : 'wrangler'
  );
  const cmd = existsSync(localBin) ? localBin : isWin ? 'npx.cmd' : 'npx';
  const finalArgs = existsSync(localBin) ? args : ['wrangler', ...args];
  return spawnSync(cmd, finalArgs, {
    cwd: workerDir,
    encoding: 'utf8',
    shell: isWin,
    stdio: options.inherit ? 'inherit' : 'pipe',
    input: options.input,
  });
}

function parseKeyValueFile(filePath) {
  const map = new Map();
  if (!existsSync(filePath)) return map;
  const content = readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    map.set(key, val);
  }
  return map;
}

function ensureLoggedIn() {
  console.log('\n[1/5] Checking Cloudflare login...');
  const check = runWrangler(['whoami']);
  const output = `${check.stdout ?? ''}\n${check.stderr ?? ''}`;
  const isAuthenticated =
    check.status === 0 &&
    /you are logged in/i.test(output) &&
    !/not authenticated|not logged in/i.test(output);

  if (isAuthenticated) {
    const emailMatch = output.match(/associated with the email\s+([^\s.]+@[^\s.]+(?:\.[^\s.]+)*)/i);
    console.log(
      emailMatch
        ? `Logged in to Cloudflare as ${emailMatch[1]}.`
        : 'Logged in to Cloudflare.'
    );
    return;
  }

  console.log('Not logged in yet — opening Cloudflare OAuth login in your browser...');
  const login = runWrangler(['login'], { inherit: true });
  if (login.status !== 0) {
    throw new Error('Cloudflare login failed or was cancelled.');
  }
}

function ensureD1Database() {
  console.log('\n[2/5] Ensuring Cloudflare D1 database exists...');
  const toml = readFileSync(wranglerTomlPath, 'utf8');
  const existingMatch = toml.match(/database_id\s*=\s*"([^"]+)"/);
  const existingId = existingMatch?.[1];

  if (existingId && existingId !== PLACEHOLDER_DB_ID) {
    console.log(`Using configured database_id in wrangler.toml: ${existingId}`);
    return existingId;
  }

  let databaseId = null;

  // Check if matchup-push already exists on the account
  const listRes = runWrangler(['d1', 'list', '--json']);
  if (listRes.status === 0 && listRes.stdout) {
    try {
      const databases = JSON.parse(listRes.stdout);
      const found = databases.find((db) => db.name === DB_NAME);
      if (found?.uuid) {
        databaseId = found.uuid;
        console.log(`Found existing D1 database "${DB_NAME}": ${databaseId}`);
      }
    } catch {
      // Fall through to create
    }
  }

  if (!databaseId) {
    console.log(`Creating D1 database "${DB_NAME}"...`);
    const createRes = runWrangler(['d1', 'create', DB_NAME]);
    const combined = `${createRes.stdout ?? ''}\n${createRes.stderr ?? ''}`;
    if (createRes.status !== 0) {
      throw new Error(`Failed to create D1 database:\n${combined}`);
    }
    const idMatch = combined.match(
      /database_id\s*=\s*"([0-9a-f-]{36})"|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
    );
    databaseId = idMatch?.[1] ?? idMatch?.[2] ?? null;
    if (!databaseId) {
      throw new Error(
        `Created D1 database, but could not parse database_id from output:\n${combined}`
      );
    }
    console.log(`Created D1 database "${DB_NAME}": ${databaseId}`);
  }

  const updatedToml = toml.replace(
    /database_id\s*=\s*"[^"]+"/,
    `database_id = "${databaseId}"`
  );
  writeFileSync(wranglerTomlPath, updatedToml, 'utf8');
  console.log('Updated database_id in workers/push-worker/wrangler.toml.');
  return databaseId;
}

function applySchema() {
  console.log('\n[3/5] Applying D1 schema (schema.sql)...');
  const res = runWrangler(
    ['d1', 'execute', DB_NAME, '--remote', '--file=./schema.sql', '--yes'],
    { inherit: true }
  );
  if (res.status !== 0) {
    throw new Error('Failed to apply schema.sql to remote D1 database.');
  }
}

function deployWorker() {
  console.log('\n[4/5] Deploying Cloudflare Worker...');
  const res = runWrangler(['deploy']);
  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  process.stdout.write(res.stdout ?? '');
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    throw new Error('Worker deployment failed.');
  }

  const urlMatch = combined.match(/https:\/\/matchup-push\.[a-z0-9-]+\.workers\.dev/i);
  return urlMatch?.[0] ?? DEFAULT_WORKER_URL;
}

function uploadSecrets() {
  console.log('\n[5/5] Uploading VAPID secrets to Cloudflare Worker...');
  const vars = parseKeyValueFile(devVarsPath);
  const publicKey = vars.get('VAPID_PUBLIC_KEY');
  const privateKey = vars.get('VAPID_PRIVATE_KEY');
  const subject = vars.get('VAPID_SUBJECT') || DEFAULT_VAPID_SUBJECT;

  if (!publicKey || !privateKey) {
    throw new Error(
      'Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY in workers/push-worker/.dev.vars. Run "npm run generate:vapid" first.'
    );
  }

  for (const [name, value] of [
    ['VAPID_PUBLIC_KEY', publicKey],
    ['VAPID_PRIVATE_KEY', privateKey],
    ['VAPID_SUBJECT', subject],
  ]) {
    console.log(`  Putting secret ${name}...`);
    const res = runWrangler(['secret', 'put', name], { input: `${value}\n` });
    if (res.status !== 0) {
      throw new Error(
        `Failed to upload secret ${name}:\n${res.stdout ?? ''}\n${res.stderr ?? ''}`
      );
    }
  }

  return { publicKey };
}

async function verifyAndFinish(deployedUrl, publicKey) {
  try {
    const healthRes = await fetch(`${deployedUrl}/health`);
    const body = await healthRes.text();
    console.log(`\nHealth check (${deployedUrl}/health): ${healthRes.status} ${body}`);
  } catch (err) {
    console.warn(`\nCould not verify ${deployedUrl}/health automatically:`, err);
  }

  // Ensure root .env has the exact deployed URL & public key
  if (existsSync(rootEnvPath)) {
    let envContent = readFileSync(rootEnvPath, 'utf8');
    const upsert = (content, key, val) => {
      const re = new RegExp(`^${key}=.*$`, 'm');
      if (re.test(content)) return content.replace(re, `${key}=${val}`);
      return `${content.trimEnd()}\n${key}=${val}\n`;
    };
    envContent = upsert(envContent, 'VITE_PUSH_WORKER_URL', deployedUrl);
    envContent = upsert(envContent, 'VITE_VAPID_PUBLIC_KEY', publicKey);
    writeFileSync(rootEnvPath, envContent, 'utf8');
  }

  console.log('\n============================================================');
  console.log('Cloudflare Worker setup complete!');
  console.log('Add these 2 secrets in GitHub Repo -> Settings -> Secrets -> Actions:');
  console.log(`  VITE_PUSH_WORKER_URL  = ${deployedUrl}`);
  console.log(`  VITE_VAPID_PUBLIC_KEY = ${publicKey}`);
  console.log('============================================================\n');
}

async function main() {
  ensureLoggedIn();
  ensureD1Database();
  applySchema();
  const deployedUrl = deployWorker();
  const { publicKey } = uploadSecrets();
  await verifyAndFinish(deployedUrl, publicKey);
}

main().catch((err) => {
  console.error('\nSetup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
