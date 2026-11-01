import { createRequire } from 'node:module';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { ProxyAgent } from 'undici';

// discord.js does not expose the agent option used by its Gateway WebSocket.
// Install the Gateway-only adapter before importing discord.js.
export function configureProxy(url: string | undefined): ProxyAgent | null {
  if (!url) return null;
  const ws = createRequire(import.meta.url)('ws');
  const Original = ws.WebSocket;
  const gatewayAgent = new HttpsProxyAgent(url);
  ws.WebSocket = class extends Original {
    constructor(address: string | URL, protocols?: string | string[], options?: Record<string, unknown>) {
      const host = new URL(address.toString()).hostname;
      super(address, protocols, host === 'gateway.discord.gg' ? {...options, agent: gatewayAgent} : options);
    }
  };
  return new ProxyAgent(url);
}
