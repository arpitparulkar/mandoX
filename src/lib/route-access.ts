const publicPaths = new Set(["/", "/api/demo-login", "/api/health"]);

export function isPublicPath(pathname: string): boolean {
  return publicPaths.has(pathname);
}
