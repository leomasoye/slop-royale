import { spawn, spawnSync } from 'node:child_process';

const useNodeServer = process.argv.includes('--node');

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

if (!useNodeServer) {
  spawnSync('npm', ['run', 'db:migrate:local', '--workspace=@slop-royale/worker'], {
    shell: true,
    stdio: 'inherit',
  });
}

const backendProc = launch(
  useNodeServer ? 'server' : 'worker',
  useNodeServer ? 'dev:server' : 'dev:worker'
);
const clientProc = launch('client', 'dev:client');

function shutdown() {
  backendProc.kill();
  clientProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
