# PokéAPI Gateway Microservice

A lightweight, zero-dependency Node.js REST API microservice acting as a simplified, resilient gateway to [PokéAPI](https://pokeapi.co/).

- **Live Deployment:** https://pokeapi-gateway-api.vercel.app
- **Runtime:** Node.js 22 (ESM, zero external runtime dependencies)

## API Endpoints

### `GET /health`
Returns service health status.

- **200 OK** (`Content-Type: application/json`):
  ```json
  {"status": "ok"}
  ```
- **405 Method Not Allowed** (`Allow: GET`) for non-`GET` methods (`POST`, `PUT`, `DELETE`, `PATCH`).

### `GET /pokemon-info?name={pokemon_name}`
Fetches simplified Pokémon information from PokéAPI.

- **200 OK** (`Content-Type: application/json`):
  ```json
  {
    "name": "ditto",
    "type": "normal",
    "height": 3,
    "weight": 40,
    "first_ability": "limber"
  }
  ```
- **400 Bad Request**: Missing, blank, uppercase, numeric, or malformed `name` query parameter.
- **404 Not Found**:
  ```json
  {"error": "Pokemon not found"}
  ```
- **405 Method Not Allowed** (`Allow: GET`): Non-`GET` request.
- **502 Bad Gateway / 504 Gateway Timeout**: Upstream PokéAPI error, malformed/empty body, or timeout.

## Quick Verification (`curl`)

```bash
curl -i https://pokeapi-gateway-api.vercel.app/health
curl -i "https://pokeapi-gateway-api.vercel.app/pokemon-info?name=ditto"
curl -i "https://pokeapi-gateway-api.vercel.app/pokemon-info?name=notapokemon"
curl -i "https://pokeapi-gateway-api.vercel.app/pokemon-info"
curl -i -X POST https://pokeapi-gateway-api.vercel.app/health
```

## Architecture & Resilience

- **Zero dependencies:** Built purely on Node.js 22 built-in `http` and `fetch` for fast cold starts and minimal attack surface.
- **Input validation:** Strictly validates lowercase Pokémon names (`/^[a-z][a-z0-9-]*$/`, max 100 chars) and encodes upstream path segments.
- **Upstream fault tolerance:** Enforces a 4s per-attempt timeout with 1 automatic retry on transient `5xx` or network errors, plus safe parsing for malformed or empty upstream responses.
- **Bounded LRU/TTL cache:** Caches valid Pokémon lookups in memory (5-minute TTL, max 500 entries) to keep repeat latency low.
- **Consistent headers:** Every JSON response includes `Content-Type: application/json`, `Content-Length`, `X-Content-Type-Options: nosniff`, CORS headers, and `Cache-Control: no-store`.

## Local Development & Testing

```bash
npm run check   # Syntax validation across all entrypoints
npm test        # Unit + live integration tests (node:test)
npm start       # Starts local server on http://localhost:8080
```
