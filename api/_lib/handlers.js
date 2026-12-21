const POKEAPI_BASE_URL = 'https://pokeapi.co/api/v2/pokemon';
const UPSTREAM_TIMEOUT_MS = 4000;
const MAX_UPSTREAM_RETRIES = 1;
const RETRY_DELAY_MS = 200;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MAX_NAME_LENGTH = 100;
const VALID_NAME_PATTERN = /^[a-z0-9_-]+$/;

const pokemonCache = new Map();

export function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function handleCorsPreflight(res) {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end();
}

export function clearCache() {
  pokemonCache.clear();
}

function getCachedPokemon(key) {
  const entry = pokemonCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    pokemonCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedPokemon(key, data) {
  if (pokemonCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = pokemonCache.keys().next().value;
    if (oldestKey !== undefined) {
      pokemonCache.delete(oldestKey);
    }
  }
  pokemonCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function extractNameParam(req) {
  if (req.query && Object.prototype.hasOwnProperty.call(req.query, 'name')) {
    const val = req.query.name;
    return Array.isArray(val) ? val[0] : val;
  }

  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams.get('name');
  } catch {
    return null;
  }
}

function formatPokemonData(data) {
  const sortedTypes = Array.isArray(data.types)
    ? [...data.types].sort((a, b) => (a?.slot ?? Infinity) - (b?.slot ?? Infinity))
    : [];
  const sortedAbilities = Array.isArray(data.abilities)
    ? [...data.abilities].sort((a, b) => (a?.slot ?? Infinity) - (b?.slot ?? Infinity))
    : [];

  return {
    name: typeof data.name === 'string' ? data.name : null,
    type: sortedTypes[0]?.type?.name ?? null,
    height: typeof data.height === 'number' ? data.height : null,
    weight: typeof data.weight === 'number' ? data.weight : null,
    first_ability: sortedAbilities[0]?.ability?.name ?? null,
  };
}

async function fetchPokemonUpstream(url, { fetchImpl, timeoutMs, retries, retryDelayMs }) {
  let lastError = null;
  let lastResponse = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'pokeapi-gateway/1.0',
        },
        signal: controller.signal,
      });

      if (response.status < 500 || attempt === retries) {
        return response;
      }
      lastResponse = response;
    } catch (err) {
      lastError = err;
      if (attempt === retries) {
        throw err;
      }
    } finally {
      clearTimeout(timer);
    }

    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError;
}

export function handleHealth(req, res) {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(res);
  }
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  }
  return sendJson(res, 200, { status: 'ok' });
}

export function handleRoot(req, res) {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(res);
  }
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  }
  return sendJson(res, 200, {
    service: 'pokeapi-gateway',
    status: 'ok',
    endpoints: [
      'GET /health',
      'GET /pokemon-info?name={pokemon_name}',
    ],
  });
}

export function handleNotFound(_req, res) {
  return sendJson(res, 404, { error: 'Not found' });
}

export async function handlePokemonInfo(
  req,
  res,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = UPSTREAM_TIMEOUT_MS,
    retries = MAX_UPSTREAM_RETRIES,
    retryDelayMs = RETRY_DELAY_MS,
  } = {}
) {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(res);
  }
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  }

  const rawName = extractNameParam(req);
  if (typeof rawName !== 'string' || rawName.trim().length === 0) {
    return sendJson(res, 400, { error: 'Missing required query parameter: name' });
  }

  const normalizedName = rawName.trim().toLowerCase();
  if (normalizedName.length > MAX_NAME_LENGTH || !VALID_NAME_PATTERN.test(normalizedName)) {
    return sendJson(res, 400, { error: 'Invalid pokemon name' });
  }

  const cached = getCachedPokemon(normalizedName);
  if (cached) {
    return sendJson(res, 200, cached);
  }

  try {
    const upstreamUrl = `${POKEAPI_BASE_URL}/${encodeURIComponent(normalizedName)}`;
    const upstreamResponse = await fetchPokemonUpstream(upstreamUrl, {
      fetchImpl,
      timeoutMs,
      retries,
      retryDelayMs,
    });

    if (upstreamResponse.status === 404) {
      return sendJson(res, 404, { error: 'Pokemon not found' });
    }

    if (!upstreamResponse.ok) {
      return sendJson(res, 502, {
        error: 'Failed to fetch data from PokeAPI',
        upstream_status: upstreamResponse.status,
      });
    }

    let data;
    try {
      data = await upstreamResponse.json();
    } catch {
      return sendJson(res, 502, { error: 'Invalid response received from PokeAPI' });
    }

    if (!data || typeof data !== 'object' || typeof data.name !== 'string') {
      return sendJson(res, 502, { error: 'Unexpected response format from PokeAPI' });
    }

    const formatted = formatPokemonData(data);
    setCachedPokemon(normalizedName, formatted);
    return sendJson(res, 200, formatted);
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      return sendJson(res, 504, { error: 'Upstream PokeAPI request timed out' });
    }
    return sendJson(res, 502, { error: 'Failed to reach PokeAPI' });
  }
}

export async function routeRequest(req, res, options) {
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    return sendJson(res, 400, { error: 'Invalid request URL' });
  }

  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (normalizedPath === '/') {
    return handleRoot(req, res);
  }
  if (normalizedPath === '/health') {
    return handleHealth(req, res);
  }
  if (normalizedPath === '/pokemon-info') {
    return handlePokemonInfo(req, res, options);
  }
  return handleNotFound(req, res);
}
