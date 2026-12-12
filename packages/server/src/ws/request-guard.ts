/**
 * Protection against DNS rebinding and cross-site WebSocket hijacking:
 * only accept requests addressed to the loopback server by name, and
 * WebSocket upgrades coming from our own pages.
 */

export function allowedHosts(port: number): Set<string> {
  return new Set([`127.0.0.1:${String(port)}`, `localhost:${String(port)}`]);
}

export function allowedOrigins(port: number, extraOrigins: readonly string[]): Set<string> {
  return new Set([
    `http://127.0.0.1:${String(port)}`,
    `http://localhost:${String(port)}`,
    ...extraOrigins,
  ]);
}

export function isAllowedHost(host: string | undefined, port: number): boolean {
  return host !== undefined && allowedHosts(port).has(host.toLowerCase());
}

/** A WebSocket upgrade must carry an Origin header that we know. */
export function isAllowedOrigin(
  origin: string | undefined,
  port: number,
  extraOrigins: readonly string[],
): boolean {
  return origin !== undefined && allowedOrigins(port, extraOrigins).has(origin.toLowerCase());
}
