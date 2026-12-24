import { spawn } from "node:child_process";
const mode = process.argv[2] === "start" ? "start" : "dev";
// macOS may resolve an enterprise certificate chain through its trusted keychain.
// Apply the supported Node flag before either process starts; verification stays enabled.
const useSystemCa = process.platform === "darwin" && process.allowedNodeEnvironmentFlags.has("--use-system-ca");
const childEnv = useSystemCa
  ? { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, "--use-system-ca"].filter(Boolean).join(" ") }
  : process.env;
const children = [
  spawn(process.execPath, ["node_modules/next/dist/bin/next", mode, ...process.argv.slice(3)], { stdio: "inherit", env: childEnv }),
  spawn(process.execPath, ["--experimental-strip-types", "scripts/sync-worker.ts"], { stdio: "inherit", env: childEnv }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  children.forEach((child) => child.kill("SIGTERM"));
  setTimeout(() => { children.forEach((child) => child.kill("SIGKILL")); process.exit(code); }, 2500).unref();
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
children.forEach((child) => { child.on("error", () => stop(1)); child.on("exit", (code) => stop(code ?? 1)); });
