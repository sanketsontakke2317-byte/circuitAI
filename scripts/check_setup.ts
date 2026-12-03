import 'dotenv/config';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
  fix?: string;
}

const results: CheckResult[] = [];

// 1. Node.js version
const nodeMajor = Number(process.versions.node.split('.')[0]);
results.push({
  name: 'Node.js >= 20',
  passed: nodeMajor >= 20,
  detail: `v${process.versions.node}`,
  fix: 'Install Node.js 20+ from https://nodejs.org/ (Windows: winget install OpenJS.NodeJS.LTS | Mac: brew install node | Linux: curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -)',
});

// 2. Python version (optional helper check)
try {
  const pyVer = execSync('python --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  results.push({ name: 'Python (optional)', passed: true, detail: pyVer });
} catch {
  results.push({
    name: 'Python (optional)',
    passed: false,
    detail: 'Not found on PATH',
    fix: 'Install Python 3.11+ if running auxiliary scripts (Windows: winget install Python.Python.3.11 | Mac: brew install python@3.11 | Linux: sudo apt install python3)',
  });
}

// 3. Required npm packages
const requiredPackages = [
  'express',
  'cors',
  'dotenv',
  'zod',
  '@google/genai',
  'react',
  'react-dom',
  '@xyflow/react',
  'chart.js',
  'vitest',
];

for (const pkg of requiredPackages) {
  const pkgPath = path.join(process.cwd(), 'node_modules', ...pkg.split('/'), 'package.json');
  const exists = fs.existsSync(pkgPath);
  let version = '';
  if (exists) {
    try {
      version = `v${JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version}`;
    } catch {
      version = 'installed';
    }
  }
  results.push({
    name: `Package: ${pkg}`,
    passed: exists,
    detail: exists ? version : 'Missing in node_modules',
    fix: 'Run: npm install',
  });
}

// 4. ngspice binary (optional; built-in MNA solver handles DC/AC/transient if absent)
let ngspiceFound = false;
let ngspiceDetail = 'Not found (using built-in TypeScript MNA DC/AC/Transient solver)';
try {
  const cmd = process.platform === 'win32' ? 'where ngspice' : 'which ngspice';
  const out = execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (out) {
    ngspiceFound = true;
    ngspiceDetail = out.split(/\r?\n/)[0];
  }
} catch {
  ngspiceFound = false;
}
results.push({
  name: 'ngspice (optional external SPICE)',
  passed: ngspiceFound,
  detail: ngspiceDetail,
  fix: 'Optional: Windows: scoop install ngspice (or download from ngspice.sourceforge.io) | Mac: brew install ngspice | Linux: sudo apt install ngspice',
});

// 5. Environment config & GEMINI_API_KEY
const envExists = fs.existsSync(path.join(process.cwd(), '.env'));
const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
const mockMode = process.env.LLM_MOCK_MODE === 'true';

results.push({
  name: '.env & GEMINI_API_KEY',
  passed: hasKey || mockMode,
  detail: hasKey
    ? 'GEMINI_API_KEY is configured'
    : mockMode
    ? 'LLM_MOCK_MODE=true (offline mock enabled)'
    : envExists
    ? '.env exists but GEMINI_API_KEY is empty'
    : '.env file not found',
  fix: 'Copy .env.example to .env and set GEMINI_API_KEY=your_key (from https://aistudio.google.com/apikey), or set LLM_MOCK_MODE=true for offline testing.',
});

console.log('\n=== CircuitAI Environment Check ===\n');
let criticalFailures = 0;
for (const r of results) {
  const isOptional = r.name.includes('(optional');
  const tag = r.passed ? '[PASS]' : isOptional ? '[WARN]' : '[FAIL]';
  console.log(`${tag} ${r.name.padEnd(36)} ${r.detail}`);
  if (!r.passed && r.fix) {
    console.log(`       Fix: ${r.fix}`);
  }
  if (!r.passed && !isOptional) criticalFailures++;
}

console.log(`\nSummary: ${results.filter((r) => r.passed).length}/${results.length} passed, ${criticalFailures} required failure(s).\n`);
if (criticalFailures > 0) {
  process.exitCode = 1;
}
