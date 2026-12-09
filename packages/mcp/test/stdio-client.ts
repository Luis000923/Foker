import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

/** Cliente secuencial sin modelo para smokes y benchmark; usa el transporte publicado, no dispatch. */
export async function stdioClient(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['pipe', 'pipe', 'inherit'] });
  const closed = once(child, 'close');
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  const traffic: { method: string; sent: number; received: number; ms: number }[] = [];
  let id = 0;
  async function rpc(method: string, params: unknown) {
    const payload = { jsonrpc: '2.0', id: ++id, method, params };
    const request = `${JSON.stringify(payload)}\n`;
    const measure = {
      method: method === 'tools/call' ? String((params as { name: string }).name) : method,
      sent: Buffer.byteLength(request),
      received: 0,
      ms: 0,
    };
    traffic.push(measure);
    const start = performance.now();
    child.stdin.write(request);
    const timeout = setTimeout(() => child.kill(), 30000);
    try {
      for (;;) {
        const row = await reader.next();
        if (row.done) throw new Error(`MCP cerrado en ${method}`);
        measure.received += Buffer.byteLength(row.value) + 1;
        measure.ms = performance.now() - start;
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
    const ready = '{"jsonrpc":"2.0","method":"notifications/initialized"}\n';
    traffic.push({ method: 'initialized', sent: Buffer.byteLength(ready), received: 0, ms: 0 });
    child.stdin.write(ready);
  } catch (error) {
    child.kill();
    throw error;
  }
  return {
    rpc,
    traffic,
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
