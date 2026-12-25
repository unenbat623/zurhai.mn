import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

export type App = {
  Bindings: {
    DB: D1Database;
    AI_LIMIT: RateLimit;
    WRITE_LIMIT: RateLimit;
    SITE_URL: string;
    GEMINI_MODEL: string;
    AI_DAILY_LIMIT: string;
    GEMINI_API_KEY?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    ADMIN_PASSWORD?: string;
  };
};

/** An error whose message is safe to show to the user. */
export const fail = (status: 400 | 401 | 404 | 413 | 429 | 502 | 503, message: string) => new HTTPException(status, { message });

export async function readBody<T extends z.ZodType>(c: Context<App>, schema: T): Promise<z.output<T>> {
  const result = schema.safeParse(await c.req.json().catch(() => null));
  if (!result.success) throw fail(400, "Мэдээлэл дутуу эсвэл буруу байна.");
  return result.data;
}

export const rateLimit = (binding: "AI_LIMIT" | "WRITE_LIMIT") => createMiddleware<App>(async (c, next) => {
  const { success } = await c.env[binding].limit({ key: c.req.header("CF-Connecting-IP") ?? "local" });
  if (!success) throw fail(429, "Хэт олон хүсэлт илгээлээ. Нэг минутын дараа дахин оролдоно уу.");
  await next();
});

const digest = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

export const adminOnly = createMiddleware<App>(async (c, next) => {
  const expected = c.env.ADMIN_PASSWORD;
  if (!expected || expected.length < 12) throw fail(503, "Админ нууц үг тохируулаагүй байна.");
  // Encoded by the browser, because a header cannot carry Cyrillic text.
  const given = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
  const same = crypto.subtle.timingSafeEqual(await digest(given), await digest(encodeURIComponent(expected)));
  if (!same) throw fail(401, "Админ нууц үг буруу байна.");
  await next();
});
