import { handlePokemonInfo } from '../_lib/handlers.js';

export default async function handler(req, res) {
  return handlePokemonInfo(req, res);
}
