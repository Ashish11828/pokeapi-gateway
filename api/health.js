import { handleHealth } from '../src/handlers.js';

export default function handler(req, res) {
  return handleHealth(req, res);
}
