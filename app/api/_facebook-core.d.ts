// Types for _facebook-core.js, used by vite.config.ts and the unit tests
export const GRAPH_VERSION: string;
export const POSTS_PER_DAY: number;
export function appSecretProof(token: string, secret: string): Promise<string>;
export function canPost(page: { access_token?: string; tasks?: string[] } | null | undefined): boolean;
export function handleFacebook(args: {
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown> | null | undefined;
  env: { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string; FB_APP_ID?: string; FB_APP_SECRET?: string; FB_GRAPH_VERSION?: string };
  fetchImpl?: typeof fetch;
}): Promise<{ status: number; body: Record<string, unknown> }>;
