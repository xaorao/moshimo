import { lookup } from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

function privateV4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function privateV6(ip: string): boolean {
  const x = ip.toLowerCase();
  if (x === "::" || x === "::1") return true;
  if (x.startsWith("::ffff:")) return privateV4(x.slice(7));
  if (/^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff")) return true;
  return false;
}

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  if (net.isIPv6(ip)) return privateV6(ip);
  return true;
}

export interface PublicTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

export async function resolvePublic(raw: string): Promise<PublicTarget | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return null;
  if (net.isIP(host)) return isPrivateAddress(host) ? null : { url, address: host, family: net.isIPv6(host) ? 6 : 4 };
  try {
    const addrs = await lookup(host, { all: true, verbatim: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) return null;
    return { url, address: addrs[0].address, family: addrs[0].family === 6 ? 6 : 4 };
  } catch {
    return null;
  }
}

export async function isPublicUrl(raw: string): Promise<URL | null> {
  return (await resolvePublic(raw))?.url ?? null;
}

export interface SafeResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function requestPinned(target: PublicTarget, init: { method: "HEAD" | "GET"; timeoutMs: number; headers?: Record<string, string>; maxBytes: number }): Promise<SafeResponse | null> {
  const mod = target.url.protocol === "https:" ? https : http;
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: SafeResponse | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const req = mod.request(
      target.url,
      {
        method: init.method,
        headers: { "accept-encoding": "identity", ...init.headers },
        servername: net.isIP(target.url.hostname) ? undefined : target.url.hostname,
        lookup: ((_host: string, opts: { all?: boolean }, cb: (...args: unknown[]) => void) => {
          if (opts?.all) cb(null, [{ address: target.address, family: target.family }]);
          else cb(null, target.address, target.family);
        }) as unknown as net.LookupFunction,
      },
      (res) => {
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : String(v);
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          if (size >= init.maxBytes) return;
          chunks.push(c);
          size += c.length;
          if (size >= init.maxBytes) {
            finish({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks).subarray(0, init.maxBytes).toString("utf8") });
            req.destroy();
          }
        });
        res.on("end", () => finish({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", () => finish(null));
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      finish(null);
    }, init.timeoutMs);
    req.on("error", () => finish(null));
    req.end();
  });
}

export async function safeFetch(raw: string, init: { method: "HEAD" | "GET"; timeoutMs: number; headers?: Record<string, string>; maxBytes?: number }): Promise<SafeResponse | null> {
  let current = raw;
  const maxBytes = init.maxBytes ?? (init.method === "HEAD" ? 0 : 64 * 1024);
  for (let hop = 0; hop < 4; hop++) {
    const target = await resolvePublic(current);
    if (!target) return null;
    const res = await requestPinned(target, { ...init, maxBytes });
    if (!res) return null;
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.location;
      if (!loc) return res;
      current = new URL(loc, target.url).href;
      continue;
    }
    return res;
  }
  return null;
}
