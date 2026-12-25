import { Hono } from "hono";
import { z } from "zod";
import { adminOnly, fail, rateLimit, readBody, type App } from "./app";

const text = z.string().min(1);
const rating = z.number().min(1).max(5);
const placement = z.object({ sign: text, meaning: text });

const horoscope = z.object({
  dailyMessage: text.describe("A few sentences of insightful horoscope in Mongolian."),
  mood: text.describe("Mood in Mongolian"),
  color: text.describe("Color name in Mongolian"),
  luckyNumber: z.number(),
  compatibility: text.describe("One other zodiac sign in Mongolian."),
  areas: z.object({ love: rating, career: rating, health: rating, money: rating }),
});
const birthChart = z.object({
  sun: placement,
  moon: placement,
  rising: placement.optional().describe("Only when the birth time is known"),
  summary: text,
});
const compatibility = z.object({
  score: z.number().min(0).max(100),
  summary: text.describe("Detailed Mongolian summary."),
  strengths: z.array(text).describe("3 items in Mongolian"),
  challenges: z.array(z.object({ title: text, explanation: text, solution: text })).describe("2 detailed challenges in Mongolian"),
});
const tarot = z.object({
  name: text.describe("Card name in Mongolian"),
  englishName: text.describe("Simple card name in English, e.g. 'The Fool', 'Three of Cups'"),
  meaning: text.describe("Card meaning in Mongolian"),
  advice: text.describe("Daily advice in Mongolian"),
  arcana: z.enum(["Major", "Minor"]),
});
const numerology = z.object({
  lifePathNumber: z.number(),
  lifePathMeaning: text,
  destinyNumber: z.number(),
  destinyMeaning: text,
  traits: z.array(text),
  cosmicAdvise: text,
});

/** The date in Ulaanbaatar as YYYY-MM-DD. */
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

/** Asks Gemini for one reading. Every failure becomes a message for the user, never a made-up reading. */
async function generate<T>(env: App["Bindings"], prompt: string, schema: z.ZodType<T>): Promise<T> {
  if (!env.GEMINI_API_KEY) throw fail(503, "AI тайлал одоогоор идэвхжээгүй байна. Үйлчилгээний түлхүүр тохируулсны дараа ажиллана.");

  const used = await env.DB.prepare(
    "INSERT INTO ai_usage (day, calls) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET calls = calls + 1 RETURNING calls",
  ).bind(today()).first<number>("calls");
  if (used! > Number(env.AI_DAILY_LIMIT)) throw fail(429, "QUOTA_EXCEEDED");

  const { $schema: _, ...responseJsonSchema } = z.toJSONSchema(schema);
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema },
    }),
    signal: AbortSignal.timeout(60_000),
  }).catch((error) => {
    console.error("Gemini request failed", error);
    throw fail(502, "AI үйлчилгээтэй холбогдож чадсангүй. Түр хүлээгээд дахин оролдоно уу.");
  });
  if (response.status === 429) throw fail(429, "QUOTA_EXCEEDED");
  if (!response.ok) {
    console.error("Gemini error", response.status, (await response.text()).slice(0, 500));
    throw fail(502, "AI үйлчилгээ алдаа буцаалаа. Түр хүлээгээд дахин оролдоно уу.");
  }

  try {
    const body = await response.json<{ candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }>();
    const parts = body.candidates?.[0]?.content?.parts ?? [];
    return schema.parse(JSON.parse(parts.filter((part) => !part.thought).map((part) => part.text ?? "").join("")));
  } catch (error) {
    console.error("Gemini answer not usable", error);
    throw fail(502, "AI тайлал бүрэн ирсэнгүй. Дахин оролдоно уу.");
  }
}

/** For readings that are the same for everyone. */
async function shared<T>(env: App["Bindings"], key: string, make: () => Promise<T>): Promise<T> {
  const hit = await env.DB.prepare("SELECT data FROM ai_cache WHERE cache_key = ?").bind(key).first<string>("data");
  if (hit) return JSON.parse(hit) as T;
  const data = await make();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ai_cache WHERE created_at < ?").bind(new Date(Date.now() - 2 * 86_400_000).toISOString()),
    env.DB.prepare("INSERT OR REPLACE INTO ai_cache (cache_key, data, created_at) VALUES (?, ?, ?)")
      .bind(key, JSON.stringify(data), new Date().toISOString()),
  ]);
  return data;
}

const sign = z.enum([
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
]);
const name = z.string().trim().min(1).max(100);
const birthDate = z.iso.date();
const chartPart = z.object({ sign: z.string().max(100), meaning: z.string().max(3000) });

export const ai = new Hono<App>();
ai.use(rateLimit("AI_LIMIT"));

ai.post("/horoscope", async (c) => {
  const body = await readBody(c, z.object({
    sign,
    chart: z.object({ sun: chartPart, moon: chartPart, rising: chartPart.nullish() }).nullish(),
  }));
  const { chart } = body;
  const date = today();
  const make = () => generate(c.env, `Generate a modern, insightful, and PERSONALIZED daily horoscope for the zodiac sign ${body.sign} for today ${date}.
    ${chart ? `The user's birth chart consists of:
    - Sun in ${chart.sun.sign}: ${chart.sun.meaning}
    - Moon in ${chart.moon.sign}: ${chart.moon.meaning}
    ${chart.rising ? `- Rising in ${chart.rising.sign}: ${chart.rising.meaning}` : ""}

    Please incorporate how today's planetary transits specifically interact with their natal positions (Sun, Moon, and Rising) to provide highly personalized advice.` : "The tone should be mystic but practical. Provide high-quality content."}

    The response must be in Mongolian.
    Provide 3 sentences of general insight and 2 sentences of specific advice based on their transits.`, horoscope);
  const data = chart ? await make() : await shared(c.env, `horoscope:${body.sign}:${date}`, make);
  return c.json({ ...data, sign: body.sign, date });
});

ai.post("/birth-chart", async (c) => {
  const body = await readBody(c, z.object({
    name, date: birthDate, time: z.string().max(10).nullish(), location: z.string().max(200).nullish(),
  }));
  return c.json(await generate(c.env, `As a world-renowned master astrologer, provide a comprehensive birth chart interpretation for:
    Name: ${body.name}
    Birth Date: ${body.date}
    Birth Time: ${body.time || "Unknown"}
    Birth Location: ${body.location || "Unknown"}

    The response must be in Mongolian.

    Please provide:
    1. Sun Sign identification and interpretation.
    2. Moon Sign identification and interpretation.
    3. Rising (Ascendant) Sign identification and interpretation (only if birth time is provided, otherwise leave it out).
    4. A general summary of their cosmic blueprint.`, birthChart));
});

ai.post("/compatibility", async (c) => {
  const { sign1, sign2, daily } = await readBody(c, z.object({ sign1: sign, sign2: sign, daily: z.boolean().default(false) }));
  const date = today();
  return c.json(await shared(c.env, `compatibility:${sign1}:${sign2}:${daily ? date : "general"}`, () => generate(c.env, daily
    ? `Analyze the DAILY astrological compatibility between ${sign1} and ${sign2} for today, ${date}.
    The response must be in Mongolian.
    How do today's planetary positions affect their interaction?
    Provide a score from 0-100, a summary of today's energy, 3 temporary strengths for today, and 2 specific challenges they might face today with solutions.`
    : `Analyze the astrological compatibility between ${sign1} and ${sign2} for a romantic or deep partnership.
    The response must be in Mongolian.
    Provide a score from 0-100, a summary, 3 strengths, and 2 detailed challenges with explanations and potential solutions.`, compatibility)));
});

ai.post("/tarot", async (c) => {
  const card = await generate(c.env, `Provide a single tarot card pull for today's guidance.
    The response must be in Mongolian.
    Select a random card from the Rider-Waite tradition. Provide name, meaning, and advice.
    Also provide an English name for the card in a separate field called 'englishName' for internal image generation.`, tarot);
  const style = encodeURIComponent(`mystic tarot card ${card.englishName}, sleek cosmic aesthetic, floating symbols, deep indigo and golden glows, celestial background, highly detailed digital illustration, spiritual art`);
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return c.json({ ...card, imageUrl: `https://image.pollinations.ai/prompt/${style}?width=400&height=700&nologo=true&seed=${seed}` });
});

ai.post("/numerology", async (c) => {
  const body = await readBody(c, z.object({ name, birthDate }));
  return c.json(await generate(c.env, `Provide a detailed numerology analysis for:
    Name: ${body.name}
    Birth Date: ${body.birthDate}

    The response must be in Mongolian.

    Calculations needed:
    1. Life Path Number: Sum all digits of the birth date, reduce to single digit (1-9) or master numbers (11, 22, 33).
    2. Destiny Number (Expression Number): Convert each letter of the full name to a number using the Pythagorean system (A=1, B=2, ..., I=9, J=1, etc.), sum them, and reduce.

    Provide:
    - lifePathNumber
    - lifePathMeaning: Detailed interpretation of the life path number in Mongolian.
    - destinyNumber
    - destinyMeaning: Detailed interpretation of how their name influences their path in Mongolian.
    - traits: 5 personality traits in Mongolian.
    - cosmicAdvise: Short practical advice for their future in Mongolian.`, numerology));
});

ai.post("/product-description", adminOnly, async (c) => {
  const body = await readBody(c, z.object({ name }));
  return c.json(await generate(c.env, `Үйлчлүүлэгчийн өгсөн барааны нэрээр одон орны болон ид шидийн агуулгатай, маш гоё яруу тансаг тайлбар бичиж өгнө үү.
  Барааны нэр: ${body.name}
  Хэл: Монгол
  Тайлбар нь богино (2-3 өгүүлбэр) бөгөөд хүмүүсийн сонирхлыг татахуйц, сэтгэл татам байх ёстой.`, z.object({ description: text })));
});
