import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { Pool } from "@neondatabase/serverless";
import { createAuthDb, getDbConnectionString, type AuthDb } from "./db/auth-db";
import type { DbEnv } from "./db/pg-client";

export interface AuthEnv extends DbEnv {
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  MCP_RESOURCE_URL: string;
}

const scopes = ["openid", "profile", "email", "offline_access", "mcp:read"] as const;

/**
 * Build the auth instance for one request. Better Auth owns the OAuth
 * authorization server (discovery, PKCE, consent, tokens); the MCP SDK owns
 * the stateless protocol. We do NOT also register oauthProvider(): mcp() is
 * the provider.
 */
export function createAuth(env: AuthEnv) {
  const authDb = createAuthDb(env);
  return betterAuth({
    appName: "Stockroom Inventory",
    baseURL: env.BETTER_AUTH_URL || "http://localhost:8787",
    secret: env.BETTER_AUTH_SECRET,
    // Neon Postgres (Hyperdrive in production) stores auth data.
    database: new Pool({ connectionString: getDbConnectionString(env) }),
    // The JWT plugin's /token route would issue browser session JWTs signed
    // with the same key as OAuth access tokens. OAuth tokens come from
    // /oauth2/token instead.
    disabledPaths: ["/token"],
    emailAndPassword: { enabled: true },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/sign-in",
        consentPage: "/consent",
        resource: env.MCP_RESOURCE_URL || "http://localhost:8787/mcp",
        scopes: [...scopes],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: [...scopes],
        refreshTokenReuseInterval: 0,
      }),
      organization(),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const now = new Date().toISOString();
            const orgId = `org_${crypto.randomUUID()}`;
            const slug = `personal-${user.id.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
            await authDb.batch([
              authDb.prepare(
                'INSERT INTO "organization" ("id","name","slug","metadata","createdAt") VALUES (?,?,?,?,?)',
              ).bind(
                orgId,
                `${user.name || "My"}'s company`,
                slug,
                JSON.stringify({ personal: true }),
                now,
              ),
              authDb.prepare(
                'INSERT INTO "member" ("id","organizationId","userId","role","createdAt") VALUES (?,?,?,?,?)',
              ).bind(`member_${crypto.randomUUID()}`, orgId, user.id, "admin", now),
            ]);
          },
        },
      },
    },
  });
}

/** Auth DB adapter for non-Better-Auth queries (tenant resolution, role checks). */
export function getAuthDb(env: DbEnv): AuthDb {
  return createAuthDb(env);
}
