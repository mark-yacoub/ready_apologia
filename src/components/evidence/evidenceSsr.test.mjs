import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = process.cwd();
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-ssr-'));

let vite;
let EvidenceExplorer;
let PropheciesDedicatedView;

before(async () => {
  vite = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    cacheDir,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [
      {
        name: 'stub-astro-virtual',
        enforce: 'pre',
        resolveId(id) {
          if (id.startsWith('astro:')) return '\0' + id;
        },
        load(id) {
          if (id.startsWith('\0astro:')) return 'export const navigate = () => {};';
        },
      },
    ],
  });
  const mod = await vite.ssrLoadModule('/src/components/EvidenceExplorer.jsx');
  EvidenceExplorer = mod.default;
  const propMod = await vite.ssrLoadModule('/src/components/evidence/views/PropheciesDedicatedView.jsx');
  PropheciesDedicatedView = propMod.PropheciesDedicatedView;
});

after(async () => {
  if (vite) await vite.close();
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

test('all evidence datasets server-render through EvidenceExplorer without throwing', () => {
  const dir = path.join(root, 'src/data/evidence');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const evidenceId = f.replace(/\.json$/, '');
    const evidenceData = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
    const html = renderToStaticMarkup(
      React.createElement(EvidenceExplorer, {
        evidence: [{ evidenceId, evidenceData, verseTexts: {} }],
        initialEvidenceId: evidenceId,
      })
    );
    assert.ok(html.length > 100, `empty HTML for ${evidenceId}`);
    if (evidenceId === 'prophecies') {
      assert.ok(html.includes('prophecies-type-legend'), 'missing prophecies-type-legend');
      assert.ok(html.includes('How the Early Church Read It'), 'missing early-church disclosure');
      assert.ok(html.includes('died c. AD'), 'missing died c. AD caption');
      assert.ok(html.includes('Also drawn on:'), 'missing Also drawn on: summary sources');
      assert.ok(!html.includes('Early Church Fathers'), 'legacy Early Church Fathers chip group still present');
      assert.equal(
        (html.match(/class="prophecy-card[ "]/g) || []).length,
        evidenceData.prophecies.length,
        'prophecy-card count mismatch'
      );
    }
  }
});

test('PropheciesDedicatedView server-renders all 4 tabs cleanly', () => {
  const data = JSON.parse(
    fs.readFileSync(path.join(root, 'src/data/evidence/prophecies.json'), 'utf-8')
  );
  for (const tab of ['Ranked', 'Category', 'Book', 'Ancient Judaism']) {
    const html = renderToStaticMarkup(
      React.createElement(PropheciesDedicatedView, {
        prophecies: data.prophecies,
        ancientJudaism: data['Ancient Judaism'],
        verseTexts: {},
        evidenceId: 'prophecies',
        typeDefinitions: data.metadata?.type_definitions || null,
        initialTab: tab,
      })
    );
    assert.ok(html.length > 100, `empty HTML on tab ${tab}`);
    if (tab === 'Ancient Judaism') {
      assert.ok(
        html.includes('aj-') || html.includes('fathers-grid'),
        'Ancient Judaism tab missing aj- or fathers-grid'
      );
    } else if (tab === 'Book') {
      assert.equal(
        (html.match(/class="prophecy-card[ "]/g) || []).length,
        data.prophecies.length,
        'Book tab prophecy-card count mismatch'
      );
    }
  }
});

test('EvidenceExplorer index server-renders without throwing', () => {
  const html = renderToStaticMarkup(
    React.createElement(EvidenceExplorer, { evidence: [], initialEvidenceId: null })
  );
  assert.ok(html.length > 100, 'empty index HTML');
});
