import { spawn } from 'node:child_process';
import { basename, dirname } from 'node:path';

/**
 * downloads a file using curl, which is much faster than
 * streaming the response from fetch, for very large files.
 */
export async function curl(
  url: string,
  outputFile: string,
  headers: Record<string, string>,
) {
  const headerArgs = Object.entries(headers).flatMap(([key, value]) => [
    '-H',
    `${key}: ${value}`,
  ]);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      'curl',
      ['-L', '--fail', ...headerArgs, url, '--output', basename(outputFile)],
      { cwd: dirname(outputFile) },
    );
    child.stdout.pipe(process.stdout);
    child.stderr.pipe(process.stderr);

    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) return resolve();
      return reject(new Error(`curl: ${signal || `exited with code ${code}`}`));
    });
  });
}
