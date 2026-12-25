import { Hono } from "hono";
import { z } from "zod";
import { adminOnly, fail, rateLimit, readBody, type App } from "./app";

export type ProductRow = { id: string; name: string; description: string; image_url: string; price_cents: number; created_at: string };

const toProduct = (row: ProductRow) => ({
  id: row.id, name: row.name, description: row.description, price: row.price_cents / 100, imageUrl: row.image_url,
});

const productBody = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000),
  imageUrl: z.url({ protocol: /^https$/ }).max(2000),
  // Stripe refuses charges below 50 cents.
  price: z.number().min(0.5).max(999_999),
});

export const products = new Hono<App>();

products.get("/", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM products ORDER BY created_at DESC").all<ProductRow>();
  return c.json(results.map(toProduct));
});

products.post("/", rateLimit("WRITE_LIMIT"), adminOnly, async (c) => {
  const body = await readBody(c, productBody);
  const row = await c.env.DB.prepare(
    "INSERT INTO products (id, name, description, image_url, price_cents, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *",
  ).bind(crypto.randomUUID(), body.name, body.description, body.imageUrl, Math.round(body.price * 100), new Date().toISOString())
    .first<ProductRow>();
  return c.json(toProduct(row!), 201);
});

products.delete("/:id", rateLimit("WRITE_LIMIT"), adminOnly, async (c) => {
  const { meta } = await c.env.DB.prepare("DELETE FROM products WHERE id = ?").bind(c.req.param("id")).run();
  if (!meta.changes) throw fail(404, "Бараа олдсонгүй.");
  return c.json({ success: true });
});
