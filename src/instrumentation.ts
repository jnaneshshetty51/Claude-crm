/** Server error logging with enough context to find the request. Plug Sentry in here if you add it. */
export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routePath: string; routeType: string }) {
  const e = err as { message?: string; digest?: string; stack?: string };
  console.error(JSON.stringify({ level: "error", at: new Date().toISOString(), msg: e.message, digest: e.digest, path: request.path, method: request.method, route: context.routePath, type: context.routeType }));
}
