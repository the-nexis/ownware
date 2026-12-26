// POSIX development supervisor: isolated process groups, stopped through a local socket.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, unlink } from "node:fs/promises";
import { createConnection, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const id = createHash("sha256").update(root).digest("hex").slice(0, 16);
const socketDirectory = join(tmpdir(), `ownware-dev-${process.getuid()}`);
const socketPath = join(socketDirectory, `${id}.sock`);
const children = new Set();
let stopping = false;

function connect() {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    socket.once("connect", () => resolve(socket));
    socket.once("error", reject);
  });
}

async function requestStop() {
  try {
    const socket = await connect();
    socket.write("stop\n");
    await new Promise((resolve, reject) => {
      socket.on("data", () => {});
      socket.once("end", resolve);
      socket.once("error", reject);
    });
    console.log("Local development stopped.");
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
    console.log("No managed local development session is running.");
  }
}

function signalChildren(signal) {
  for (const child of children) {
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  signalChildren("SIGTERM");
  // Allow the server processes to flush output, then reap any remaining descendants.
  await delay(1500);
  signalChildren("SIGKILL");
  await unlink(socketPath).catch(() => {});
  process.exit(code);
}

function run(args, persistent = false, env = process.env) {
  const child = spawn("yarn", args, {
    cwd: root,
    env,
    stdio: "inherit",
    detached: true,
  });
  children.add(child);
  const done = new Promise((resolve, reject) => {
    child.once("error", (error) => {
      children.delete(child);
      reject(error);
    });
    child.once("exit", (code) => {
      if (!persistent && !stopping) children.delete(child);
      if (stopping) return resolve();
      if (code === 0 && !persistent) return resolve();
      reject(new Error(`yarn ${args.join(" ")} exited (${code ?? "signal"}).`));
    });
  });
  return done;
}

async function assertPortFree(port) {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", () =>
      reject(
        new Error(`Port ${port} is already in use; stop its service first.`),
      ),
    );
    probe.listen(port, "127.0.0.1", resolve);
  });
  await new Promise((resolve) => probe.close(resolve));
}

async function waitForChain() {
  for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
    try {
      const response = await fetch("http://127.0.0.1:8545", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_chainId",
          params: [],
        }),
        signal: AbortSignal.timeout(1000),
      });
      const data = await response.json();
      if (data.result === "0x7a69") return;
    } catch {
      /* Retry while Hardhat starts. */
    }
    await delay(500);
  }
  throw new Error("Local Hardhat chain did not become ready in time.");
}

async function main() {
  if (process.argv[2] === "stop") return requestStop();
  await mkdir(socketDirectory, { recursive: true, mode: 0o700 });
  try {
    const existing = await connect();
    existing.end();
    throw new Error(
      "A local development session is already running. Use make stop first.",
    );
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
    await unlink(socketPath).catch(() => {});
  }
  const server = createServer((socket) => {
    socket.once("data", (data) => {
      if (data.toString().trim() === "stop") void shutdown();
      else socket.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, resolve);
  });
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
  try {
    await assertPortFree(8545);
    await assertPortFree(3000);
    run(["chain"], true).catch(fail);
    await waitForChain();
    if (stopping) return;
    await run(["deploy", "--network", "default"]);
    if (stopping) return;
    await run(["seed"]);
    if (stopping) return;
    // The frontend network is selected directly in packages/nextjs/scaffold.config.ts.
    run(["start", "--hostname", "127.0.0.1", "--port", "3000"], true).catch(fail);
    console.log(
      "Ownware: http://localhost:3000 — Ctrl-C or make stop to stop both services.",
    );
  } catch (error) {
    fail(error);
  }
}

function fail(error) {
  if (stopping) return;
  console.error(error.message);
  void shutdown(1);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
