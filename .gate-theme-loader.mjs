export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (!url.endsWith("/src/content/themes.ts")) return result;
  const source = String(result.source).replace(
    "export const THEME_POOL: Theme[] = [...EMAIL, ...STORAGE, ...SCHEDULING, ...AI_RUNTIME, ...OBSERVABILITY];",
    `export const THEME_POOL: Theme[] = [...EMAIL, ...STORAGE, ...SCHEDULING, ...AI_RUNTIME, ...OBSERVABILITY, {
      id: "chat-room-saas-typescript-m",
      capability: "realtime",
      task: "Realtime chat rooms for a B2B SaaS app. Model tenant onboarding, account lifecycle, and admin operations. Ship it as a typed Node/TypeScript service with zod-validated request bodies. Frame it as a migration from the incumbent stack, with a cutover checklist and rollback path.",
      intentKeywords: ["saas realtime chat api", "websocket chat rooms", "realtime chat api typescript"],
      incumbent: "pusher/ably",
      mode: "M",
      demand: 92,
      geoFit: 86,
      langAffinity: ["typescript"]
    }];`,
  );
  return { ...result, source };
}
