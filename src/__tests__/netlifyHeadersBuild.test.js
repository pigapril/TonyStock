import fs from 'fs';
import os from 'os';
import path from 'path';

const { appendNetlifyHeaders } = require('../../scripts/append-netlify-headers');

describe('appendNetlifyHeaders', () => {
  let directory;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sio-netlify-headers-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('preserves existing headers and appends the noindex rule', () => {
    const sourceFile = path.join(directory, 'staging-production');
    const outputFile = path.join(directory, 'build', '_headers');
    fs.mkdirSync(path.dirname(outputFile));
    fs.writeFileSync(sourceFile, '/*\n  X-Robots-Tag: noindex\n', 'utf8');
    const existingHeaders = '/*\n  Content-Security-Policy: default-src \'self\'\n';
    fs.writeFileSync(outputFile, existingHeaders, 'utf8');

    expect(appendNetlifyHeaders(sourceFile, outputFile)).toBe(true);
    expect(fs.readFileSync(outputFile, 'utf8')).toBe(
      `${existingHeaders}\n/*\n  X-Robots-Tag: noindex\n`
    );
  });

  test('creates the output file when no headers file exists', () => {
    const sourceFile = path.join(directory, 'branch-deploy');
    const outputFile = path.join(directory, 'build', '_headers');
    fs.mkdirSync(path.dirname(outputFile));
    fs.writeFileSync(sourceFile, '/*\n  X-Robots-Tag: noindex\n', 'utf8');

    expect(appendNetlifyHeaders(sourceFile, outputFile)).toBe(true);
    expect(fs.readFileSync(outputFile, 'utf8')).toBe('/*\n  X-Robots-Tag: noindex\n');
  });

  test('does not append a duplicate block when invoked more than once', () => {
    const sourceFile = path.join(directory, 'branch-deploy');
    const outputFile = path.join(directory, 'build', '_headers');
    fs.mkdirSync(path.dirname(outputFile));
    fs.writeFileSync(sourceFile, '/*\n  X-Robots-Tag: noindex\n', 'utf8');

    expect(appendNetlifyHeaders(sourceFile, outputFile)).toBe(true);
    const firstResult = fs.readFileSync(outputFile, 'utf8');
    expect(appendNetlifyHeaders(sourceFile, outputFile)).toBe(false);
    expect(fs.readFileSync(outputFile, 'utf8')).toBe(firstResult);
  });

  test('does not mistake a nested path rule for the site-wide rule', () => {
    const sourceFile = path.join(directory, 'branch-deploy');
    const outputFile = path.join(directory, 'build', '_headers');
    fs.mkdirSync(path.dirname(outputFile));
    fs.writeFileSync(sourceFile, '/*\n  X-Robots-Tag: noindex\n', 'utf8');
    fs.writeFileSync(outputFile, '/admin/*\n  X-Robots-Tag: noindex\n', 'utf8');

    expect(appendNetlifyHeaders(sourceFile, outputFile)).toBe(true);
    expect(fs.readFileSync(outputFile, 'utf8')).toBe(
      '/admin/*\n  X-Robots-Tag: noindex\n\n/*\n  X-Robots-Tag: noindex\n'
    );
  });

  test('fails when the header source is empty', () => {
    const sourceFile = path.join(directory, 'empty');
    const outputFile = path.join(directory, 'build', '_headers');
    fs.mkdirSync(path.dirname(outputFile));
    fs.writeFileSync(sourceFile, '  \n', 'utf8');

    expect(() => appendNetlifyHeaders(sourceFile, outputFile)).toThrow('Header source is empty');
  });

  test('Staging robots allows crawling so crawlers can observe the site-wide noindex header', () => {
    const root = path.resolve(__dirname, '../..');
    const robots = fs.readFileSync(path.join(root, 'netlify/robots-staging.txt'), 'utf8');
    const stagingHeader = fs.readFileSync(path.join(root, 'netlify/headers/staging-production'), 'utf8');
    const branchHeader = fs.readFileSync(path.join(root, 'netlify/headers/branch-deploy'), 'utf8');
    const config = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');

    expect(robots).toMatch(/^User-agent:\s*\*\s*$/m);
    expect(robots).toMatch(/^Disallow:\s*$/m);
    expect(robots).not.toMatch(/^Disallow:\s*\//m);
    expect(robots).not.toMatch(/^Sitemap:/mi);
    expect(stagingHeader).toMatch(/^\s*X-Robots-Tag:\s*noindex\s*$/mi);
    expect(branchHeader).toMatch(/^\s*X-Robots-Tag:\s*noindex\s*$/mi);
    expect(config).not.toContain('sentimentinsideout-staging.netlify.app/robots.txt');
    expect(config).toMatch(/\[context\.production\][\s\S]*?SITE_ID[\s\S]*?cp netlify\/robots-staging\.txt build\/robots\.txt/);
    expect(config).toMatch(/\[context\.branch-deploy\][\s\S]*?cp netlify\/robots-staging\.txt build\/robots\.txt/);
    expect(config).toMatch(/\[context\.deploy-preview\][\s\S]*?cp netlify\/robots-staging\.txt build\/robots\.txt/);
  });
});
