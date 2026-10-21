#!/usr/bin/env node
/**
 * Security-header check for the frontend (AUDIT.md SEC-20, STANDARDS.md SEC-20).
 *
 * Two layers, both of which fail loudly when the implementation is wrong:
 *
 *   1. unit - loads next.config.ts, calls headers() and asserts that every
 *      required header/directive is present, has the expected value and that
 *      the TLS-only headers switch on and off with TLS_ENABLED.
 *   2. live - builds the app if needed, starts the production server and
 *      asserts the headers are really on the wire for /:path* responses.
 *
 * Usage:
 *   node scripts/check-security-headers.mjs           unit + live server
 *   node scripts/check-security-headers.mjs --unit    unit only (no build)
 */
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test, { after, before, describe } from "node:test";

// Node warns that a .ts file has no "type" in package.json. That is expected
// here (next.config.ts is Next's own config file), so keep it out of the way.
process.removeAllListeners("warning");
process.on("warning", (warning) => {
  if (warning.code !== "MODULE_TYPELESS_PACKAGE_JSON") console.warn(warning);
});

const FRONTEND_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const UNIT_ONLY = process.argv.includes("--unit");

/* ------------------------------------------------------------------ utils */

function log(message) {
  console.log(`[check-security-headers] ${message}`);
}

/** Split a CSP header into a directive -> source list map. */
function parseCsp(value) {
  const directives = new Map();
  for (const part of value.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...sources] = trimmed.split(/\s+/);
    directives.set(name, sources);
  }
  return directives;
}

/** Header map of the single /:path* route next.config.ts declares. */
async function configuredHeaders() {
  const config = (await import("../next.config.ts")).default;
  const routes = await config.headers();
  assert.equal(routes.length, 1, "expected exactly one header route");
  assert.equal(routes[0].source, "/:path*", "headers must cover every path");
  return new Map(
    routes[0].headers.map((header) => [header.key.toLowerCase(), header.value]),
  );
}

/** Call headers() with a known environment and return the header map. */
async function headersWithEnv(env) {
  const previous = {};
  for (const [key, value] of Object.entries(env)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await configuredHeaders();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolvePort(port));
    });
  });
}

/* --------------------------------------------------------------- unit part */

describe("security headers (next.config.ts)", () => {
  test("declares one header route that covers every path", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    assert.ok(headers.has("content-security-policy"));
  });

  test("sets a Content-Security-Policy with default-src 'self'", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    assert.deepEqual(csp.get("default-src"), ["'self'"]);
  });

  test("script-src allows only same-origin and Next's inline bootstrap", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    const scriptSrc = csp.get("script-src");
    assert.ok(scriptSrc.includes("'self'"), "scripts must load from 'self'");
    assert.ok(
      scriptSrc.includes("'unsafe-inline'"),
      "Next.js inline bootstrap scripts need 'unsafe-inline'",
    );
    assert.ok(
      !scriptSrc.includes("'unsafe-eval'"),
      "production must not allow 'unsafe-eval'",
    );
    assert.ok(
      !scriptSrc.includes("*"),
      "script-src must not allow any origin",
    );
  });

  test("script-src allows 'unsafe-eval' in development only", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "development" });
    const csp = parseCsp(headers.get("content-security-policy"));
    assert.ok(csp.get("script-src").includes("'unsafe-eval'"));
  });

  test("style-src allows the Google Fonts stylesheet", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    const styleSrc = csp.get("style-src");
    assert.ok(styleSrc.includes("'self'"), "app styles come from 'self'");
    assert.ok(
      styleSrc.includes("'unsafe-inline'"),
      "docx-preview and the payslip print document use inline styles",
    );
    assert.ok(
      styleSrc.includes("https://fonts.googleapis.com"),
      "globals.css @imports the Inter stylesheet from Google Fonts",
    );
  });

  test("font-src allows the Google Fonts font files", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    const fontSrc = csp.get("font-src");
    assert.ok(fontSrc.includes("'self'"));
    assert.ok(
      fontSrc.includes("https://fonts.gstatic.com"),
      "the Inter stylesheet points at fonts.gstatic.com",
    );
  });

  test("img-src allows the blob:/data: images docx-preview produces", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    const imgSrc = csp.get("img-src");
    assert.ok(imgSrc.includes("'self'"));
    assert.ok(imgSrc.includes("blob:"), "docx-preview renders embedded images as blob: URLs");
    assert.ok(imgSrc.includes("data:"), "inline images use data: URLs");
  });

  test("locks down object, base, form and framing", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const csp = parseCsp(headers.get("content-security-policy"));
    assert.deepEqual(csp.get("object-src"), ["'none'"]);
    assert.deepEqual(csp.get("base-uri"), ["'self'"]);
    assert.deepEqual(csp.get("form-action"), ["'self'"]);
    assert.deepEqual(csp.get("frame-ancestors"), ["'none'"]);
    assert.deepEqual(csp.get("connect-src"), ["'self'"]);
    assert.deepEqual(csp.get("frame-src"), ["'self'"]);
  });

  test("sets X-Frame-Options: DENY", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    assert.equal(headers.get("x-frame-options"), "DENY");
  });

  test("sets X-Content-Type-Options: nosniff", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    assert.equal(headers.get("x-content-type-options"), "nosniff");
  });

  test("sets Referrer-Policy: strict-origin-when-cross-origin", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  });

  test("disables camera, microphone and geolocation via Permissions-Policy", async () => {
    const headers = await headersWithEnv({ NODE_ENV: "production" });
    const value = headers.get("permissions-policy");
    assert.ok(value.includes("camera=()"), "camera must be off");
    assert.ok(value.includes("microphone=()"), "microphone must be off");
    assert.ok(value.includes("geolocation=()"), "geolocation must be off");
  });

  test("omits HSTS and upgrade-insecure-requests while TLS is not live", async () => {
    const headers = await headersWithEnv({
      NODE_ENV: "production",
      TLS_ENABLED: undefined,
    });
    assert.equal(
      headers.has("strict-transport-security"),
      false,
      "HSTS must not be sent before TLS is live",
    );
    const csp = parseCsp(headers.get("content-security-policy"));
    assert.equal(
      csp.has("upgrade-insecure-requests"),
      false,
      "upgrade-insecure-requests must not be sent before TLS is live",
    );
  });

  test("sets HSTS and upgrade-insecure-requests once TLS_ENABLED is true", async () => {
    const headers = await headersWithEnv({
      NODE_ENV: "production",
      TLS_ENABLED: "true",
    });
    const hsts = headers.get("strict-transport-security");
    assert.ok(hsts, "HSTS must be sent once TLS is live");
    assert.ok(/max-age=\d+/.test(hsts), "HSTS needs a max-age");
    const csp = parseCsp(headers.get("content-security-policy"));
    assert.ok(csp.has("upgrade-insecure-requests"));
  });

  test("TLS_ENABLED only counts when it is exactly 'true'", async () => {
    const headers = await headersWithEnv({
      NODE_ENV: "production",
      TLS_ENABLED: "yes",
    });
    assert.equal(headers.has("strict-transport-security"), false);
  });
});

/* --------------------------------------------------------------- live part */

if (!UNIT_ONLY) {
  let server;

  describe("security headers (running server)", () => {
    before(async () => {
      await ensureBuild();
      server = await startServer();
    });

    after(async () => {
      if (server) await server.stop();
    });

    const PATHS = ["/", "/login", "/offer/test-token", "/payroll/setup"];

    for (const path of PATHS) {
      test(`${path} carries the security headers`, async () => {
        const response = await server.fetch(path);
        assert.ok(
          response.status < 500,
          `${path} must not fail to render (got ${response.status})`,
        );

        const csp = response.headers.get("content-security-policy");
        assert.ok(csp, `${path} is missing Content-Security-Policy`);
        assert.deepEqual(parseCsp(csp).get("default-src"), ["'self'"]);
        assert.deepEqual(parseCsp(csp).get("frame-ancestors"), ["'none'"]);

        assert.equal(
          response.headers.get("x-frame-options"),
          "DENY",
          `${path} is missing X-Frame-Options: DENY`,
        );
        assert.equal(
          response.headers.get("x-content-type-options"),
          "nosniff",
          `${path} is missing X-Content-Type-Options: nosniff`,
        );
        assert.equal(
          response.headers.get("referrer-policy"),
          "strict-origin-when-cross-origin",
          `${path} is missing the expected Referrer-Policy`,
        );

        const permissions = response.headers.get("permissions-policy");
        assert.ok(permissions, `${path} is missing Permissions-Policy`);
        assert.ok(permissions.includes("camera=()"));
        assert.ok(permissions.includes("microphone=()"));
        assert.ok(permissions.includes("geolocation=()"));
      });
    }

    test("the app still renders HTML", async () => {
      const response = await server.fetch("/login");
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.ok(body.includes("<html"), "the login page must render HTML");
      assert.ok(body.length > 500, "the login page must not be empty");
    });

    test("does not advertise the framework", async () => {
      const response = await server.fetch("/login");
      assert.equal(response.headers.get("x-powered-by"), null);
    });

    test("does not send HSTS while TLS is not live", async () => {
      const response = await server.fetch("/login");
      assert.equal(response.headers.get("strict-transport-security"), null);
    });
  });
}

/* ------------------------------------------------------------ live helpers */

/** Path to the Next.js CLI, so the check does not depend on a package runner. */
function nextBin() {
  return join(FRONTEND_DIR, "node_modules", "next", "dist", "bin", "next");
}

function run(command, args, options = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: FRONTEND_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolveRun(output);
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}\n${output}`));
    });
  });
}

async function ensureBuild() {
  const buildId = join(FRONTEND_DIR, ".next", "BUILD_ID");
  const configPath = join(FRONTEND_DIR, "next.config.ts");
  const stale =
    !existsSync(buildId) ||
    statSync(configPath).mtimeMs > statSync(buildId).mtimeMs;
  if (!stale) {
    log("reusing the existing build");
    return;
  }
  log("building the app (next build)...");
  await run(process.execPath, [nextBin(), "build"]);
  log("build finished");
}

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [nextBin(), "start", "-p", String(port)], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      // Sign in without a running backend so the pages render.
      MOCK_AUTH: "true",
      TLS_ENABLED: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverOutput = "";
  child.stdout.on("data", (chunk) => (serverOutput += chunk));
  child.stderr.on("data", (chunk) => (serverOutput += chunk));
  child.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      log(`server exited with ${code}\n${serverOutput}`);
    }
  });

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (child.exitCode !== null) {
      throw new Error(`the server exited before it was ready\n${serverOutput}`);
    }
    try {
      await fetch(`${base}/login`, { redirect: "manual" });
      break;
    } catch {
      if (Date.now() > deadline) {
        throw new Error(`the server did not become ready\n${serverOutput}`);
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 250));
    }
  }
  log(`server listening on ${base}`);

  return {
    fetch: (path) => fetch(`${base}${path}`, { redirect: "manual" }),
    stop: async () => {
      child.kill();
      await new Promise((resolveWait) => setTimeout(resolveWait, 300));
      if (child.exitCode === null) child.kill("SIGKILL");
    },
  };
}
