/**
 * Stand-in for Supabase Auth in CI: the seed creates its accounts here, and email login works
 * against them. Local only, in memory; it has nothing in common with a real project.
 * Run: node test/e2e/support/auth-stub.mjs (port 54999).
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = 54999;
const HOUR = 3600;
const key = randomBytes(32);
const users = new Map();

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const signature = (text) => createHmac("sha256", key).update(text).digest("base64url");

function sign(claims) {
  const text = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${text}.${signature(text)}`;
}

function signedInUser(request) {
  const [header, payload, given] = (request.headers.authorization ?? "").slice("Bearer ".length).split(".");
  if (!given || signature(`${header}.${payload}`) !== given) return null;
  const { sub } = JSON.parse(Buffer.from(payload, "base64url").toString());
  return [...users.values()].find((user) => user.id === sub) ?? null;
}

function publicUser({ id, email }) {
  return { id, email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
}

function login({ email, password }) {
  const user = users.get(email);
  if (!user || user.password !== password) return [400, { code: "invalid_credentials", message: "Invalid login credentials" }];
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: user.id, email, aud: "authenticated", role: "authenticated", iat: now, exp: now + HOUR, session_id: randomUUID() };
  return [200, { access_token: sign(claims), token_type: "bearer", expires_in: HOUR, expires_at: claims.exp, refresh_token: randomUUID(), user: publicUser(user) }];
}

function createUser({ email, password }) {
  const user = { id: randomUUID(), email, password };
  users.set(email, user);
  return [200, publicUser(user)];
}

function answer(request, path, body) {
  switch (`${request.method} ${path}`) {
    case "GET /health":
      return [200, {}];
    case "GET /auth/v1/admin/users":
      return [200, { users: [...users.values()].map(publicUser) }];
    case "POST /auth/v1/admin/users":
      return createUser(body);
    case "POST /auth/v1/token":
      return login(body);
    case "GET /auth/v1/user": {
      const user = signedInUser(request);
      return user ? [200, publicUser(user)] : [403, { code: "bad_jwt", message: "invalid token" }];
    }
    default:
      return [404, { message: "not in the stub" }];
  }
}

createServer(async (request, response) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  const [status, json] = answer(request, new URL(request.url, "http://stub").pathname, text ? JSON.parse(text) : {});
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
}).listen(PORT, "127.0.0.1");
