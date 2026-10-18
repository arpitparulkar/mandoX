const publicPaths = new Set(["/", "/api/demo-login", "/api/health", "/api/paypal/webhook"]);

export function isPublicPath(pathname: string): boolean {
  return publicPaths.has(pathname);
}
