import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { InfraiError, InfraiRealtime } from "./infrai_realtime.js";

export type AccountStatus = "active" | "suspended";
export type Tenant = { id: string; name: string; channel: string; status: AccountStatus };

export class WorkspaceRegistry {
  private readonly tenants = new Map<string, Tenant>();

  add(tenant: Tenant) { this.tenants.set(tenant.id, tenant); }
  suspend(id: string) {
    const tenant = this.require(id);
    tenant.status = "suspended";
    return tenant;
  }
  requireActive(id: string) {
    const tenant = this.require(id);
    if (tenant.status !== "active") throw new AccountAccessError("Account is suspended");
    return tenant;
  }
  private require(id: string) {
    const tenant = this.tenants.get(id);
    if (!tenant) throw new AccountAccessError("Account was not found", 404);
    return tenant;
  }
}

export class AccountAccessError extends Error {
  public readonly status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

const onboardingBody = z.object({ tenant_id: z.string().min(1), tenant_name: z.string().min(1) }).strict();
const tokenBody = z.object({ tenant_id: z.string().min(1), learner_id: z.string().min(1) }).strict();
const suspendBody = z.object({ tenant_id: z.string().min(1) }).strict();
const announcementBody = z.object({ tenant_id: z.string().min(1), text: z.string().min(1).max(500) }).strict();

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function json(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(value));
}

export function buildService(realtime: InfraiRealtime, registry = new WorkspaceRegistry()) {
  return createServer(async (request, response) => {
    try {
      if (request.method === "POST" && request.url === "/tenants/onboard") {
        const input = onboardingBody.parse(await readBody(request));
        const channel = `tenant-${input.tenant_id}-classroom`;
        await realtime.createChannel(channel, `onboard-${input.tenant_id}`);
        const tenant = { id: input.tenant_id, name: input.tenant_name, channel, status: "active" as const };
        registry.add(tenant);
        return json(response, 201, tenant);
      }
      if (request.method === "POST" && request.url === "/chat/token") {
        const input = tokenBody.parse(await readBody(request));
        const tenant = registry.requireActive(input.tenant_id);
        const clientId = `${tenant.id}:${input.learner_id}`;
        const issued = await realtime.issueToken(clientId, [tenant.channel], `token-${clientId}`);
        return json(response, 200, { channel: tenant.channel, token: issued.token });
      }
      if (request.method === "POST" && request.url === "/admin/suspend") {
        const input = suspendBody.parse(await readBody(request));
        return json(response, 200, registry.suspend(input.tenant_id));
      }
      if (request.method === "POST" && request.url === "/admin/announcement") {
        const input = announcementBody.parse(await readBody(request));
        const tenant = registry.requireActive(input.tenant_id);
        await realtime.publish(tenant.channel, "course.announcement", { text: input.text }, tenant.id, randomUUID());
        return json(response, 202, { channel: tenant.channel, published: true });
      }
      if (request.method === "GET" && request.url?.startsWith("/admin/presence/")) {
        const tenantId = decodeURIComponent(request.url.slice("/admin/presence/".length));
        const tenant = registry.requireActive(tenantId);
        return json(response, 200, await realtime.presence(tenant.channel));
      }
      return json(response, 404, { error: "Route not found" });
    } catch (error) {
      if (error instanceof z.ZodError) return json(response, 400, { error: "Invalid request body", details: error.issues });
      if (error instanceof AccountAccessError) return json(response, error.status, { error: error.message });
      if (error instanceof InfraiError) return json(response, error.status >= 400 && error.status < 500 ? error.status : 502, { error: error.message, code: error.code });
      return json(response, 502, { error: error instanceof Error ? error.message : "Request failed" });
    }
  });
}

if (process.argv[1]?.endsWith("learning_workspace_service.ts")) {
  const apiKey = process.env.INFRAI_API_KEY;
  if (!apiKey) throw new Error("Set INFRAI_API_KEY before starting the service");
  const port = Number(process.env.PORT ?? 3000);
  buildService(new InfraiRealtime(apiKey)).listen(port, () => console.log(`Learning workspace chat listening on http://localhost:${port}`));
}
