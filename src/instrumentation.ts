import type { Instrumentation } from "next";

/** One line for each page or action that failed on the server, so that the reason can be found in the service's log.
 *  Only codes and the route pattern: never a message, an address with its parameters, or anything a person typed. */
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  const { code, digest, name, cause } = error as { code?: unknown; digest?: unknown; name?: unknown; cause?: { code?: unknown } };
  const plain = (value: unknown) => typeof value === "string" && /^[\w.;-]{1,60}$/.test(value) ? value : undefined;
  console.error(JSON.stringify({ severity: "ERROR", event: "request_failed", route: context.routePath, kind: context.routeType,
    name: plain(name), code: plain(code) ?? plain(cause?.code), digest: plain(digest) }));
};
