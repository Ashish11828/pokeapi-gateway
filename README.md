# PokéAPI Gateway Microservice

A lightweight, zero-dependency Node.js REST API microservice acting as a simplified gateway to [PokéAPI](https://pokeapi.co/).

## Endpoints

### `GET /health`
Returns service health status.

- **200 OK** (`Content-Type: application/json`):
  ```json
  {"status": "ok"}
  ```
- **405 Method Not Allowed** for non-`GET` requests.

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
- **400 Bad Request**: Missing or invalid `name` query parameter.
- **404 Not Found**: `{"error": "Pokemon not found"}`
- **405 Method Not Allowed**: Non-`GET` request.
- **502 Bad Gateway / 504 Gateway Timeout**: Upstream PokéAPI failure or timeout.

## Local Development

```bash
npm start
npm test
```

## Deployment

- **Vercel**: Push this repository to GitHub, import it at [vercel.com/new](https://vercel.com/new), and click **Deploy** (`vercel.json` + `api/` are preconfigured).
- **Node.js hosts (Cloud Run / Render / Railway)**: Run `npm start` (binds to `$PORT`, default `8080`).
