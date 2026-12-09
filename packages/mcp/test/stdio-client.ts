import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

/** Cliente secuencial sin modelo para smokes y benchmark; usa el transporte publicado, no dispatch. */
export async function stdioClient(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['pipe', 'pipe', 'inherit'] });
  const closed = once(child, 'close');
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let id = 0;
  async function rpc(method: string, params: unknown) {
    const payload = { jsonrpc: '2.0', id: ++id, method, params };
    child.stdin.write(`${JSON.stringify(payload)}\n`);
    const timeout = setTimeout(() => child.kill(), 30000);
    try {
      for (;;) {
        const row = await reader.next();
        if (row.done) throw new Error(`MCP cerrado en ${method}`);
        const msg = JSON.parse(row.value);
        if (msg.id !== id) continue;
        if (msg.error) throw new Error(`${method}: ${JSON.stringify(msg.error)}`);
        return msg.result;
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  try {
    await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'fsde-test', version: '1' },
    });
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  } catch (error) {
    child.kill();
    throw error;
  }
  return {
    rpc,
    call: (name: string, args: unknown) => rpc('tools/call', { name, arguments: args }),
    async close() {
      child.stdin.end();
      const timeout = setTimeout(() => child.kill(), 2000);
      try {
        await closed;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
