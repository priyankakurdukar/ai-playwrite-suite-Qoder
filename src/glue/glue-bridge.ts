import { logger } from '../config/logger';
import { config } from '../config/config';
import { v4 as uuidv4 } from 'uuid';
import WebSocket from 'ws';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface GlueContext {
  name: string;
  data: Record<string, unknown>;
}

export interface GlueMethodDefinition {
  name: string;
  accepts?: string;
  returns?: string;
  description?: string;
}

export interface GlueMethodInvocation {
  name: string;
  args: Record<string, unknown>;
  target?: string; // target app instance
}

export interface GlueStreamSubscription {
  streamName: string;
  handler: (data: unknown) => void;
}

export interface GlueChannelMessage {
  channel: string;
  data: Record<string, unknown>;
}

export type GlueConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'mock';

interface RegisteredMethod {
  definition: GlueMethodDefinition;
  handler: (args: any) => any;
}

interface EventLogEntry {
  timestamp: string;
  type: string;
  detail: any;
}

interface RunningApp {
  name: string;
  id: string;
  context?: Record<string, unknown>;
}

interface WindowInfo {
  id: string;
  name: string;
  title: string;
}

// ---------------------------------------------------------------------------
// GlueBridge - manages connection to Glue42 Desktop (tick42glue)
// ---------------------------------------------------------------------------

export class GlueBridge {
  private status: GlueConnectionStatus = 'disconnected';
  private glue: any = null;
  private ws: WebSocket | null = null;
  private mockMode: boolean = false;
  private methodRegistry: Map<string, RegisteredMethod> = new Map();
  private contextStore: Map<string, GlueContext> = new Map();
  private channelStore: Map<string, Record<string, unknown>> = new Map();
  private channelSubscriptions: Map<string, Array<(data: Record<string, unknown>) => void>> = new Map();
  private contextSubscriptions: Map<string, Array<(data: Record<string, unknown>) => void>> = new Map();
  private currentChannel: string | null = null;
  private runningApps: Map<string, RunningApp> = new Map();
  private windows: Map<string, WindowInfo> = new Map();
  private eventLog: EventLogEntry[] = [];
  private stageChangeHandlers: Array<(from: string, to: string) => void> = [];

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------

  /**
   * Initialize connection -- try real Glue42 Desktop, fall back to mock mode.
   */
  async initialize(): Promise<void> {
    if (this.status === 'connected' || this.status === 'mock') {
      logger.warn('[GlueBridge] Already initialized, skipping');
      return;
    }

    this.status = 'connecting';
    this.logEvent('connection', { action: 'initialize_start' });
    logger.info('[GlueBridge] Attempting to connect to Glue42 Desktop...');

    try {
      await this.connectToGlue42();
      this.status = 'connected';
      this.logEvent('connection', { action: 'connected', mode: 'real' });
      logger.info('[GlueBridge] Connected to Glue42 Desktop');
    } catch (error: any) {
      logger.warn(
        `[GlueBridge] Could not connect to Glue42 Desktop: ${error.message}. Falling back to mock mode.`,
      );
      this.enableMockMode();
    }
  }

  /**
   * Attempt a real WebSocket-based connection to Glue42 Gateway.
   */
  private async connectToGlue42(): Promise<void> {
    const gwURL = config.glue42.gwURL;
    const appName = config.glue42.appName;

    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Connection to ${gwURL} timed out after 5000ms`));
      }, 5000);

      try {
        const ws = new WebSocket(gwURL);

        ws.on('open', () => {
          clearTimeout(timeout);
          // Send identity message
          const identityMsg = JSON.stringify({
            type: 'identity',
            application: appName,
            token: config.glue42.authToken || undefined,
          });
          ws.send(identityMsg);
          this.ws = ws;
          this.glue = { ws, appName };
          logger.info(`[GlueBridge] WebSocket connected to ${gwURL} as "${appName}"`);
          resolve();
        });

        ws.on('error', (err: Error) => {
          clearTimeout(timeout);
          reject(err);
        });

        ws.on('close', () => {
          logger.info('[GlueBridge] WebSocket connection closed');
          if (this.status === 'connected') {
            this.status = 'disconnected';
            this.logEvent('connection', { action: 'disconnected', reason: 'ws_close' });
          }
        });

        ws.on('message', (raw: WebSocket.Data) => {
          try {
            const msg = JSON.parse(raw.toString());
            this.handleIncomingMessage(msg);
          } catch {
            logger.debug('[GlueBridge] Received non-JSON message from gateway');
          }
        });
      } catch (err: any) {
        clearTimeout(timeout);
        reject(err);
      }
    });
  }

  /**
   * Handle incoming gateway messages (method invocations, context updates, etc.).
   */
  private handleIncomingMessage(msg: any): void {
    this.logEvent('gateway_message', { messageType: msg.type, payload: msg });

    if (msg.type === 'invoke' && msg.method) {
      const registered = this.methodRegistry.get(msg.method);
      if (registered) {
        try {
          const result = registered.handler(msg.args || {});
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'invoke_result', id: msg.id, result }));
          }
        } catch (err: any) {
          logger.error(`[GlueBridge] Error in method handler "${msg.method}": ${err.message}`);
        }
      }
    }

    if (msg.type === 'context_update' && msg.contextName) {
      const subs = this.contextSubscriptions.get(msg.contextName);
      if (subs) {
        subs.forEach((handler) => handler(msg.data || {}));
      }
    }

    if (msg.type === 'channel_data' && msg.channel) {
      const subs = this.channelSubscriptions.get(msg.channel);
      if (subs) {
        subs.forEach((handler) => handler(msg.data || {}));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Mock Mode
  // ---------------------------------------------------------------------------

  /**
   * Enable mock mode for testing without Glue42 Desktop.
   */
  enableMockMode(): void {
    this.mockMode = true;
    this.status = 'mock';
    this.glue = null;
    this.ws = null;
    this.logEvent('connection', { action: 'mock_mode_enabled' });
    logger.info('[GlueBridge] Mock mode enabled -- all operations simulated in-memory');
  }

  // ---------------------------------------------------------------------------
  // Connection Status
  // ---------------------------------------------------------------------------

  getStatus(): GlueConnectionStatus {
    return this.status;
  }

  // ---------------------------------------------------------------------------
  // Interop Methods
  // ---------------------------------------------------------------------------

  /**
   * Invoke a Glue42 interop method by name with arguments.
   */
  async invokeMethod(invocation: GlueMethodInvocation): Promise<unknown> {
    const { name, args, target } = invocation;
    logger.info(`[GlueBridge] invokeMethod: ${name}`, { args, target });
    this.logEvent('method_invoke', { name, args, target });

    if (this.mockMode) {
      // In mock mode: if we have a locally registered handler, call it
      const registered = this.methodRegistry.get(name);
      if (registered) {
        const result = await Promise.resolve(registered.handler(args));
        this.logEvent('method_invoke_result', { name, result });
        logger.info(`[GlueBridge] Mock invokeMethod "${name}" returned`, { result });
        return result;
      }
      // No handler registered -- return a simulated acknowledgement
      const mockResult = { mock: true, method: name, args, acknowledgedAt: new Date().toISOString() };
      this.logEvent('method_invoke_result', { name, result: mockResult, simulated: true });
      logger.info(`[GlueBridge] Mock invokeMethod "${name}" -- no handler, returning ack`);
      return mockResult;
    }

    // Real mode -- send via WebSocket
    return this.sendGatewayRequest('invoke', { method: name, args, target });
  }

  /**
   * Register a Glue42 interop method that other apps can invoke.
   */
  async registerMethod(definition: GlueMethodDefinition, handler: (args: any) => any): Promise<void> {
    logger.info(`[GlueBridge] registerMethod: ${definition.name}`);
    this.logEvent('method_register', { name: definition.name, description: definition.description });

    this.methodRegistry.set(definition.name, { definition, handler });

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'register_method',
          method: definition.name,
          accepts: definition.accepts,
          returns: definition.returns,
          description: definition.description,
        }),
      );
    }

    logger.info(`[GlueBridge] Method "${definition.name}" registered`);
  }

  // ---------------------------------------------------------------------------
  // Shared Contexts
  // ---------------------------------------------------------------------------

  /**
   * Set (replace) a shared context by name.
   */
  async setContext(name: string, data: Record<string, unknown>): Promise<void> {
    logger.info(`[GlueBridge] setContext: ${name}`, { data });
    this.logEvent('context_set', { name, data });

    this.contextStore.set(name, { name, data });

    // Notify local subscribers
    const subs = this.contextSubscriptions.get(name);
    if (subs) {
      subs.forEach((handler) => handler(data));
    }

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'set_context', contextName: name, data }));
    }

    logger.info(`[GlueBridge] Context "${name}" set`);
  }

  /**
   * Get the current value of a shared context.
   */
  async getContext(name: string): Promise<Record<string, unknown> | undefined> {
    logger.info(`[GlueBridge] getContext: ${name}`);
    this.logEvent('context_get', { name });

    if (this.mockMode) {
      const ctx = this.contextStore.get(name);
      return ctx ? ctx.data : undefined;
    }

    // Try local cache first, then gateway
    const cached = this.contextStore.get(name);
    if (cached) {
      return cached.data;
    }

    try {
      const result = await this.sendGatewayRequest('get_context', { contextName: name });
      if (result && typeof result === 'object') {
        const data = result as Record<string, unknown>;
        this.contextStore.set(name, { name, data });
        return data;
      }
    } catch (err: any) {
      logger.warn(`[GlueBridge] Failed to fetch context "${name}" from gateway: ${err.message}`);
    }

    return undefined;
  }

  /**
   * Subscribe to changes on a shared context.
   */
  async subscribeContext(name: string, handler: (data: Record<string, unknown>) => void): Promise<void> {
    logger.info(`[GlueBridge] subscribeContext: ${name}`);
    this.logEvent('context_subscribe', { name });

    if (!this.contextSubscriptions.has(name)) {
      this.contextSubscriptions.set(name, []);
    }
    this.contextSubscriptions.get(name)!.push(handler);

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'subscribe_context', contextName: name }));
    }

    // Immediately deliver current value if available
    const current = this.contextStore.get(name);
    if (current) {
      handler(current.data);
    }
  }

  /**
   * Merge a delta into an existing shared context.
   */
  async updateContext(name: string, delta: Record<string, unknown>): Promise<void> {
    logger.info(`[GlueBridge] updateContext: ${name}`, { delta });
    this.logEvent('context_update', { name, delta });

    const existing = this.contextStore.get(name);
    const merged = { ...(existing?.data || {}), ...delta };
    this.contextStore.set(name, { name, data: merged });

    // Notify local subscribers
    const subs = this.contextSubscriptions.get(name);
    if (subs) {
      subs.forEach((handler) => handler(merged));
    }

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update_context', contextName: name, delta }));
    }

    logger.info(`[GlueBridge] Context "${name}" updated`);
  }

  // ---------------------------------------------------------------------------
  // Channels
  // ---------------------------------------------------------------------------

  /**
   * Publish data to a Glue42 channel.
   */
  async publishToChannel(message: GlueChannelMessage): Promise<void> {
    const { channel, data } = message;
    logger.info(`[GlueBridge] publishToChannel: ${channel}`, { data });
    this.logEvent('channel_publish', { channel, data });

    // Store locally
    const existing = this.channelStore.get(channel) || {};
    const merged = { ...existing, ...data };
    this.channelStore.set(channel, merged);

    // Notify local subscribers
    const subs = this.channelSubscriptions.get(channel);
    if (subs) {
      subs.forEach((handler) => handler(merged));
    }

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'publish_channel', channel, data }));
    }

    logger.info(`[GlueBridge] Published to channel "${channel}"`);
  }

  /**
   * Subscribe to data published on a channel.
   */
  async subscribeToChannel(channel: string, handler: (data: Record<string, unknown>) => void): Promise<void> {
    logger.info(`[GlueBridge] subscribeToChannel: ${channel}`);
    this.logEvent('channel_subscribe', { channel });

    if (!this.channelSubscriptions.has(channel)) {
      this.channelSubscriptions.set(channel, []);
    }
    this.channelSubscriptions.get(channel)!.push(handler);

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'subscribe_channel', channel }));
    }

    // Deliver current data if any
    const current = this.channelStore.get(channel);
    if (current) {
      handler(current);
    }
  }

  /**
   * Join a channel (sets it as the current channel).
   */
  async joinChannel(channel: string): Promise<void> {
    logger.info(`[GlueBridge] joinChannel: ${channel}`);
    this.logEvent('channel_join', { channel });

    this.currentChannel = channel;

    if (!this.channelStore.has(channel)) {
      this.channelStore.set(channel, {});
    }

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'join_channel', channel }));
    }

    logger.info(`[GlueBridge] Joined channel "${channel}"`);
  }

  /**
   * Leave the current channel.
   */
  async leaveChannel(channel: string): Promise<void> {
    logger.info(`[GlueBridge] leaveChannel: ${channel}`);
    this.logEvent('channel_leave', { channel });

    if (this.currentChannel === channel) {
      this.currentChannel = null;
    }

    if (!this.mockMode && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_channel', channel }));
    }

    logger.info(`[GlueBridge] Left channel "${channel}"`);
  }

  /**
   * Get all known channel names.
   */
  async getChannels(): Promise<string[]> {
    logger.info('[GlueBridge] getChannels');
    this.logEvent('channel_list', {});

    if (this.mockMode) {
      return Array.from(this.channelStore.keys());
    }

    try {
      const result = await this.sendGatewayRequest('get_channels', {});
      if (Array.isArray(result)) {
        return result as string[];
      }
    } catch (err: any) {
      logger.warn(`[GlueBridge] Failed to fetch channels from gateway: ${err.message}`);
    }

    // Fall back to local store
    return Array.from(this.channelStore.keys());
  }

  // ---------------------------------------------------------------------------
  // App Management
  // ---------------------------------------------------------------------------

  /**
   * Launch a Glue42 application by name, optionally passing a startup context.
   * Returns the instance id.
   */
  async launchApp(appName: string, context?: Record<string, unknown>): Promise<string> {
    logger.info(`[GlueBridge] launchApp: ${appName}`, { context });
    const instanceId = uuidv4();
    this.logEvent('app_launch', { appName, instanceId, context });

    if (this.mockMode) {
      this.runningApps.set(instanceId, { name: appName, id: instanceId, context });
      // Also create a mock window for the app
      const windowId = uuidv4();
      this.windows.set(windowId, { id: windowId, name: appName, title: `${appName} - Instance` });
      logger.info(`[GlueBridge] Mock app "${appName}" launched with instanceId=${instanceId}`);
      return instanceId;
    }

    try {
      const result = await this.sendGatewayRequest('launch_app', { appName, context });
      const realId = (result as any)?.instanceId || instanceId;
      this.runningApps.set(realId, { name: appName, id: realId, context });
      logger.info(`[GlueBridge] App "${appName}" launched with instanceId=${realId}`);
      return realId;
    } catch (err: any) {
      logger.error(`[GlueBridge] Failed to launch app "${appName}": ${err.message}`);
      throw err;
    }
  }

  /**
   * Focus (bring to front) an app instance.
   */
  async focusApp(instanceId: string): Promise<void> {
    logger.info(`[GlueBridge] focusApp: ${instanceId}`);
    this.logEvent('app_focus', { instanceId });

    if (this.mockMode) {
      const app = this.runningApps.get(instanceId);
      if (!app) {
        throw new Error(`[GlueBridge] No running app with instanceId="${instanceId}"`);
      }
      logger.info(`[GlueBridge] Mock focused app "${app.name}" (${instanceId})`);
      return;
    }

    await this.sendGatewayRequest('focus_app', { instanceId });
  }

  /**
   * Close an app instance.
   */
  async closeApp(instanceId: string): Promise<void> {
    logger.info(`[GlueBridge] closeApp: ${instanceId}`);
    this.logEvent('app_close', { instanceId });

    if (this.mockMode) {
      const app = this.runningApps.get(instanceId);
      if (!app) {
        throw new Error(`[GlueBridge] No running app with instanceId="${instanceId}"`);
      }
      this.runningApps.delete(instanceId);
      // Remove associated mock windows
      for (const [wid, win] of this.windows.entries()) {
        if (win.name === app.name) {
          this.windows.delete(wid);
          break;
        }
      }
      logger.info(`[GlueBridge] Mock closed app "${app.name}" (${instanceId})`);
      return;
    }

    await this.sendGatewayRequest('close_app', { instanceId });
    this.runningApps.delete(instanceId);
  }

  /**
   * List all running app instances.
   */
  async getRunningApps(): Promise<Array<{ name: string; id: string }>> {
    logger.info('[GlueBridge] getRunningApps');
    this.logEvent('app_list', {});

    if (this.mockMode) {
      return Array.from(this.runningApps.values()).map((a) => ({ name: a.name, id: a.id }));
    }

    try {
      const result = await this.sendGatewayRequest('get_running_apps', {});
      if (Array.isArray(result)) {
        return result as Array<{ name: string; id: string }>;
      }
    } catch (err: any) {
      logger.warn(`[GlueBridge] Failed to fetch running apps: ${err.message}`);
    }

    return Array.from(this.runningApps.values()).map((a) => ({ name: a.name, id: a.id }));
  }

  // ---------------------------------------------------------------------------
  // Windows
  // ---------------------------------------------------------------------------

  /**
   * List all known windows.
   */
  async getWindows(): Promise<Array<{ id: string; name: string; title: string }>> {
    logger.info('[GlueBridge] getWindows');
    this.logEvent('window_list', {});

    if (this.mockMode) {
      return Array.from(this.windows.values());
    }

    try {
      const result = await this.sendGatewayRequest('get_windows', {});
      if (Array.isArray(result)) {
        return result as Array<{ id: string; name: string; title: string }>;
      }
    } catch (err: any) {
      logger.warn(`[GlueBridge] Failed to fetch windows: ${err.message}`);
    }

    return Array.from(this.windows.values());
  }

  /**
   * Focus a specific window.
   */
  async focusWindow(windowId: string): Promise<void> {
    logger.info(`[GlueBridge] focusWindow: ${windowId}`);
    this.logEvent('window_focus', { windowId });

    if (this.mockMode) {
      const win = this.windows.get(windowId);
      if (!win) {
        throw new Error(`[GlueBridge] No window with id="${windowId}"`);
      }
      logger.info(`[GlueBridge] Mock focused window "${win.title}" (${windowId})`);
      return;
    }

    await this.sendGatewayRequest('focus_window', { windowId });
  }

  // ---------------------------------------------------------------------------
  // Event Log -- for test assertions
  // ---------------------------------------------------------------------------

  /**
   * Retrieve all logged events.
   */
  getEventLog(): EventLogEntry[] {
    return [...this.eventLog];
  }

  /**
   * Clear the event log.
   */
  clearEventLog(): void {
    this.eventLog = [];
    logger.info('[GlueBridge] Event log cleared');
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  /**
   * Disconnect from Glue42 and clean up all state.
   */
  async disconnect(): Promise<void> {
    logger.info('[GlueBridge] Disconnecting...');
    this.logEvent('connection', { action: 'disconnect' });

    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }

    this.glue = null;
    this.status = 'disconnected';
    this.mockMode = false;
    this.methodRegistry.clear();
    this.contextStore.clear();
    this.channelStore.clear();
    this.channelSubscriptions.clear();
    this.contextSubscriptions.clear();
    this.currentChannel = null;
    this.runningApps.clear();
    this.windows.clear();

    logger.info('[GlueBridge] Disconnected and state cleared');
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /**
   * Log an event to the internal event log for later assertions.
   */
  private logEvent(type: string, detail: any): void {
    this.eventLog.push({
      timestamp: new Date().toISOString(),
      type,
      detail,
    });
  }

  /**
   * Send a request through the WebSocket gateway and wait for a response.
   */
  private async sendGatewayRequest(type: string, payload: Record<string, unknown>): Promise<unknown> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('[GlueBridge] WebSocket not connected');
    }

    const requestId = uuidv4();
    const message = JSON.stringify({ type, id: requestId, ...payload });

    return new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(`[GlueBridge] Gateway request "${type}" timed out after 10000ms`));
      }, 10000);

      const onMessage = (raw: WebSocket.Data) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.id === requestId) {
            cleanup();
            if (msg.error) {
              reject(new Error(msg.error));
            } else {
              resolve(msg.result !== undefined ? msg.result : msg);
            }
          }
        } catch {
          // Not the message we're looking for
        }
      };

      const cleanup = () => {
        clearTimeout(timeout);
        if (this.ws) {
          this.ws.removeListener('message', onMessage);
        }
      };

      this.ws!.on('message', onMessage);
      this.ws!.send(message);
    });
  }
}

// Singleton instance
export const glueBridge = new GlueBridge();
