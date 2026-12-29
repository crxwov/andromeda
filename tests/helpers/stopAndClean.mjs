import fs from 'node:fs';

export async function stopProcessAndRemoveDir(proc, dir, opts = {}) {
  if (proc && proc.exitCode === null) {
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        clearTimeout(hardTimer);
        resolve();
      };
      proc.once('exit', done);
      proc.once('close', done);
      try {
        proc.kill('SIGTERM');
      } catch {
        done();
        return;
      }
      const killTimer = setTimeout(() => {
        if (proc.exitCode === null) {
          try {
            proc.kill('SIGKILL');
          } catch {
            // Process may have exited concurrently
          }
        }
      }, 2000);
      const hardTimer = setTimeout(done, 5000);
    });
  }
  if (!opts.skipRm && dir) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  }
}
