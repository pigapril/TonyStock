#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');
const STAGING_SITE_ID = '0bbf7bdd-64d9-4e53-92be-beb3363dac99';
const TARGET_BRANCH = 'StopWebsite-v2';

function buildStopWebsite() {
  if (process.env.SITE_ID !== STAGING_SITE_ID || process.env.BRANCH !== TARGET_BRANCH) {
    throw new Error('StopWebsite can only be built for the configured Staging site and branch.');
  }

  const htmlPath = path.join(ROOT, 'public', 'stopwebsite.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  if (!/<meta\s+name="robots"\s+content="noindex, nofollow"\s*\/>/i.test(html)) {
    throw new Error('StopWebsite HTML must include a noindex, nofollow meta tag.');
  }
  if (/<script\b|<form\b|api\.sentimentinsideout\.com/i.test(html)) {
    throw new Error('StopWebsite HTML must remain static and must not load scripts or call APIs.');
  }
  if (!html.includes('https://sentimentinsideout.com/')) {
    throw new Error('StopWebsite HTML must link to the official production website.');
  }

  const headersPath = path.join(ROOT, 'netlify', 'headers', 'staging-production');
  const headers = fs.readFileSync(headersPath, 'utf8');
  if (!/X-Robots-Tag:\s*noindex/i.test(headers)) {
    throw new Error('Staging response headers must include X-Robots-Tag: noindex.');
  }

  const robotsPath = path.join(ROOT, 'netlify', 'robots-staging.txt');
  if (!fs.existsSync(robotsPath)) {
    throw new Error('Staging robots.txt source is missing.');
  }

  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  fs.mkdirSync(BUILD_DIR, { recursive: true });

  // The same notice is used for unknown/deep-linked paths; no app bundles are emitted.
  fs.writeFileSync(path.join(BUILD_DIR, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(BUILD_DIR, '404.html'), html, 'utf8');
  fs.writeFileSync(path.join(BUILD_DIR, '_headers'), headers, 'utf8');
  fs.copyFileSync(robotsPath, path.join(BUILD_DIR, 'robots.txt'));

  console.log('StopWebsite: generated static noindex page for the Staging Netlify site.');
}

if (require.main === module) {
  try {
    buildStopWebsite();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { buildStopWebsite };
