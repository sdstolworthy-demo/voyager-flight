// Lambda entrypoint. Amplify compute passes the address to listen on as
// AWS_LAMBDA_HTTP_ENDPOINT ("host:port"); the Express server reads HOST and PORT.
import { createRequire } from "node:module";

const endpoint = process.env.AWS_LAMBDA_HTTP_ENDPOINT ?? "";
const split = endpoint.lastIndexOf(":");
if (split > 0) {
  process.env.HOST = endpoint.slice(0, split).replace(/^\[|\]$/g, "");
  process.env.PORT = endpoint.slice(split + 1);
}

process.on("SIGTERM", () => {
  // Give in-flight renders a moment, then exit before the runtime kills us.
  setTimeout(() => process.exit(0), 300).unref();
});

createRequire(import.meta.url)("./server.cjs");
