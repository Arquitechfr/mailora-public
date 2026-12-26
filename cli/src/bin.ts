#!/usr/bin/env node
import { main } from './main.js';

// `mailora drive cat … | head` closes the pipe early: nothing to report.
process.stdout.on('error', (error: NodeJS.ErrnoException) => process.exit(error.code === 'EPIPE' ? 0 : 1));

process.exitCode = await main({ env: process.env, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr }, process.argv.slice(2));
