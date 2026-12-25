import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { ai } from "./ai";
import { fail, rateLimit, readBody, type App } from "./app";
import { payments } from "./payments";
import { products } from "./products";

const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const app = new Hono<App>().basePath("/api");

app.use(secureHeaders());
app.use(cors({
  origin: (origin, c) => (origin === c.env.SITE_URL || LOCALHOST.test(origin) ? origin : null),
  allowMethods: ["GET", "POST", "DELETE"],
  allowHeaders: ["Authorization", "Content-Type"],
  maxAge: 86400,
}));
app.use(bodyLimit({ maxSize: 256 * 1024, onError: () => { throw fail(413, "Хүсэлт хэт том байна."); } }));

app.get("/health", (c) => c.json({ status: "ok" }));
app.post("/subscribe", rateLimit("WRITE_LIMIT"), async (c) => {
  const { email } = await readBody(c, z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(200)) }));
  await c.env.DB.prepare("INSERT OR IGNORE INTO subscribers (email, created_at) VALUES (?, ?)").bind(email, new Date().toISOString()).run();
  return c.json({ success: true });
});
app.route("/ai", ai);
app.route("/products", products);
app.route("/", payments);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Серверт алдаа гарлаа. Түр хүлээгээд дахин оролдоно уу." }, 500);
});

export default app;
