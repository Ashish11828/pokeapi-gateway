import { handleNotFound } from '../src/handlers.js';

export default function handler(req, res) {
  return handleNotFound(req, res);
}
