import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  clearCache,
  handleHealth,
  handlePokemonInfo,
  routeRequest,
} from '../src/handlers.js';

function createMockRes() {
  const res = {
    statusCode: null,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.statusCode = status;
      this.headers = { ...headers };
    },
    end(chunk = '') {
      this.body += chunk;
    },
  };
  return res;
}

test('GET /health returns 200 with {"status":"ok"} and application/json', () => {
  const res = createMockRes();
  handleHealth({ method: 'GET', url: '/health' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { status: 'ok' });
});

test('POST /health returns 405 Method Not Allowed', () => {
  const res = createMockRes();
  handleHealth({ method: 'POST', url: '/health' }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.equal(res.headers.Allow, 'GET');
  assert.deepEqual(JSON.parse(res.body), { error: 'Method not allowed' });
});

test('POST /pokemon-info returns 405 Method Not Allowed', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'POST', url: '/pokemon-info?name=ditto' }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.equal(res.headers.Allow, 'GET');
  assert.deepEqual(JSON.parse(res.body), { error: 'Method not allowed' });
});

test('GET /pokemon-info without name returns 400 Bad Request', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info' }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.equal(typeof JSON.parse(res.body).error, 'string');
});

test('GET /pokemon-info with blank name returns 400 Bad Request', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=%20%20' }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.headers['Content-Type'], 'application/json');
});

test('GET /pokemon-info with invalid characters returns 400 Bad Request', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=invalid!%40%23' }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Invalid pokemon name' });
});

test('GET /pokemon-info with numeric ID returns 400 Bad Request', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=123' }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Invalid pokemon name' });
});

test('GET /pokemon-info with uppercase name returns 400 Bad Request', async () => {
  const res = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=PIKACHU' }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Invalid pokemon name' });
});

test('GET /pokemon-info returns formatted Pokemon JSON', async () => {
  clearCache();
  let requestedUrl = '';
  const mockFetch = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          name: 'ditto',
          height: 3,
          weight: 40,
          types: [{ slot: 1, type: { name: 'normal' } }],
          abilities: [
            { slot: 3, ability: { name: 'imposter' } },
            { slot: 1, ability: { name: 'limber' } },
          ],
        };
      },
    };
  };

  const res = createMockRes();
  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=ditto' },
    res,
    { fetchImpl: mockFetch }
  );

  assert.equal(requestedUrl, 'https://pokeapi.co/api/v2/pokemon/ditto');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), {
    name: 'ditto',
    type: 'normal',
    height: 3,
    weight: 40,
    first_ability: 'limber',
  });
});

test('GET /pokemon-info returns 404 when PokeAPI returns 404', async () => {
  clearCache();
  const mockFetch = async () => ({ ok: false, status: 404 });
  const res = createMockRes();

  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=notarealpokemon' },
    res,
    { fetchImpl: mockFetch }
  );

  assert.equal(res.statusCode, 404);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Pokemon not found' });
});

test('GET /pokemon-info retries once on transient 503 and succeeds', async () => {
  clearCache();
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    if (calls === 1) {
      return { ok: false, status: 503 };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          name: 'pikachu',
          height: 4,
          weight: 60,
          types: [{ slot: 1, type: { name: 'electric' } }],
          abilities: [{ slot: 1, ability: { name: 'static' } }],
        };
      },
    };
  };

  const res = createMockRes();
  await handlePokemonInfo(
    { method: 'GET', url: '/api/pokemon-info', query: { name: 'pikachu' } },
    res,
    { fetchImpl: mockFetch, retryDelayMs: 0 }
  );

  assert.equal(calls, 2);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), {
    name: 'pikachu',
    type: 'electric',
    height: 4,
    weight: 60,
    first_ability: 'static',
  });
});

test('GET /pokemon-info returns 502 on persistent upstream 500 error', async () => {
  clearCache();
  const mockFetch = async () => ({ ok: false, status: 500 });
  const res = createMockRes();

  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=pikachu' },
    res,
    { fetchImpl: mockFetch, retryDelayMs: 0 }
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.headers['Content-Type'], 'application/json');
});

test('GET /pokemon-info returns 504 on upstream timeout', async () => {
  clearCache();
  const mockFetch = async (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const res = createMockRes();
  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=slowpoke' },
    res,
    { fetchImpl: mockFetch, timeoutMs: 25, retries: 0 }
  );

  assert.equal(res.statusCode, 504);
  assert.equal(res.headers['Content-Type'], 'application/json');
});

test('GET /pokemon-info returns 502 on malformed upstream JSON', async () => {
  clearCache();
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async text() {
      return '{not valid json';
    },
  });
  const res = createMockRes();
  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=ditto' },
    res,
    { fetchImpl: mockFetch, retries: 0 }
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Invalid response received from PokeAPI' });
});

test('GET /pokemon-info returns 502 on empty upstream response body', async () => {
  clearCache();
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    async text() {
      return '   ';
    },
  });
  const res = createMockRes();
  await handlePokemonInfo(
    { method: 'GET', url: '/pokemon-info?name=ditto' },
    res,
    { fetchImpl: mockFetch, retries: 0 }
  );

  assert.equal(res.statusCode, 502);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Invalid response received from PokeAPI' });
});

test('GET /pokemon-info caches successful lookup and avoids duplicate upstream calls', async () => {
  clearCache();
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          name: 'eevee',
          height: 3,
          weight: 65,
          types: [{ slot: 1, type: { name: 'normal' } }],
          abilities: [{ slot: 1, ability: { name: 'run-away' } }],
        });
      },
    };
  };

  const res1 = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=eevee' }, res1, { fetchImpl: mockFetch });
  const res2 = createMockRes();
  await handlePokemonInfo({ method: 'GET', url: '/pokemon-info?name=eevee' }, res2, { fetchImpl: mockFetch });

  assert.equal(calls, 1);
  assert.equal(res1.statusCode, 200);
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.headers['X-Content-Type-Options'], 'nosniff');
  assert.deepEqual(JSON.parse(res2.body), {
    name: 'eevee',
    type: 'normal',
    height: 3,
    weight: 65,
    first_ability: 'run-away',
  });
});

test('OPTIONS preflight returns 204 with CORS headers', () => {
  const res = createMockRes();
  handleHealth({ method: 'OPTIONS', url: '/health' }, res);
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
});

test('Unknown route returns 404 JSON', async () => {
  const res = createMockRes();
  await routeRequest({ method: 'GET', url: '/unknown-endpoint' }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(res.body), { error: 'Not found' });
});

test('Live HTTP integration test against PokeAPI (ditto, charizard, 404, 400, 405)', async () => {
  clearCache();
  const server = http.createServer((req, res) => {
    routeRequest(req, res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('content-type'), 'application/json');
    assert.deepEqual(await healthRes.json(), { status: 'ok' });

    const dittoRes = await fetch(`${baseUrl}/pokemon-info?name=ditto`);
    assert.equal(dittoRes.status, 200);
    assert.equal(dittoRes.headers.get('content-type'), 'application/json');
    assert.deepEqual(await dittoRes.json(), {
      name: 'ditto',
      type: 'normal',
      height: 3,
      weight: 40,
      first_ability: 'limber',
    });

    const charizardRes = await fetch(`${baseUrl}/pokemon-info?name=charizard`);
    assert.equal(charizardRes.status, 200);
    assert.equal(charizardRes.headers.get('content-type'), 'application/json');
    assert.deepEqual(await charizardRes.json(), {
      name: 'charizard',
      type: 'fire',
      height: 17,
      weight: 905,
      first_ability: 'blaze',
    });

    const uppercaseRes = await fetch(`${baseUrl}/pokemon-info?name=PIKACHU`);
    assert.equal(uppercaseRes.status, 400);
    assert.equal(uppercaseRes.headers.get('content-type'), 'application/json');

    const numericRes = await fetch(`${baseUrl}/pokemon-info?name=123`);
    assert.equal(numericRes.status, 400);
    assert.equal(numericRes.headers.get('content-type'), 'application/json');

    const missingRes = await fetch(`${baseUrl}/pokemon-info?name=definitely-not-a-pokemon-xyz`);
    assert.equal(missingRes.status, 404);
    assert.equal(missingRes.headers.get('content-type'), 'application/json');
    assert.deepEqual(await missingRes.json(), { error: 'Pokemon not found' });

    const badReqRes = await fetch(`${baseUrl}/pokemon-info`);
    assert.equal(badReqRes.status, 400);
    assert.equal(badReqRes.headers.get('content-type'), 'application/json');

    const methodNotAllowedRes = await fetch(`${baseUrl}/health`, { method: 'POST' });
    assert.equal(methodNotAllowedRes.status, 405);
    assert.equal(methodNotAllowedRes.headers.get('content-type'), 'application/json');

    const methodNotAllowedPokemon = await fetch(`${baseUrl}/pokemon-info?name=ditto`, { method: 'PUT' });
    assert.equal(methodNotAllowedPokemon.status, 405);
    assert.equal(methodNotAllowedPokemon.headers.get('content-type'), 'application/json');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
