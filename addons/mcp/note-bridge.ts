import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import net, { type Server, type Socket } from 'node:net';
import path from 'node:path';
import { bridgeEnabledFile, bridgeEndpointFile, pipePrefix, requestBytes, requestEnvelope, requestTimeoutMs, type NoteReply, type NoteRequest } from './note-bridge-protocol';
import { readFrame } from './note-bridge-transport';
import { atomicWrite } from '../../electron/storage';

export class NoteBridge {
  private server: Server | null = null;
  private sockets = new Set<Socket>();
  private settingQueue: Promise<unknown> = Promise.resolve();
  private readonly settingFile: string;
  private readonly endpointFile: string;

  constructor(profile: string, private dispatch: (request: NoteRequest) => Promise<NoteReply>) {
    this.settingFile = path.join(profile, bridgeEnabledFile);
    this.endpointFile = path.join(profile, bridgeEndpointFile);
  }

  get enabled() { return this.server !== null; }

  async restore() {
    const enabled = await fs.stat(this.settingFile).then(() => true, () => false);
    if (enabled) await this.start();
  }

  setEnabled(enabled: boolean) {
    const change = this.settingQueue.catch(() => {}).then(async () => {
      if (enabled) {
        await this.start();
        try { await atomicWrite(this.settingFile, 'enabled\n'); }
        catch (error) { this.stop(); throw error; }
      } else {
        await fs.rm(this.settingFile, { force: true });
        this.stop();
        // The dead pipe already rejects connections even if endpoint cleanup fails.
        await fs.rm(this.endpointFile, { force: true }).catch(() => {});
      }
      return this.enabled;
    });
    this.settingQueue = change;
    return change;
  }

  private async start() {
    if (this.server) return;
    const id = randomUUID();
    const token = randomBytes(32);
    const server = net.createServer((socket) => { void this.handle(socket, token); });
    server.maxConnections = 16;
    server.on('error', () => {});
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(pipePrefix + id, () => { server.off('error', reject); resolve(); });
      });
      await atomicWrite(this.endpointFile, JSON.stringify({ id, token: token.toString('hex') }));
      this.server = server;
    } catch (error) {
      server.close();
      throw error;
    }
  }

  private async handle(socket: Socket, token: Buffer) {
    this.sockets.add(socket);
    socket.on('error', () => {});
    socket.once('close', () => this.sockets.delete(socket));
    const timer = setTimeout(() => socket.destroy(), requestTimeoutMs * 2);
    socket.once('close', () => clearTimeout(timer));
    try {
      const message = requestEnvelope.safeParse(await readFrame(socket, requestBytes, requestTimeoutMs));
      if (!message.success || !timingSafeEqual(Buffer.from(message.data.token, 'hex'), token)) {
        socket.end('{"ok":false,"error":"Invalid NoteSimple bridge request."}\n');
        return;
      }
      const reply = await this.dispatch(message.data.request);
      socket.end(JSON.stringify(reply) + '\n');
    } catch {
      socket.end('{"ok":false,"error":"NoteSimple could not complete the request. Check the tab before retrying a write."}\n');
    }
  }

  stop() {
    this.server?.close();
    this.server = null;
    for (const socket of this.sockets) socket.destroy();
  }
}
