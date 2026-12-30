import type { Access } from "./account";
import { backendUrl, call, post } from "./backend";

export type AppPermissions = {
  remoteControl: Access;
  goLive: boolean;
  preview: boolean;
  editSettings: boolean;
  secrets: boolean;
  moderate: boolean;
};

export type App = {
  id: string;
  name: string;
  address: string | null;
  permissions: AppPermissions;
  createdAt: number;
  lastUsed: number | null;
};

export type Apps = { url: string; apps: App[]; token?: string };

export type AppRequest = { name: string; address: string; local: boolean };

export const readOnly: AppPermissions = {
  remoteControl: "none",
  goLive: false,
  preview: false,
  editSettings: false,
  secrets: false,
  moderate: false,
};

export const withRemoteControl = (
  permissions: AppPermissions,
  remoteControl: Access,
): AppPermissions => ({
  ...permissions,
  remoteControl,
  goLive: permissions.goLive && remoteControl === "control",
  preview: permissions.preview && remoteControl !== "none",
  secrets: permissions.secrets && remoteControl !== "none",
  moderate: permissions.moderate && remoteControl === "control",
});

export const mcpUrl = () => new URL(`${backendUrl}/mcp`, location.href).href;

export const fetchApps = (session: string) => call<Apps>("/account/apps", session);

export const createAppToken = (session: string, name: string, permissions: AppPermissions) =>
  call<Apps>("/account/apps/tokens", session, post({ name, permissions }));

export const changeAppPermissions = (session: string, id: string, permissions: AppPermissions) =>
  call<Apps>(`/account/apps/${encodeURIComponent(id)}/permissions`, session, post(permissions));

export const removeApp = (session: string, id: string) =>
  call<Apps>(`/account/apps/${encodeURIComponent(id)}/remove`, session, post());

export const fetchAppRequest = (session: string, request: string) =>
  call<AppRequest>("/account/apps/request", session, post({ request }));

export const connectApp = (session: string, request: string, permissions: AppPermissions | null) =>
  call<{ redirect: string }>("/account/apps/connect", session, post({ request, permissions }));

const requestKey = "appRequest";

export const appRequestOf = (hash: string) => /^#request=([\w.-]+)$/.exec(hash)?.[1] ?? null;

export function keepAppRequest(request: string) {
  try {
    sessionStorage.setItem(requestKey, JSON.stringify({ request, at: Date.now() }));
  } catch {}
}

export function takeAppRequest(): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(requestKey) ?? "null") as {
      request: string;
      at: number;
    } | null;
    sessionStorage.removeItem(requestKey);
    return kept && Date.now() - kept.at < 600_000 ? kept.request : null;
  } catch {
    return null;
  }
}
