import { execSync } from 'node:child_process';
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

  sections.push(['## Routes, Screens & Services', '', extractRoutesAndServices(trackedFiles)].join('\n'));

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

  const driveTarget = findGoogleDriveRoot();
  if (!driveTarget) {
    console.log(
      '[context:sync] No local Google Drive mount detected (SMOKER_CONTEXT_OUT unset). Skipping Drive copy.'
    );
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
