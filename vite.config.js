import { defineConfig } from "vite";

// Amplify injects AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY into the build
// (and `aws amplifygen3 local run` into the dev server). Exposing the prefix lets the client read
// both; the publishable key grants only the anonymous role, so it is safe to ship.
export default defineConfig({
  envPrefix: ["VITE_", "AMPLIFY_BACKEND_"],
});
