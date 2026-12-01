import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";

export interface AuthEnv {
  DB: D1Database;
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
  return betterAuth({
    appName: "Stockroom Notes",
    baseURL: env.BETTER_AUTH_URL || "http://localhost:8787",
    secret: env.BETTER_AUTH_SECRET,
    // D1 is auto-detected: Better Auth's built-in D1 dialect handles queries
    // and batch writes. D1 is used for auth data only, never business data.
    database: env.DB,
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
        // DCR is the explicit backward-compatible fallback. CIMD is NOT
        // enabled: Workers needs a custom SSRF-safe metadata transport that
        // pins DNS results, which this step deliberately does not implement.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: [...scopes],
        // Strict refresh rotation: no replay window.
        refreshTokenReuseInterval: 0,
      }),
      // A fresh account gets a personal company on first sign-in (database
      // hook below); the user is its admin. That company is the tenant.
      organization(),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const now = new Date().toISOString();
            const orgId = `org_${crypto.randomUUID()}`;
            const slug = `personal-${user.id.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
            await env.DB.batch([
              env.DB.prepare(
                'INSERT INTO "organization" ("id","name","slug","metadata","createdAt") VALUES (?,?,?,?,?)',
              ).bind(
                orgId,
                `${user.name || "My"}'s company`,
                slug,
                JSON.stringify({ personal: true }),
                now,
              ),
              env.DB.prepare(
                'INSERT INTO "member" ("id","organizationId","userId","role","createdAt") VALUES (?,?,?,?,?)',
              ).bind(`member_${crypto.randomUUID()}`, orgId, user.id, "admin", now),
            ]);
          },
        },
      },
    },
  });
}
