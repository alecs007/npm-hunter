import {
  CODEQL_RELEASE,
  CODEQL_SIZE,
  CODEQL_TERMS_URL,
  checkPlatform,
  createCodeqlDetector,
  installCodeql,
  loadCodeqlTerms,
  printable,
} from '@npm-hunter/core';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';

/**
 * Installs CodeQL after the user has read and accepted its terms. `acceptTerms`
 * records an acceptance made beforehand, such as by the maintainer of a CI workflow.
 */
export async function setup(
  executable: string,
  acceptTerms: boolean,
): Promise<void> {
  const installed = await createCodeqlDetector(executable).then(
    () => true,
    () => false,
  );
  if (installed) {
    console.log('CodeQL is already installed.');
    return;
  }
  checkPlatform();
  if (acceptTerms) {
    console.log(
      `Installing CodeQL, whose terms you accepted: ${CODEQL_TERMS_URL}`,
    );
  } else if (!(await askToAccept(executable))) {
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

/** Shows the terms of CodeQL in the terminal and asks the user to accept them. */
async function askToAccept(executable: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    throw new Error(
      'Run setup in a terminal, because you need to accept the terms of CodeQL',
    );
  }
  console.log(printable(await loadCodeqlTerms()));
  console.log(`npm-hunter uses GitHub's CodeQL, which has the terms above.
  From:    ${CODEQL_RELEASE.url}
  To:      ${dirname(executable)}
  Size:    ${CODEQL_SIZE}
`);
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question(
    'Type "yes" to accept the terms and install CodeQL: ',
  );
  prompt.close();
  return answer.trim().toLowerCase() === 'yes';
}
