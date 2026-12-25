import { Hono } from "hono";
import Stripe from "stripe";
import { z } from "zod";
import { fail, rateLimit, readBody, type App } from "./app";
import type { ProductRow } from "./products";

function stripeFor(env: App["Bindings"]) {
  if (!env.STRIPE_SECRET_KEY) throw fail(503, "Төлбөрийн систем одоогоор холбогдоогүй байна.");
  return new Stripe(env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
}

export const payments = new Hono<App>();

// Without a product this is the monthly Astra Plus subscription. Prices never come from the browser.
payments.post("/create-checkout-session", rateLimit("WRITE_LIMIT"), async (c) => {
  const { product_id } = await readBody(c, z.object({ product_id: z.string().max(50).optional() }));
  const stripe = stripeFor(c.env);
  const product = product_id === undefined ? undefined
    : await c.env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(product_id).first<ProductRow>();
  if (product === null) throw fail(404, "Бараа олдсонгүй.");

  const session = await stripe.checkout.sessions.create({
    line_items: [{
      quantity: 1,
      price_data: product
        ? { currency: "usd", unit_amount: product.price_cents, product_data: { name: product.name, description: product.description || undefined } }
        : {
          currency: "usd",
          unit_amount: 999,
          recurring: { interval: "month" },
          product_data: {
            name: "Astra Plus - Сар бүрийн эрх",
            description: "Зурхай, Тохироо болон Тарот боломжуудыг сар бүр хязгааргүй ашиглах эрх.",
          },
        },
    }],
    ...(product
      ? { mode: "payment", metadata: { product_id: product.id } } as const
      // The button promises seven free days.
      : { mode: "subscription", subscription_data: { trial_period_days: 7 } } as const),
    success_url: `${c.env.SITE_URL}/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${c.env.SITE_URL}/?payment=cancelled`,
  }).catch((error) => {
    console.error("Stripe checkout failed", error);
    throw fail(502, "Төлбөрийн систем түр саатлаа. Дараа дахин оролдоно уу.");
  });
  return c.json({ id: session.id, url: session.url });
});

/** What a checkout really paid for, asked from Stripe. The unguessable session id is the customer's proof. */
payments.get("/checkout-session", rateLimit("WRITE_LIMIT"), async (c) => {
  const id = z.string().regex(/^cs_[A-Za-z0-9_]{10,200}$/).safeParse(c.req.query("session_id"));
  if (!id.success) throw fail(400, "Төлбөрийн дугаар буруу байна.");
  const session = await stripeFor(c.env).checkout.sessions.retrieve(id.data, { expand: ["subscription"] }).catch((error) => {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) throw fail(404, "Төлбөр олдсонгүй.");
    console.error("Stripe lookup failed", error);
    throw fail(502, "Төлбөрийн систем түр саатлаа. Дараа дахин оролдоно уу.");
  });
  const subscription = typeof session.subscription === "object" ? session.subscription : null;
  return c.json({
    mode: session.mode,
    paid: session.status === "complete" && session.payment_status !== "unpaid",
    premium: session.status === "complete" && ["active", "trialing"].includes(subscription?.status ?? ""),
  });
});

payments.post("/webhook", async (c) => {
  const secret = c.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw fail(503, "Stripe webhook is not configured");
  const signature = c.req.header("stripe-signature");
  if (!signature) throw fail(400, "Missing signature");
  const event = await stripeFor(c.env).webhooks
    .constructEventAsync(await c.req.text(), signature, secret, undefined, Stripe.createSubtleCryptoProvider())
    .catch(() => { throw fail(400, "Invalid signature"); });
  // Premium status is read from Stripe when needed, so there is nothing to store here.
  console.log("Stripe event", event.type, event.id);
  return c.json({ received: true });
});
