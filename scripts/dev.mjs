import { spawn } from 'node:child_process';

function launch(name, script) {
  const child = spawn('npm', ['run', script], {
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const forward = (stream, target) => {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (line.length > 0) {
          target.write(`[${name}] ${line}\n`);
        }
      }
    });
    stream.on('end', () => {
      if (buf.length > 0) {
        target.write(`[${name}] ${buf}\n`);
      }
    });
  };

  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);

  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

const serverProc = launch('server', 'dev:server');
const clientProc = launch('client', 'dev:client');

function shutdown() {
  serverProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
