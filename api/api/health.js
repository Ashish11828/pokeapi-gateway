import { handleHealth } from '../_lib/handlers.js';

export default function handler(req, res) {
  return handleHealth(req, res);
}
