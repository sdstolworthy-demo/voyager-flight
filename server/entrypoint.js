// Lambda entrypoint: the Amplify runtime binds AWS_LAMBDA_HTTP_ENDPOINT, hands it to the
// server as HOST/PORT, waits for /healthz, and handles SIGTERM.
import { startProxy } from "@aws-amplifygen3/nodejs-server-runtime";

await startProxy({
  serverEntry: "./server.cjs",
  moduleSystem: "cjs",
  envMapping: { host: "HOST", port: "PORT" },
  healthCheck: { path: "/healthz" },
  logPrefix: "[voyager-ssr]",
});
