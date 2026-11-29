#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

function normalizeLineEndings(value) {
  return value.replace(/\r\n/g, '\n');
}

function containsExactHeaderBlock(existing, headerBlock) {
  const existingLines = normalizeLineEndings(existing).split('\n');
  const headerLines = headerBlock.split('\n');

  return existingLines.some((line, startIndex) => (
    line.trim() === headerLines[0].trim()
    && headerLines.every((headerLine, offset) => (
      (existingLines[startIndex + offset] || '').trim() === headerLine.trim()
    ))
  ));
}

function appendNetlifyHeaders(sourceFile, outputFile) {
  if (!sourceFile || !outputFile) {
    throw new Error('Both sourceFile and outputFile are required.');
  }

  const headerBlock = normalizeLineEndings(fs.readFileSync(sourceFile, 'utf8')).trim();
  if (!headerBlock) {
    throw new Error(`Header source is empty: ${sourceFile}`);
  }

  const existing = fs.existsSync(outputFile)
    ? normalizeLineEndings(fs.readFileSync(outputFile, 'utf8'))
    : '';

  // Match complete consecutive lines so a nested path such as /admin/* cannot
  // accidentally satisfy the site-wide /* rule as a substring.
  if (containsExactHeaderBlock(existing, headerBlock)) {
    return false;
  }

  const separator = !existing
    ? ''
    : existing.endsWith('\n\n')
      ? ''
      : existing.endsWith('\n')
        ? '\n'
        : '\n\n';

  fs.writeFileSync(outputFile, `${existing}${separator}${headerBlock}\n`, 'utf8');
  return true;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    throw new Error('Usage: node scripts/append-netlify-headers.js netlify/headers/<context-file>');
  }

  const repoRoot = path.resolve(__dirname, '..');
  const allowedSourceRoot = path.join(repoRoot, 'netlify', 'headers') + path.sep;
  const sourceFile = path.resolve(repoRoot, args[0]);
  if (!sourceFile.startsWith(allowedSourceRoot)) {
    throw new Error('Header source must be inside netlify/headers/.');
  }

  const outputFile = path.join(repoRoot, 'build', '_headers');
  appendNetlifyHeaders(sourceFile, outputFile);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { appendNetlifyHeaders, containsExactHeaderBlock };
