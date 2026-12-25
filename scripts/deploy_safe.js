#!/usr/bin/env node
/**
 * Safe deploy guard for Seed Vault legacy v1 (main -> gh-pages).
 *
 * Prevents accidental wipe of the live v2/ catalog on gh-pages:
 * - Enforces additive deployment (--add) in package.json.
 * - Blocks any build/ directory that contains a v2/ path.
 * - Refuses live remote pushes unless ALLOW_LIVE_GH_PAGES_DEPLOY=1 is set.
 * - Supports --dry-run-bare <local-bare-repo> --build-dir <dir> to verify
 *   additive gh-pages updates and byte-for-byte v2/ preservation locally.
 */
'use strict';

const crypto = require('crypto');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REQUIRED_V2_PATHS = [
  'v2/index.html',
  'v2/app.js',
  'v2/app.css',
  'v2/data/catalog.json',
];

function parseArgs(argv) {
  const opts = {
    checkOnly: false,
    dryRunBare: null,
    buildDir: null,
    branch: 'gh-pages',
    ghPagesCmd: 'gh-pages -d build --add',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check-only') opts.checkOnly = true;
    else if (a === '--dry-run-bare') opts.dryRunBare = argv[++i];
    else if (a === '--build-dir') opts.buildDir = argv[++i];
    else if (a === '--branch') opts.branch = argv[++i];
    else if (a === '--gh-pages-cmd') opts.ghPagesCmd = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function fail(msg) {
  console.error(`[deploy_safe] FAIL: ${msg}`);
  process.exit(1);
}

function runGit(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function checkPackageDeployConfig(repoRoot) {
  const pkgPath = path.join(repoRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deployScript = (pkg.scripts && pkg.scripts.deploy) || '';
  if (!deployScript.includes('--add')) {
    fail(`package.json scripts.deploy must include --add (found: ${JSON.stringify(deployScript)})`);
  }
  return deployScript;
}

function assertBuildDirSafe(buildDir) {
  if (!fs.existsSync(buildDir) || !fs.statSync(buildDir).isDirectory()) {
    fail(`build directory does not exist: ${buildDir}`);
  }
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    fail(`build directory missing index.html: ${buildDir}`);
  }
  const v2Collision = path.join(buildDir, 'v2');
  if (fs.existsSync(v2Collision)) {
    fail(`build directory contains forbidden v2/ path (${v2Collision}); refusing to overwrite live v2/`);
  }
}

function listTreeBlobs(bareRepo, branch, prefix) {
  const out = runGit(['ls-tree', '-r', branch, '--', prefix], bareRepo).trim();
  if (!out) return [];
  return out.split('\n').map((line) => {
    const [meta, filePath] = line.split('\t');
    const [, , oid] = meta.split(/\s+/);
    return { oid, path: filePath };
  });
}

function hashBareFile(bareRepo, branch, filePath) {
  const buf = execFileSync('git', ['show', `${branch}:${filePath}`], {
    cwd: bareRepo,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return sha256Buffer(buf);
}

function copyAdditive(srcDir, destDir) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyAdditive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function runBareDryRun(bareRepo, buildDir, branch) {
  if (/^(https?:|git@|ssh:)/i.test(bareRepo)) {
    fail(`--dry-run-bare only accepts a local filesystem path, got: ${bareRepo}`);
  }
  const absBare = path.resolve(bareRepo);
  const absBuild = path.resolve(buildDir);
  assertBuildDirSafe(absBuild);

  const preV2 = listTreeBlobs(absBare, branch, 'v2');
  if (preV2.length === 0) {
    fail(`target bare repo branch ${branch} has no v2/ files before deploy`);
  }
  const preV2Map = new Map(preV2.map((e) => [e.path, e.oid]));
  for (const reqPath of REQUIRED_V2_PATHS) {
    if (!preV2Map.has(reqPath)) {
      fail(`target bare repo branch ${branch} missing required ${reqPath} before deploy`);
    }
  }
  const preHashes = Object.fromEntries(
    REQUIRED_V2_PATHS.map((p) => [p, hashBareFile(absBare, branch, p)])
  );

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seedvault-deploy-dryrun-'));
  try {
    runGit(['clone', '--branch', branch, '--single-branch', absBare, workDir], os.tmpdir());
    runGit(['config', 'user.name', 'Seed Vault Dry Run'], workDir);
    runGit(['config', 'user.email', 'dryrun@local.invalid'], workDir);

    // Mirror gh-pages --add behavior: copy build artifacts without deleting existing files
    copyAdditive(absBuild, workDir);
    runGit(['add', '-A'], workDir);
    const status = runGit(['status', '--porcelain'], workDir).trim();
    if (status) {
      runGit(['commit', '-m', 'Dry-run additive legacy v1 deploy (--add)'], workDir);
      runGit(['push', 'origin', branch], workDir);
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  const postV2 = listTreeBlobs(absBare, branch, 'v2');
  const postV2Map = new Map(postV2.map((e) => [e.path, e.oid]));
  if (postV2.length !== preV2.length) {
    fail(`v2/ file count changed after deploy (${preV2.length} -> ${postV2.length})`);
  }
  for (const [filePath, oid] of preV2Map.entries()) {
    if (postV2Map.get(filePath) !== oid) {
      fail(`v2/ blob OID mutated for ${filePath} (${oid} -> ${postV2Map.get(filePath)})`);
    }
  }
  for (const reqPath of REQUIRED_V2_PATHS) {
    const afterHash = hashBareFile(absBare, branch, reqPath);
    if (afterHash !== preHashes[reqPath]) {
      fail(`SHA-256 mismatch on ${reqPath} after deploy`);
    }
  }

  const buildIndex = runGit(['show', `${branch}:index.html`], absBare);
  const expectedIndex = fs.readFileSync(path.join(absBuild, 'index.html'), 'utf8');
  if (buildIndex !== expectedIndex) {
    fail('updated root index.html was not written to gh-pages');
  }

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        mode: 'dry-run-bare',
        bareRepo: absBare,
        branch,
        v2FilesPreserved: postV2.length,
        requiredV2Sha256: preHashes,
        rootIndexUpdated: true,
      },
      null,
      2
    )
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(__dirname, '..');
  const deployScript = checkPackageDeployConfig(repoRoot);

  if (opts.checkOnly) {
    console.log(`[deploy_safe] PASS: package.json deploy config verified (${deployScript})`);
    return;
  }

  if (opts.dryRunBare) {
    if (!opts.buildDir) fail('--dry-run-bare requires --build-dir <path>');
    runBareDryRun(opts.dryRunBare, opts.buildDir, opts.branch);
    return;
  }

  const buildDir = opts.buildDir || path.join(repoRoot, 'build');
  assertBuildDirSafe(buildDir);

  if (!opts.ghPagesCmd.includes('--add')) {
    fail(`refusing to run gh-pages without --add: ${opts.ghPagesCmd}`);
  }
  if (process.env.ALLOW_LIVE_GH_PAGES_DEPLOY !== '1') {
    fail(
      'live gh-pages push blocked by safety guard. Set ALLOW_LIVE_GH_PAGES_DEPLOY=1 to explicitly authorize a live push, or use --dry-run-bare for local verification.'
    );
  }

  execFileSync('npx', opts.ghPagesCmd.split(/\s+/), {
    cwd: repoRoot,
    stdio: 'inherit',
  });
}

main();
