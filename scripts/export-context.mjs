import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = process.cwd();
const CACHE_DIR = path.join(REPO_ROOT, '.cache');
const LOCAL_OUT = path.join(CACHE_DIR, 'smoker-app-context.md');

const CANDIDATE_CONFIG_FILES = [
  'app.json',
  'app.config.js',
  'app.config.ts',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'vite.config.ts',
  'vite.config.js',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'vercel.json',
  'netlify.toml',
  'firebase.json',
  'docker-compose.yml',
  'public/manifest.webmanifest',
  '.github/workflows/deploy.yml',
  '.github/workflows/supabase-keepalive.yml',
];

function runGit(args) {
  try {
    return execSync(`git ${args}`, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function isSecretEnvFile(filePath) {
  const base = path.posix.basename(filePath);
  if (base === '.env.example') return false;
  return base === '.env' || base.startsWith('.env.');
}

function formatDenverTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} ${map.timeZoneName}`;
}

function redactLiteralTokensOnly(content) {
  return content
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/gh[pousr]_[A-Za-z0-9_]+/g, '[REDACTED]')
    .replace(
      /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
      '[REDACTED]'
    );
}

function redactSecrets(content) {
  const secretKeyPattern = /\b(SECRET|PASSWORD|TOKEN|API_KEY|APIKEY|PRIVATE_KEY)\b/i;

  return content
    .split(/\r?\n/)
    .map((line) => {
      let out = redactLiteralTokensOnly(line);

      if (!secretKeyPattern.test(out)) return out;

      // Preserve ${ENV_VAR} and ${{ ... }} placeholders
      if (/\$\{\{?[^}]+\}?\}/.test(out)) return out;

      // Preserve GitHub Actions permission declarations (e.g., id-token: write)
      if (/^\s*id-token\s*:\s*(read|write|none)\s*$/i.test(out)) return out;

      // Redact YAML/JSON/env/header literal values
      out = out.replace(
        /((?:SECRET|PASSWORD|TOKEN|API_KEY|APIKEY|PRIVATE_KEY)[^:=\s]*\s*[:=]\s*)(["']?)([^"'\s,;]+)(\2)/gi,
        (_m, prefix, quote) => `${prefix}${quote}[REDACTED]${quote}`
      );
      return out;
    })
    .join('\n');
}

function buildTreeLines(files) {
  const root = { dirs: new Map(), files: [] };
  for (const file of files) {
    const segments = file.split('/');
    let node = root;
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i];
      if (!node.dirs.has(seg)) {
        node.dirs.set(seg, { dirs: new Map(), files: [] });
      }
      node = node.dirs.get(seg);
    }
    node.files.push(segments[segments.length - 1]);
  }

  const lines = [];
  function walk(node, prefix) {
    const dirNames = Array.from(node.dirs.keys()).sort((a, b) => a.localeCompare(b));
    const fileNames = [...node.files].sort((a, b) => a.localeCompare(b));
    const entries = [
      ...dirNames.map((name) => ({ name, isDir: true, node: node.dirs.get(name) })),
      ...fileNames.map((name) => ({ name, isDir: false })),
    ];

    entries.forEach((entry, idx) => {
      const isLast = idx === entries.length - 1;
      const connector = isLast ? '└── ' : '├── ';
      const nextPrefix = prefix + (isLast ? '    ' : '│   ');
      lines.push(`${prefix}${connector}${entry.name}${entry.isDir ? '/' : ''}`);
      if (entry.isDir) walk(entry.node, nextPrefix);
    });
  }

  walk(root, '');
  return lines.join('\n');
}

function extractRoutesAndServices(files) {
  const fileRoutes = files.filter((f) =>
    /^(src\/app|app|pages|src\/pages)\/.*\.(tsx|ts|jsx|js)$/.test(f) &&
    !/\/_/.test(f)
  );
  const apiRoutes = files.filter((f) =>
    /^(app\/api|src\/app\/api|pages\/api|src\/pages\/api|api)\//.test(f)
  );

  const lines = [];
  if (fileRoutes.length > 0) {
    lines.push('### File-Based Routes');
    for (const r of fileRoutes) lines.push(`- \`${r}\``);
  }
  if (apiRoutes.length > 0) {
    lines.push('### API Routes');
    for (const r of apiRoutes) lines.push(`- \`${r}\``);
  }

  // State-driven SPA screens / modals
  if (fs.existsSync(path.join(REPO_ROOT, 'src/App.tsx'))) {
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
    const screenUnion = appSrc.match(/type\s+ScreenView\s*=\s*([^;]+);/);
    lines.push('### State-Driven Screens (`src/App.tsx`)');
    if (screenUnion) {
      lines.push(`- \`ScreenView = ${screenUnion[1].trim()}\``);
    }
    const screenComponents = files.filter(
      (f) => f.startsWith('src/components/') && /(Dashboard|Screen|Modal)\.tsx$/.test(f)
    );
    for (const c of screenComponents) lines.push(`- \`${c}\``);
  }

  const serviceModules = files.filter((f) =>
    ['src/supabaseSync.ts', 'src/weather.ts', 'src/reminders.ts', 'src/storage.ts'].includes(f)
  );
  if (serviceModules.length > 0) {
    lines.push('### External Service / Persistence Modules');
    for (const s of serviceModules) lines.push(`- \`${s}\``);
  }

  return lines.join('\n') || '_No routes detected._';
}

function langForFile(filePath) {
  if (filePath.endsWith('.json') || filePath.endsWith('.webmanifest')) return 'json';
  if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return 'yaml';
  if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) return 'ts';
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'js';
  if (filePath.endsWith('.md')) return 'markdown';
  return '';
}

function findGoogleDriveRoot() {
  if (process.env.SMOKER_CONTEXT_OUT) {
    return { mode: 'explicit', outPath: process.env.SMOKER_CONTEXT_OUT };
  }

  const candidates = ['G:\\My Drive'];
  for (let code = 68; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    if (letter !== 'G') candidates.push(`${letter}:\\My Drive`);
  }
  if (process.env.USERPROFILE) {
    candidates.push(path.join(process.env.USERPROFILE, 'Google Drive'));
  }

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return {
          mode: 'mount',
          outPath: path.join(dir, 'SmokerApp', 'smoker-app-context.md'),
        };
      }
    } catch {
      // Skip inaccessible drive letters
    }
  }
  return null;
}

function main() {
  const rawTracked = runGit('ls-files');
  const trackedFiles = rawTracked
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean)
    .filter((f) => !isSecretEnvFile(f))
    .filter((f) => !f.startsWith('.cache/'));

  const pkgRaw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const pkgSubset = {
    name: pkgRaw.name,
    scripts: pkgRaw.scripts,
    dependencies: pkgRaw.dependencies,
    devDependencies: pkgRaw.devDependencies,
  };

  const branch = runGit('branch --show-current') || 'unknown';
  const shortHash = runGit('rev-parse --short HEAD') || 'uncommitted';
  const recentLog = runGit('log -n 5 --oneline') || '_No commits yet._';

  const sections = [];
  sections.push(
    [
      `# ${pkgRaw.name} — Context Snapshot`,
      '',
      `- **Updated (America/Denver):** ${formatDenverTimestamp()}`,
      `- **Repo / App:** ${path.basename(REPO_ROOT)} (\`${pkgRaw.name}\`)`,
      `- **Branch:** \`${branch}\``,
      `- **Commit:** \`${shortHash}\``,
      `- **Tracked Files:** ${trackedFiles.length}`,
      '',
      '### Recent Commits',
      '```text',
      recentLog,
      '```',
    ].join('\n')
  );

  sections.push(
    ['## Tracked Directory Tree', '', '```text', buildTreeLines(trackedFiles), '```'].join('\n')
  );

  function extractCutProfilesSummary() {
    const thermoPath = path.join(REPO_ROOT, 'src', 'thermodynamics.ts');
    const typesPath = path.join(REPO_ROOT, 'src', 'types.ts');
    if (!fs.existsSync(thermoPath)) return null;

    const thermoSrc = fs.readFileSync(thermoPath, 'utf8');
    const blockMatch = thermoSrc.match(
      /export\s+const\s+CUT_PROFILES[^=]*=\s*\{([\s\S]*?)\n\};/
    );
    if (!blockMatch) return null;

    const entryRe = /\b([a-z_]+)\s*:\s*\{([\s\S]*?)\n\s*\},/g;
    const rows = [];
    let match;
    while ((match = entryRe.exec(blockMatch[1])) !== null) {
      const id = match[1];
      const body = match[2];
      const str = (key) => (body.match(new RegExp(`${key}\\s*:\\s*'([^']*)'`)) || [])[1] ?? '';
      const num = (key) => (body.match(new RegExp(`${key}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`)) || [])[1] ?? '';
      const bool = (key) => (body.match(new RegExp(`${key}\\s*:\\s*(true|false)`)) || [])[1] ?? '';
      rows.push(
        `| \`${id}\` | ${str('category')} | ${str('label')} | ${num('defaultWeightLb')} | ${num('defaultPitTempF')} | ${num('seaLevelPullTempF')} | ${str('defaultWrap')} | ${num('defaultRestMinutes')} | ${bool('isCollagenHeavy') === 'true' ? 'yes' : 'no'} | ${num('geometryFactor')} / ${num('baseK')} / ${num('stallIntensity')} |`
      );
    }
    if (rows.length === 0) return null;

    const lines = [
      '## Cut Profiles Summary',
      '',
      '| Cut ID | Category | Label | Wt (lb) | Pit (°F) | Pull SL (°F) | Wrap | Rest (m) | Collagen | Geom / baseK / Stall |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rows,
    ];

    if (fs.existsSync(typesPath)) {
      const typesSrc = fs.readFileSync(typesPath, 'utf8');
      const extractUnion = (name) => {
        const m = typesSrc.match(new RegExp(`export\\s+type\\s+${name}\\s*=\\s*([^;]+);`));
        if (!m) return null;
        return m[1]
          .split('|')
          .map((s) => s.trim().replace(/^'|'$/g, ''))
          .filter(Boolean)
          .join(', ');
      };
      const attrs = extractUnion('CutAttribute');
      const wraps = extractUnion('WrapStrategy');
      const meta = [];
      if (attrs) meta.push(`- **Attributes:** ${attrs}`);
      if (wraps) meta.push(`- **Wrap Strategies:** ${wraps}`);
      if (meta.length > 0) lines.push('', ...meta);
    }

    return lines.join('\n').slice(0, 3000);
  }

  sections.push(['## Routes, Screens & Services', '', extractRoutesAndServices(trackedFiles)].join('\n'));

  const cutProfilesSummary = extractCutProfilesSummary();
  if (cutProfilesSummary) {
    sections.push(cutProfilesSummary);
  }

  sections.push(
    [
      '## package.json (Subset)',
      '',
      '```json',
      JSON.stringify(pkgSubset, null, 2),
      '```',
    ].join('\n')
  );

  const presentConfigs = CANDIDATE_CONFIG_FILES.filter((f) =>
    fs.existsSync(path.join(REPO_ROOT, f))
  );
  if (presentConfigs.length > 0) {
    const cfgBlocks = ['## Key Config & Infra Files (Redacted)'];
    for (const relPath of presentConfigs) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      const redacted = redactSecrets(raw).trimEnd();
      cfgBlocks.push(
        '',
        `### \`${relPath}\``,
        `\`\`\`${langForFile(relPath)}`,
        redacted,
        '```'
      );
    }
    sections.push(cfgBlocks.join('\n'));
  }

  const ruleFiles = [];
  if (fs.existsSync(path.join(REPO_ROOT, 'AGENTS.md'))) {
    ruleFiles.push('AGENTS.md');
  }
  const rulesDir = path.join(REPO_ROOT, '.agents', 'rules');
  if (fs.existsSync(rulesDir)) {
    const entries = fs
      .readdirSync(rulesDir)
      .filter((f) => f.endsWith('.md'))
      .sort((a, b) => a.localeCompare(b));
    for (const entry of entries) ruleFiles.push(path.posix.join('.agents/rules', entry));
  }
  if (ruleFiles.length > 0) {
    const ruleBlocks = ['## Agent Rules & Guardrails'];
    for (const relPath of ruleFiles) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8').trimEnd();
      ruleBlocks.push('', `### \`${relPath}\``, '```markdown', redactLiteralTokensOnly(raw), '```');
    }
    sections.push(ruleBlocks.join('\n'));
  }

  const output = sections.join('\n\n') + '\n';

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(LOCAL_OUT, output, 'utf8');
  const byteSize = Buffer.byteLength(output, 'utf8');
  console.log(
    `[context:sync] Wrote ${path.relative(REPO_ROOT, LOCAL_OUT)} (${byteSize} bytes, ${trackedFiles.length} tracked files)`
  );

function runGdrive(args) {
  const res =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'gdrive', ...args], {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          timeout: 20000,
        })
      : spawnSync('gdrive', args, {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          timeout: 20000,
        });
  if (res.error) return { ok: false, stdout: '', stderr: res.error.message };
  if (res.status !== 0) {
    return { ok: false, stdout: (res.stdout || '').trim(), stderr: (res.stderr || '').trim() };
  }
  return { ok: true, stdout: (res.stdout || '').trim(), stderr: (res.stderr || '').trim() };
}

function parseGdriveId(text) {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed) && parsed[0]?.id) return parsed[0].id;
    if (parsed?.id) return parsed.id;
  } catch {
    // Not JSON; fall through to text regex
  }
  const match = text.match(/\(ID:\s*([A-Za-z0-9_-]+)\)/);
  return match ? match[1] : null;
}

function readGdriveCache(cachePath) {
  try {
    if (!fs.existsSync(cachePath)) return {};
    return JSON.parse(fs.readFileSync(cachePath, 'utf8')) || {};
  } catch {
    return {};
  }
}

function writeGdriveCache(cachePath, data) {
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  } catch {
    // Non-fatal cache write failure
  }
}

function syncViaGdriveCli({ folderName, fileName, localFilePath, cachePath }) {
  const cached = readGdriveCache(cachePath);
  if (cached.fileId) {
    const updateRes = runGdrive([
      'mutate',
      'update',
      cached.fileId,
      localFilePath,
      '--mime-type',
      'text/markdown',
    ]);
    if (updateRes.ok) {
      console.log(
        `[context:sync] Updated Google Drive via gdrive: ${folderName}/${fileName} (ID: ${cached.fileId})`
      );
      return;
    }
    const errText = updateRes.stderr || updateRes.stdout || 'non-zero exit';
    if (/404|not found|File not found/i.test(errText)) {
      console.log(`[context:sync] Cached Drive ID not found; re-resolving ${folderName}/${fileName}...`);
    } else {
      console.warn(`[context:sync] Warning: gdrive update skipped (non-fatal): ${errText.split('\n')[0]}`);
      return;
    }
  }

  let folderId = cached.folderId || null;
  if (!folderId) {
    const folderSearch = runGdrive(['readonly', 'search', '--name-exact', folderName, '--json']);
    if (!folderSearch.ok) {
      console.log(
        `[context:sync] gdrive CLI unavailable or failed; skipped Drive upload (${(folderSearch.stderr || 'non-zero exit').split('\n')[0]}).`
      );
      return;
    }
    folderId = parseGdriveId(folderSearch.stdout);
  }
  if (!folderId) {
    const mkdirRes = runGdrive(['mutate', 'mkdir', folderName]);
    if (!mkdirRes.ok) {
      console.warn(`[context:sync] Warning: gdrive mkdir failed: ${(mkdirRes.stderr || mkdirRes.stdout).split('\n')[0]}`);
      return;
    }
    folderId = parseGdriveId(mkdirRes.stdout);
  }
  if (!folderId) {
    console.warn(`[context:sync] Warning: could not resolve Drive folder ID for ${folderName}.`);
    return;
  }

  const fileSearch = runGdrive([
    'readonly',
    'search',
    '--parent-id',
    folderId,
    '--name-exact',
    fileName,
    '--json',
  ]);
  if (!fileSearch.ok) {
    console.warn(`[context:sync] Warning: gdrive file search failed: ${(fileSearch.stderr || 'non-zero exit').split('\n')[0]}`);
    return;
  }

  const existingFileId = parseGdriveId(fileSearch.stdout);
  if (existingFileId) {
    const updateRes = runGdrive([
      'mutate',
      'update',
      existingFileId,
      localFilePath,
      '--mime-type',
      'text/markdown',
    ]);
    if (!updateRes.ok) {
      console.warn(`[context:sync] Warning: gdrive update failed: ${(updateRes.stderr || updateRes.stdout).split('\n')[0]}`);
      return;
    }
    writeGdriveCache(cachePath, { folderId, fileId: existingFileId });
    console.log(`[context:sync] Updated Google Drive via gdrive: ${folderName}/${fileName} (ID: ${existingFileId})`);
  } else {
    const uploadRes = runGdrive([
      'mutate',
      'upload',
      localFilePath,
      '--parent',
      folderId,
      '--mime-type',
      'text/markdown',
    ]);
    if (!uploadRes.ok) {
      console.warn(`[context:sync] Warning: gdrive upload failed: ${(uploadRes.stderr || uploadRes.stdout).split('\n')[0]}`);
      return;
    }
    const newId = parseGdriveId(uploadRes.stdout) || null;
    if (newId) writeGdriveCache(cachePath, { folderId, fileId: newId });
    console.log(`[context:sync] Uploaded Google Drive via gdrive: ${folderName}/${fileName} (ID: ${newId || 'unknown'})`);
  }
}

  const driveTarget = findGoogleDriveRoot();
  if (!driveTarget) {
    syncViaGdriveCli({
      folderName: 'SmokerApp',
      fileName: 'smoker-app-context.md',
      localFilePath: path.relative(REPO_ROOT, LOCAL_OUT),
      cachePath: path.join(CACHE_DIR, 'gdrive-target.json'),
    });
    return;
  }

  try {
    fs.mkdirSync(path.dirname(driveTarget.outPath), { recursive: true });
    fs.writeFileSync(driveTarget.outPath, output, 'utf8');
    console.log(`[context:sync] Synced to Google Drive: ${driveTarget.outPath}`);
  } catch (err) {
    console.warn(`[context:sync] Warning: could not write ${driveTarget.outPath}: ${err.message}`);
  }
}

main();
