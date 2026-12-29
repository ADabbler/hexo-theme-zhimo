#!/usr/bin/env node
// Builds self-hosted Noto Serif SC through a verified WASM splitter:
//
//   node tools/sync-serif-sc.mjs          Regenerate slices, CSS and license files
//   node tools/sync-serif-sc.mjs --check  Check tracked files against the installed source package
//
// Input:  @fontsource/noto-serif-sc simplified-Chinese and latin woff2 files.
// Output: frequency-ordered woff2 chunks, unicode-range CSS and the adjacent license.
//
// The splitter core URL and SHA-256 are fixed below.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontSplit, StaticWasm } from 'cn-font-split/dist/wasm/index.mjs';

const themeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const fontsourcePackagePath = require.resolve('@fontsource/noto-serif-sc/package.json');
const fontsourceRoot = path.dirname(fontsourcePackagePath);
const fontsourceVersion = require(fontsourcePackagePath).version;
const fontsourceFiles = path.join(fontsourceRoot, 'files');

const WEIGHTS = ['400', '600', '700'];
// Fontsource 6 moved ASCII letters, digits and punctuation from chinese-simplified into latin.
const SUBSETS = ['chinese-simplified', 'latin'];
const outRoot = path.join(themeRoot, 'source', 'fonts', 'serif-sc');
const outCss = path.join(themeRoot, 'source', 'css', 'fonts-serif-sc.css');
const outLicense = path.join(themeRoot, 'source', 'fonts', 'LICENSE.NotoSerifSC.txt');
const splitter = {
  version: '7.6.8',
  url: 'https://github.com/KonghaYao/cn-font-split/releases/download/7.6.8/libffi-wasm32-wasip1.wasm',
  sha256: '05a88dcb9a0b0d1e14daf0f429d9af6e2ac8d94d9e574523a76d3e9f440dccc9',
};

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--check')) {
  console.error('usage: node tools/sync-serif-sc.mjs [--check]');
  process.exit(1);
}
const checkOnly = args.includes('--check');

async function loadSplitter() {
  const response = await fetch(splitter.url);
  if (!response.ok) {
    throw new Error(`could not download cn-font-split WASM core ${splitter.version}: HTTP ${response.status}`);
  }

  const wasm = new Uint8Array(await response.arrayBuffer());
  const checksum = createHash('sha256').update(wasm).digest('hex');
  if (checksum !== splitter.sha256) {
    throw new Error(`cn-font-split WASM checksum mismatch: expected ${splitter.sha256}, got ${checksum}`);
  }
  return new StaticWasm(wasm);
}

function outputFor(outputs, name) {
  const output = outputs.find((item) => item.name === name);
  if (!output) throw new Error(`cn-font-split did not emit ${name}`);
  return output;
}

async function splitSubset(wasm, weight, subset) {
  const input = path.join(fontsourceFiles, `noto-serif-sc-${subset}-${weight}-normal.woff2`);
  if (!fs.existsSync(input)) throw new Error(`missing fontsource input file: ${input}`);

  const outputs = await fontSplit(
    {
      input: fs.readFileSync(input),
      // WASM uses an in-memory filesystem; the path is only a logical output root.
      outDir: '/font',
      css: {
        fontFamily: 'Noto Serif SC',
        fontWeight: weight,
        fontStyle: 'normal',
        fontDisplay: 'swap',
        localFamily: ['Noto Serif SC'],
        commentBase: false,
        commentNameTable: false,
        commentUnicodes: false,
        compress: true,
      },
      testHtml: false,
      reporter: false,
      silent: true,
    },
    wasm.WasiHandle,
  );

  const chunks = outputs.filter((item) => item.name.endsWith('.woff2'));
  if (chunks.length === 0) throw new Error(`cn-font-split produced no chunks for ${weight} ${subset}`);

  const rawCss = Buffer.from(outputFor(outputs, 'result.css').data).toString('utf8');
  if (rawCss.split('url("./').length - 1 !== chunks.length) {
    throw new Error(`CSS references do not match chunk count for ${weight} ${subset}`);
  }

  return {
    chunks,
    css: rawCss.trim().replaceAll('url("./', `url("../fonts/serif-sc/${weight}/`),
  };
}

async function buildOutputs() {
  const wasm = await loadSplitter();
  const weights = [];
  const cssParts = [];

  for (const weight of WEIGHTS) {
    const chunks = new Map();
    const subsetCounts = [];
    for (const subset of SUBSETS) {
      const result = await splitSubset(wasm, weight, subset);
      subsetCounts.push(`${subset}: ${result.chunks.length}`);
      for (const chunk of result.chunks) {
        if (path.basename(chunk.name) !== chunk.name) throw new Error(`unexpected chunk path: ${chunk.name}`);
        if (chunks.has(chunk.name)) {
          throw new Error(`duplicate chunk filename for ${weight}: ${chunk.name}`);
        }
        chunks.set(chunk.name, chunk.data);
      }
      cssParts.push(result.css);
    }
    weights.push({ weight, chunks, detail: subsetCounts.join(', ') });
  }

  return {
    weights,
    css: Buffer.from(`${cssParts.join('')}\n`, 'utf8'),
    license: fs.readFileSync(path.join(fontsourceRoot, 'LICENSE')),
  };
}

function writeOutputs(outputs) {
  for (const { weight, chunks, detail } of outputs.weights) {
    const dir = path.join(outRoot, weight);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, data] of chunks) {
      fs.writeFileSync(path.join(dir, name), data);
    }
    console.log(`[zhimo] serif-sc ${weight}: ${chunks.size} chunks (${detail})`);
  }

  fs.writeFileSync(outCss, outputs.css);
  fs.writeFileSync(outLicense, outputs.license);
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

function checkOutputs(outputs) {
  const expected = new Map([[outCss, outputs.css], [outLicense, outputs.license]]);
  for (const { weight, chunks, detail } of outputs.weights) {
    for (const [name, data] of chunks) {
      expected.set(path.join(outRoot, weight, name), Buffer.from(data));
    }
    console.log(`[zhimo] serif-sc ${weight}: ${chunks.size} expected chunks (${detail})`);
  }

  const missing = [];
  const changed = [];
  for (const [file, data] of expected) {
    if (!fs.existsSync(file)) {
      missing.push(path.relative(themeRoot, file));
    } else if (!fs.readFileSync(file).equals(data)) {
      changed.push(path.relative(themeRoot, file));
    }
  }

  const unexpected = listFiles(outRoot)
    .filter((file) => !expected.has(file))
    .map((file) => path.relative(themeRoot, file));

  if (missing.length || changed.length || unexpected.length) {
    const summarize = (label, items) => {
      if (!items.length) return;
      const sample = items.slice(0, 3).join(', ');
      console.error(`[zhimo] ${label}: ${items.length} (${sample}${items.length > 3 ? ', ...' : ''})`);
    };
    console.error(`[zhimo] tracked serif-sc outputs do not match @fontsource/noto-serif-sc ${fontsourceVersion}`);
    summarize('missing', missing);
    summarize('different content', changed);
    summarize('unexpected files', unexpected);
    console.error('[zhimo] run `pnpm run sync-serif-sc` to regenerate them');
    process.exitCode = 1;
    return;
  }

  console.log(`[zhimo] serif-sc outputs match @fontsource/noto-serif-sc ${fontsourceVersion}`);
}

async function main() {
  const outputs = await buildOutputs();
  if (checkOnly) {
    checkOutputs(outputs);
  } else {
    writeOutputs(outputs);
    console.log(`[zhimo] serif-sc synced @fontsource/noto-serif-sc ${fontsourceVersion} with verified WASM core ${splitter.version}`);
  }
}

main().catch((error) => {
  console.error(error?.message ?? error);
  process.exitCode = 1;
});
