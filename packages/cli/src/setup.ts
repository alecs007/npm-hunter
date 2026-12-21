import {
  CODEQL_RELEASE,
  CODEQL_TERMS_URL,
  createCodeqlDetector,
  installCodeql,
} from '@npm-hunter/core';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { printable } from './format-analysis.js';

/** Installs CodeQL after the user has read and accepted its terms. */
export async function setup(executable: string): Promise<void> {
  const installed = await createCodeqlDetector(executable).then(
    () => true,
    () => false,
  );
  if (installed) {
    console.log('CodeQL is already installed.');
    return;
  }
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('Setup supports only 64-bit Linux on x86');
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      'Run setup in a terminal, because you need to accept the terms of CodeQL',
    );
  }

  const terms = await fetch(CODEQL_TERMS_URL);
  if (!terms.ok)
    throw new Error(
      `Could not load the terms of CodeQL from ${CODEQL_TERMS_URL}`,
    );
  console.log(printable(await terms.text()));
  console.log(`npm-hunter uses GitHub's CodeQL, which has the terms above.
  From:    ${CODEQL_RELEASE.url}
  To:      ${dirname(executable)}
  Size:    about 140 MB to download, 290 MB installed
`);
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question(
    'Type "yes" to accept the terms and install CodeQL: ',
  );
  prompt.close();
  if (answer.trim().toLowerCase() !== 'yes') {
    console.log('Nothing was installed.');
    process.exitCode = 1;
    return;
  }

  let shown = -1;
  await installCodeql(dirname(executable), {
    onProgress: (received, total) => {
      const percent = total ? Math.floor((received / total) * 100) : 0;
      if (percent === shown) return;
      shown = percent;
      process.stdout.write(`\rDownloading ${percent.toString()}%`);
      if (percent === 100)
        process.stdout.write('\nChecking and unpacking...\n');
    },
  });
  console.log('CodeQL is ready. Try: npm-hunter analyze dset@2.0.0');
}
