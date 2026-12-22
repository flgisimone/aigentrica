// The stdio bridge between the client and the server of the version in use (ADR D1-D3, proved in F150-01). It reads only
// `id` and `method` of each JSON-RPC line, without the MCP SDK: it keeps the client's initialize to repeat it to a new
// child, counts the open requests both ways, renumbers the child's requests to the client so two children never collide,
// and switches version only at a quiet moment, never forcing it. A new version that does not start never goes in use;
// one that falls in its first minute gives way to the previous one.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { LAUNCHER_CONTRACT, LAUNCHER_ENV, PREPARE_TIMEOUT_MS, READY_MAX_MS, ROLLBACK_WINDOW_MS, STOP_GRACE_MS } from "./contract.ts";

export type Message = Record<string, unknown>;
type Id = string | number;

export interface ChildHandle {
  send(message: Message): void;
  /** Closes stdin, then terminates after a grace period; `now` terminates at once (the session is closing). */
  stop(now?: boolean): void;
}
export interface ChildEvents {
  message(message: Message): void;
  exit(): void;
}
export type SpawnChild = (version: string, events: ChildEvents) => ChildHandle;

export interface BridgeOptions {
  spawn: SpawnChild;
  toClient(message: Message): void;
  /**
   * A version that did not start, or fell soon after the switch: the caller marks it invalid. `slow`: it only went over
   * the start time, which a slow computer can cause too, so it may be tried again (SEC-150-14).
   */
  failed(version: string, reason: string, slow: boolean): void;
  /** The version switched to, after the notifications. */
  switched(from: string, to: string): void;
  /** The version gone back to, because `from` did not start or fell soon after the switch (ADR D3). */
  restored(from: string, to: string): void;
  /** The verified version to go back to from this one, if any. */
  previous(version: string): string | undefined;
  /** No child can run any more: the caller exits. */
  gone(reason: string): void;
  log?(event: string, data?: Record<string, string | number>): void;
  now?: () => number;
  prepareMs?: number;
  readyMaxMs?: number;
  rollbackMs?: number;
}

interface Child {
  version: string;
  handle: ChildHandle;
  /** Ready to receive the client's messages (the first child at once: the client initializes it). */
  ready: boolean;
  stopped: boolean;
  startedAt: number;
  timer?: NodeJS.Timeout;
}

const INIT_ID = "aigentrica-launcher-init";
const TOOLS_ID = "aigentrica-launcher-tools";
const LIST_CHANGED = ["notifications/tools/list_changed", "notifications/prompts/list_changed"];
const MAX_RESTARTS = 3;

const isRequest = (m: Message) => typeof m.method === "string" && (typeof m.id === "string" || typeof m.id === "number");
const isResponse = (m: Message) => m.method === undefined && (typeof m.id === "string" || typeof m.id === "number");
const key = (id: Id) => `${typeof id}:${id}`;

export class Bridge {
  private readonly o: BridgeOptions;
  private readonly now: () => number;
  private active: Child | undefined;
  private prepared: Child | undefined;
  private initRequest: Message | undefined;
  private initialized: Message | undefined;
  /** The client's requests without an answer, with the child that has them. */
  private readonly openClient = new Map<string, Child>();
  /** The children's requests to the client, by the launcher's id. */
  private readonly openServer = new Map<string, { child: Child; id: Id }>();
  private readonly queue: Message[] = [];
  private seq = 0;
  private switchedAt = 0;
  private restarts: number[] = [];
  private offered: string | undefined;
  private initTimer: NodeJS.Timeout | undefined;

  constructor(options: BridgeOptions) {
    this.o = options;
    this.now = options.now ?? Date.now;
  }

  get version(): string | undefined {
    return this.active?.version;
  }

  get quiet(): boolean {
    return this.openClient.size === 0 && this.openServer.size === 0;
  }

  start(version: string): void {
    this.active = this.launch(version, true);
  }

  /** A newer verified version: prepared beside the one in use, switched to at the first quiet moment (ADR D2). */
  offer(version: string): void {
    if (version === this.active?.version || this.prepared) return;
    if (!this.initialized || !this.active?.ready) {
      this.offered = version;
      return;
    }
    this.offered = undefined;
    const child = this.launch(version, false);
    this.prepared = child;
    this.replayInit(child);
    child.timer = setTimeout(() => this.prepareFailed(child, "no answer within the start time", true), this.o.prepareMs ?? PREPARE_TIMEOUT_MS);
  }

  fromClient(message: Message): void {
    if (isResponse(message)) {
      const open = this.openServer.get(String(message.id));
      if (!open) return;
      this.openServer.delete(String(message.id));
      if (!open.child.stopped) open.child.handle.send({ ...message, id: open.id });
      this.maybeSwitch();
      return;
    }
    if (message.method === "initialize") this.initRequest = message;
    if (message.method === "notifications/initialized") this.initialized = message;
    const target = this.ownerOfCancel(message) ?? this.active;
    if (!target || !target.ready) {
      this.queue.push(message);
      return;
    }
    this.deliver(target, message);
  }

  /**
   * Stops every child at once: the client closed the connection. Not gracefully, because a server with a form open does
   * not end on stdin's end, and the launcher exits before any grace period would run out.
   */
  close(): void {
    clearTimeout(this.initTimer);
    for (const child of [this.active, this.prepared]) if (child) this.stop(child, true);
  }

  private deliver(child: Child, message: Message): void {
    if (isRequest(message)) {
      this.openClient.set(key(message.id as Id), child);
      if (message.method === "initialize") this.watchInit(child);
    }
    child.handle.send(message);
    if (message.method === "notifications/initialized" && this.offered) this.offer(this.offered);
  }

  /** notifications/cancelled goes to the child that has the request. */
  private ownerOfCancel(message: Message): Child | undefined {
    if (message.method !== "notifications/cancelled") return undefined;
    const id = (message.params as { requestId?: Id } | undefined)?.requestId;
    return id === undefined ? undefined : this.openClient.get(key(id));
  }

  private launch(version: string, ready: boolean): Child {
    const child: Child = { version, ready, stopped: false, startedAt: this.now(), handle: undefined as unknown as ChildHandle };
    child.handle = this.o.spawn(version, { message: (m) => this.fromChild(child, m), exit: () => this.exited(child) });
    this.o.log?.("child started", { version });
    return child;
  }

  private replayInit(child: Child): void {
    child.handle.send({ ...this.initRequest, id: INIT_ID });
  }

  /** ADR D3 at startup: the version in use must answer the initialize within the start time. */
  private watchInit(child: Child): void {
    clearTimeout(this.initTimer);
    this.initTimer = setTimeout(() => this.startFailed(child, "no answer to initialize", true), this.o.prepareMs ?? PREPARE_TIMEOUT_MS);
  }

  private fromChild(child: Child, message: Message): void {
    if (child === this.prepared) return this.fromPrepared(child, message);
    if (child === this.active && !child.ready) return this.fromRestarted(child, message);
    if (isResponse(message)) {
      const k = key(message.id as Id);
      if (this.openClient.get(k) !== child) return;
      this.openClient.delete(k);
      if (this.initRequest && message.id === this.initRequest.id) clearTimeout(this.initTimer);
      this.o.toClient(message);
      this.maybeSwitch();
      return;
    }
    if (child !== this.active) return;
    if (isRequest(message)) {
      const id = `aigentrica-launcher-${++this.seq}`;
      this.openServer.set(id, { child, id: message.id as Id });
      this.o.toClient({ ...message, id });
      return;
    }
    this.o.toClient(message);
  }

  /** The new child answers the repeated initialize, then tools/list as the proof that it works (ADR D2.1). */
  private fromPrepared(child: Child, message: Message): void {
    if (message.id === INIT_ID) {
      if (message.error || !message.result) return this.prepareFailed(child, "initialize refused");
      if (this.initialized) child.handle.send(this.initialized);
      child.handle.send({ jsonrpc: "2.0", id: TOOLS_ID, method: "tools/list", params: {} });
      return;
    }
    if (message.id !== TOOLS_ID) return;
    if (!Array.isArray((message.result as { tools?: unknown } | undefined)?.tools)) return this.prepareFailed(child, "tools/list failed");
    clearTimeout(child.timer);
    child.ready = true;
    child.timer = setTimeout(() => {
      // ADR D2: not two servers alive for long; it is prepared again at the next offer.
      if (this.prepared !== child) return;
      this.prepared = undefined;
      this.stop(child);
      this.o.log?.("prepared child closed, no quiet moment", { version: child.version });
    }, this.o.readyMaxMs ?? READY_MAX_MS);
    this.maybeSwitch();
  }

  /** A child started in place of a fallen one: ready after the repeated initialize, then the queued messages go. */
  private fromRestarted(child: Child, message: Message): void {
    if (message.id !== INIT_ID) return;
    clearTimeout(child.timer);
    if (message.error || !message.result) return this.startFailed(child, "initialize refused");
    if (this.initialized) child.handle.send(this.initialized);
    child.ready = true;
    for (const name of LIST_CHANGED) this.o.toClient({ jsonrpc: "2.0", method: name });
    this.flush();
  }

  private flush(): void {
    for (const message of this.queue.splice(0)) this.fromClient(message);
  }

  private maybeSwitch(): void {
    const next = this.prepared;
    if (!next?.ready || !this.quiet || !this.active) return;
    clearTimeout(next.timer);
    const old = this.active;
    this.prepared = undefined;
    this.active = next;
    this.switchedAt = this.now();
    this.stop(old);
    for (const name of LIST_CHANGED) this.o.toClient({ jsonrpc: "2.0", method: name });
    this.o.log?.("switched", { from: old.version, to: next.version });
    this.o.switched(old.version, next.version);
    this.flush();
  }

  private prepareFailed(child: Child, reason: string, slow = false): void {
    if (this.prepared !== child) return;
    clearTimeout(child.timer);
    this.prepared = undefined;
    this.stop(child);
    this.o.log?.("prepare failed", { version: child.version, reason });
    this.o.failed(child.version, reason, slow);
  }

  private stop(child: Child, now = false): void {
    if (child.stopped && !now) return;
    child.stopped = true;
    clearTimeout(child.timer);
    child.handle.stop(now);
  }

  /** The answer for the requests a fallen child had: an error, never repeated (F150-01, modes «error» and «repeat»). */
  private failOpen(child: Child): void {
    for (const [k, owner] of this.openClient) {
      if (owner !== child) continue;
      this.openClient.delete(k);
      const id = k.startsWith("number:") ? Number(k.slice(7)) : k.slice(7);
      if (this.initRequest && id === this.initRequest.id) continue;
      this.o.toClient({ jsonrpc: "2.0", id, error: { code: -32603, message: "AIgentrica's server stopped during the call; try again." } });
    }
    for (const [id, open] of this.openServer) if (open.child === child) this.openServer.delete(id);
  }

  private exited(child: Child): void {
    clearTimeout(child.timer);
    if (child === this.prepared) return this.prepareFailed(child, "exited while starting");
    if (child.stopped || child !== this.active) return;
    child.stopped = true;
    this.o.log?.("child exited", { version: child.version });
    const initOpen = this.initRequest !== undefined && this.openClient.get(key(this.initRequest.id as Id)) === child;
    this.failOpen(child);
    if (initOpen || !this.initialized) return this.startFailed(child, "exited before initialize");
    if (this.switchedAt > 0 && this.now() - this.switchedAt < (this.o.rollbackMs ?? ROLLBACK_WINDOW_MS)) {
      this.o.failed(child.version, "exited soon after the switch", false);
      const back = this.o.previous(child.version);
      if (back) {
        this.replace(back);
        return this.o.restored(child.version, back);
      }
    }
    this.restarts = [...this.restarts.filter((t) => this.now() - t < 60_000), this.now()];
    if (this.restarts.length > MAX_RESTARTS) return this.o.gone("the server keeps stopping");
    this.replace(child.version);
  }

  /** ADR D3 at startup: the version in use does not answer; the previous one, if verified, takes the same initialize. */
  private startFailed(child: Child, reason: string, slow = false): void {
    clearTimeout(this.initTimer);
    this.stop(child);
    this.o.failed(child.version, reason, slow);
    const back = this.o.previous(child.version);
    if (!back) return this.o.gone(`${child.version}: ${reason}`);
    const next = this.launch(back, true);
    this.active = next;
    this.o.restored(child.version, back);
    if (!this.initialized && this.initRequest) {
      // The client still waits for its initialize: the previous version answers it.
      this.deliver(next, this.initRequest);
      this.flush();
      return;
    }
    next.ready = false;
    this.replayInit(next);
    next.timer = setTimeout(() => this.startFailed(next, "no answer to initialize", true), this.o.prepareMs ?? PREPARE_TIMEOUT_MS);
  }

  /** A fallen child replaced by `version`, initialized by the launcher; the client's messages wait meanwhile. */
  private replace(version: string): void {
    const next = this.launch(version, false);
    this.active = next;
    this.switchedAt = 0;
    this.replayInit(next);
    next.timer = setTimeout(() => this.startFailed(next, "no answer to initialize", true), this.o.prepareMs ?? PREPARE_TIMEOUT_MS);
  }
}

/** The children still running, terminated if the launcher exits in any way, so no server outlives its session. */
const running = new Set<{ kill(): boolean }>();
process.once("exit", () => {
  for (const child of running) child.kill();
});

/** The real child: `node server.js` of the version, line-delimited JSON on stdio, stderr to the client's log. */
export function processSpawner(script: (version: string) => string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): SpawnChild {
  return (version, events) => {
    const child = spawn(process.execPath, [script(version), ...args], { stdio: ["pipe", "pipe", "inherit"], env: { ...env, [LAUNCHER_ENV]: String(LAUNCHER_CONTRACT) }, windowsHide: true });
    child.stdin.on("error", () => {});
    child.on("error", () => {});
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (!line.trim()) return;
      try {
        const message: unknown = JSON.parse(line);
        if (typeof message === "object" && message !== null && !Array.isArray(message)) events.message(message as Message);
      } catch {
        // not JSON-RPC: dropped
      }
    });
    running.add(child);
    child.on("exit", () => {
      running.delete(child);
      events.exit();
    });
    return {
      send: (message) => {
        if (child.stdin.writable) child.stdin.write(`${JSON.stringify(message)}\n`);
      },
      stop: (now) => {
        child.stdin.end();
        if (now) child.kill();
        else setTimeout(() => child.kill(), STOP_GRACE_MS).unref();
      },
    };
  };
}
