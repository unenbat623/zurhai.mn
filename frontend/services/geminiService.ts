import { api } from '../lib/api';
import { ZodiacSign, HoroscopeData, CompatibilityResult, TarotCard, NumerologyData, BirthChartInterpretation } from '../types';

// Simple in-memory cache to reduce API calls
const cache: Record<string, { data: unknown; timestamp: number }> = {};
const CACHE_TTL = 1000 * 60 * 60; // 1 hour

/** The API writes the prompts and holds the Gemini key. A failure rejects with a message for the user. */
async function callGemini<T>(kind: string, body: object): Promise<T> {
  const key = `${kind}-${new Date().toDateString()}-${JSON.stringify(body)}`;
  if (cache[key] && Date.now() - cache[key].timestamp < CACHE_TTL) return cache[key].data as T;
  const data = await api<T>(`/ai/${kind}`, { method: 'POST', body });
  cache[key] = { data, timestamp: Date.now() };
  return data;
}

export const fetchNumerology = (name: string, birthDate: string) =>
  callGemini<NumerologyData>('numerology', { name, birthDate });

export const fetchDailyCompatibility = (sign1: ZodiacSign, sign2: ZodiacSign) =>
  callGemini<CompatibilityResult>('compatibility', { sign1, sign2, daily: true });

export const fetchCompatibility = (sign1: ZodiacSign, sign2: ZodiacSign) =>
  callGemini<CompatibilityResult>('compatibility', { sign1, sign2 });

// Not cached, so that every pull is a new card.
export const getTarotReading = () => api<TarotCard>('/ai/tarot', { method: 'POST', body: {} });

export const fetchDailyHoroscope = (sign: ZodiacSign, chart?: BirthChartInterpretation) =>
  callGemini<HoroscopeData>('horoscope', { sign, chart });

export const interpretBirthChart = (name: string, date: string, time?: string, location?: string) =>
  callGemini<BirthChartInterpretation>('birth-chart', { name, date, time, location });

export const generateProductDescription = async (name: string) =>
  (await api<{ description: string }>('/ai/product-description', { method: 'POST', body: { name }, admin: true })).description;
