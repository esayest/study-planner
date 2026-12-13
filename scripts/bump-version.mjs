#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function toLatinDigits(str) {
  return String(str)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function toPersianDigits(str) {
  return String(str).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

function parseArgs(argv) {
  let target = null;
  let dryRun = false;
  let runBuild = false;

  for (const arg of argv) {
    if (arg === '--dry-run' || arg === '-n') {
      dryRun = true;
    } else if (arg === '--build' || arg === '-b') {
      runBuild = true;
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else if (!target) {
      target = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return { target, dryRun, runBuild };
}

function printUsage() {
  console.log(`Usage: npm run bump -- <X.Y.Z | patch | minor | major> [--dry-run] [--build]

Examples:
  npm run bump -- patch
  npm run bump -- 1.4.0 --build
  npm run bump -- patch --dry-run`);
}

function readCurrentVersion() {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, ''));
  if (!pkg.version || !/^\d+\.\d+\.\d+$/.test(pkg.version)) {
    throw new Error(`Invalid current version in package.json: ${pkg.version}`);
  }
  return pkg.version;
}

function resolveNextVersion(currentVersion, rawTarget) {
  if (!rawTarget) {
    throw new Error('Missing version argument. Use X.Y.Z, patch, minor, or major.');
  }
  const normalized = toLatinDigits(rawTarget.trim()).replace(/^v/i, '');
  const [maj, min, pat] = currentVersion.split('.').map(Number);

  if (normalized === 'patch') return `${maj}.${min}.${pat + 1}`;
  if (normalized === 'minor') return `${maj}.${min + 1}.0`;
  if (normalized === 'major') return `${maj + 1}.0.0`;

  if (!/^\d+\.\d+\.\d+$/.test(normalized)) {
    throw new Error(`Invalid version "${rawTarget}". Expected X.Y.Z, patch, minor, or major.`);
  }
  return normalized;
}

function applyExactRule(content, regex, replacementFn, expectedCount, label) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const globalRegex = new RegExp(regex.source, flags);
  let matchCount = 0;
  const updated = content.replace(globalRegex, (...args) => {
    matchCount += 1;
    return replacementFn(...args);
  });

  if (matchCount !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} match(es) for ${label}, found ${matchCount}. Aborting without writing files.`
    );
  }
  return updated;
}

function buildUpdatePlan(nextVersion) {
  const persianVersion = toPersianDigits(nextVersion);
  const wrapLatin = (_, before, after = '') => `${before}${nextVersion}${after}`;
  const wrapPersian = (_, before, after = '') => `${before}${persianVersion}${after}`;

  const fileSpecs = [
    {
      relativePath: 'package.json',
      rules: [
        {
          label: 'package.json version',
          regex: /("name"\s*:\s*"forootan-kia-study-planner",\r?\n\s*"version"\s*:\s*")\d+\.\d+\.\d+(")/,
          replacement: wrapLatin,
          expectedCount: 1,
        },
      ],
    },
    {
      relativePath: 'package-lock.json',
      rules: [
        {
          label: 'package-lock.json root & workspace versions',
          regex: /("name"\s*:\s*"forootan-kia-study-planner",\r?\n\s*"version"\s*:\s*")\d+\.\d+\.\d+(")/,
          replacement: wrapLatin,
          expectedCount: 2,
        },
      ],
    },
    {
      relativePath: 'sw.js',
      rules: [
        {
          label: 'sw.js header comment version',
          regex: /(\*\s*نسخه:\s*)\d+\.\d+\.\d+/,
          replacement: (_, before) => `${before}${nextVersion}`,
          expectedCount: 1,
        },
        {
          label: 'sw.js CACHE_NAME',
          regex: /(const\s+CACHE_NAME\s*=\s*'study-planner-pwa-v)\d+\.\d+\.\d+(')/,
          replacement: wrapLatin,
          expectedCount: 1,
        },
      ],
    },
    {
      relativePath: 'src/template.html',
      rules: [
        {
          label: 'src/template.html #app-version-badge',
          regex: /(id="app-version-badge"[^>]*>)[۰-۹0-9]+\.[۰-۹0-9]+\.[۰-۹0-9]+(<\/span>)/,
          replacement: wrapPersian,
          expectedCount: 1,
        },
      ],
    },
    {
      relativePath: 'src/js/01-viewport-utils.js',
      rules: [
        {
          label: 'src/js/01-viewport-utils.js APP_VERSION',
          regex: /(const\s+APP_VERSION\s*=\s*')\d+\.\d+\.\d+(')/,
          replacement: wrapLatin,
          expectedCount: 1,
        },
      ],
    },
    {
      relativePath: 'README.md',
      rules: [
        {
          label: 'README.md Persian heading version',
          regex: /(Dr\. Forootan Kia Study Planner — نسخه )[۰-۹0-9]+\.[۰-۹0-9]+\.[۰-۹0-9]+/,
          replacement: (_, before) => `${before}${persianVersion}`,
          expectedCount: 1,
        },
        {
          label: 'README.md version badge',
          regex: /(img\.shields\.io\/badge\/Version-)\d+\.\d+\.\d+(-)/,
          replacement: wrapLatin,
          expectedCount: 1,
        },
      ],
    },
    {
      relativePath: 'AUTHOR.md',
      rules: [
        {
          label: 'AUTHOR.md current version',
          regex: /(\*\*نسخه جاری سامانه:\*\*\s*`)\d+\.\d+\.\d+(`)/,
          replacement: wrapLatin,
          expectedCount: 1,
        },
      ],
    },
  ];

  return fileSpecs.map((spec) => {
    const absolutePath = path.join(ROOT_DIR, spec.relativePath);
    const original = fs.readFileSync(absolutePath, 'utf8');
    let next = original;
    for (const rule of spec.rules) {
      next = applyExactRule(next, rule.regex, rule.replacement, rule.expectedCount, rule.label);
    }
    return {
      relativePath: spec.relativePath,
      absolutePath,
      changed: next !== original,
      content: next,
    };
  });
}

function runNodeScript(relativeScriptPath, extraArgs = []) {
  const absolutePath = path.join(ROOT_DIR, relativeScriptPath);
  const result = spawnSync(process.execPath, [absolutePath, ...extraArgs], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${relativeScriptPath} exited with code ${result.status}`);
  }
}

function main() {
  const { target, dryRun, runBuild } = parseArgs(process.argv.slice(2));
  const currentVersion = readCurrentVersion();
  const nextVersion = resolveNextVersion(currentVersion, target);
  const plan = buildUpdatePlan(nextVersion);

  const prefix = dryRun ? '[DRY-RUN]' : '[BUMP]';
  console.log(`${prefix} ${currentVersion} -> ${nextVersion} (${toPersianDigits(nextVersion)})`);

  for (const item of plan) {
    if (!dryRun && item.changed) {
      fs.writeFileSync(item.absolutePath, item.content, 'utf8');
    }
    const status = item.changed ? (dryRun ? 'would update' : 'updated') : 'unchanged';
    console.log(`  ${status.padEnd(12)} ${item.relativePath}`);
  }

  if (runBuild && !dryRun) {
    runNodeScript('scripts/build.mjs', ['--standalone']);
    runNodeScript('scripts/check.mjs');
  } else if (!dryRun) {
    console.log('\nNext: run "npm run build:standalone" and "npm run check" (or re-run with --build).');
  }
}

export { buildUpdatePlan };

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    main();
  } catch (err) {
    console.error(`[BUMP] Error: ${err.message}`);
    process.exit(1);
  }
}
