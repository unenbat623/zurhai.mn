CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 50 AND 99999999),
  created_at TEXT NOT NULL
);

-- Readings that are the same for everyone. Personal readings are never stored.
CREATE TABLE ai_cache (
  cache_key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL
);

-- Addresses left in the footer form. Nothing is sent to them yet.
CREATE TABLE subscribers (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
