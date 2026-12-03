#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../src/app/(dashboard)/dashboard/page.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Count before
const beforeCount = (content.match(/console\.(log|debug|warn)/g) || []).length;
console.log(`Found ${beforeCount} console statements`);

// Remove all lines containing console.log, console.debug, etc
const lines = content.split('\n');
const filteredLines = lines.filter(line => {
  const trimmed = line.trim();
  return !trimmed.startsWith('console.log(') &&
         !trimmed.startsWith('console.debug(') &&
         !trimmed.startsWith('console.warn(') &&
         !trimmed.match(/^\s*console\.(log|debug|warn)\(/);
});

content = filteredLines.join('\n');

// Count after
const afterCount = (content.match(/console\.(log|debug|warn)/g) || []).length;
console.log(`Removed ${beforeCount - afterCount} console statements`);
console.log(`Remaining: ${afterCount}`);

fs.writeFileSync(filePath, content, 'utf8');
console.log('File updated!');
