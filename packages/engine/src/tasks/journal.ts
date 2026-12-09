/**
 * FTIE-5 · Transaction Coordinator del ledger de tareas.
 *
 * Una transición escribe tres archivos (ledger, registro, ancla). Tres escrituras atómicas no forman una
 * transacción: un corte entre ellas dejaba el registro y el ledger en desacuerdo. Protocolo:
 *
 * 1. Intención: `ID.txn.json` (exclusivo, fsync) con el evento, el registro y el ancla completos.
 * 2. Commit: el evento se añade al ledger con fsync. Es el único punto de verdad.
 * 3. Aplicación: registro y ancla con reemplazo atómico y durable.
 * 4. Cierre: se borra la intención.
 *
 * Recuperación (bajo el lock de la tarea, antes de cualquier lectura que decida algo):
 * - el último evento del ledger es el de la intención → roll-forward (registro y ancla), idempotente;
 * - el ledger termina en el evento anterior (`prev_hash`) → rollback (se borra la intención);
 * - una línea final incompleta que es prefijo del evento de la intención → se trunca (escritura nunca
 *   confirmada) y se aplica el rollback;
 * - cualquier otra combinación (línea incompleta sin intención, intención que no encaja, esquema
 *   desconocido) falla cerrado con FKR-TSK-002 y pide intervención humana: nunca se completa una tarea para
 *   resolver una inconsistencia.
 */
import { constants } from 'node:fs';
import { open, readFile, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { FokerError } from '@foker/core';
import type { TaskEvent, TaskRecord } from '@foker/schemas';
import { fsyncDir, writeDurable } from '../integrity/evidence.js';
import { appendDurable, atomicJson, faultPoint } from './storage.js';

export const TXN_SUFFIX = '.txn.json';
export const TXN_SCHEMA = 'foker.task-txn/1';

export interface TaskTxnPaths {
  journal: string;
  events: string;
  record: string;
  anchor: string;
}
export interface TaskTxn {
  event: TaskEvent;
  task: TaskRecord;
  anchor: { count: number; hash: string };
}
export interface JournalRecovery {
  action: 'none' | 'rolled_forward' | 'rolled_back';
  torn_tail_removed: boolean;
}

const human = (message: string) =>
  new FokerError('FKR-TSK-002', `${message}. Recuperación indeterminada: requiere intervención humana.`);

export async function writeTaskTransaction(paths: TaskTxnPaths, txn: TaskTxn): Promise<void> {
  try {
    await writeDurable(paths.journal, `${JSON.stringify({ schema: TXN_SCHEMA, ...txn })}\n`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw human('Transacción anterior de la tarea sin recuperar');
    throw error;
  }
  faultPoint('task.after-intent');
  await appendDurable(paths.events, `${JSON.stringify(txn.event)}\n`);
  faultPoint('task.after-append');
  await atomicJson(paths.record, txn.task);
  faultPoint('task.after-record');
  await atomicJson(paths.anchor, txn.anchor);
  faultPoint('task.after-anchor');
  await unlink(paths.journal);
  await fsyncDir(dirname(paths.journal)).catch(() => {});
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function truncateTo(path: string, bytes: number) {
  const handle = await open(path, constants.O_RDWR | constants.O_NOFOLLOW);
  try {
    await handle.truncate(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function recoverTaskJournal(
  paths: TaskTxnPaths,
  hash: (value: unknown) => string,
): Promise<JournalRecovery> {
  const journal = await readOptional(paths.journal);
  let events = (await readOptional(paths.events)) ?? '';
  const tail = events.length && !events.endsWith('\n') ? events.slice(events.lastIndexOf('\n') + 1) : '';
  if (journal === null) {
    if (tail) throw human('El ledger termina en un registro incompleto y no hay transacción pendiente');
    return { action: 'none', torn_tail_removed: false };
  }
  let txn: (TaskTxn & { schema?: string }) | null = null;
  try {
    txn = JSON.parse(journal) as TaskTxn & { schema?: string };
  } catch {
    // Intención incompleta: se escribe y sincroniza antes de tocar nada más, así que nada se aplicó.
    if (tail) throw human('Intención y ledger incompletos a la vez');
    await unlink(paths.journal);
    await fsyncDir(dirname(paths.journal)).catch(() => {});
    return { action: 'rolled_back', torn_tail_removed: false };
  }
  if (txn?.schema !== TXN_SCHEMA || !txn.event || !txn.task || !txn.anchor)
    throw human('Intención de transacción con formato desconocido');
  let tornRemoved = false;
  if (tail) {
    if (!`${JSON.stringify(txn.event)}\n`.startsWith(tail))
      throw human('Registro final del ledger ajeno a la transacción');
    const keep = Buffer.byteLength(events, 'utf8') - Buffer.byteLength(tail, 'utf8');
    await truncateTo(paths.events, keep);
    events = events.slice(0, events.length - tail.length);
    tornRemoved = true;
  }
  const lines = events.split('\n').filter(Boolean);
  const last = lines.length ? (JSON.parse(lines[lines.length - 1] as string) as TaskEvent) : undefined;
  if (last && hash(last) === txn.anchor.hash && txn.anchor.count === lines.length) {
    await atomicJson(paths.record, txn.task);
    await atomicJson(paths.anchor, txn.anchor);
    await unlink(paths.journal);
    await fsyncDir(dirname(paths.journal)).catch(() => {});
    return { action: 'rolled_forward', torn_tail_removed: tornRemoved };
  }
  if (txn.event.prev_hash === (last ? hash(last) : null) && txn.anchor.count === lines.length + 1) {
    await unlink(paths.journal);
    await fsyncDir(dirname(paths.journal)).catch(() => {});
    return { action: 'rolled_back', torn_tail_removed: tornRemoved };
  }
  throw human('La transacción pendiente no corresponde al estado del ledger');
}
