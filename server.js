import http from 'node:http';
import { routeRequest } from './src/handlers.js';

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const server = http.createServer((req, res) => {
  routeRequest(req, res).catch(() => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
  });
});

server.listen(port, host, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
