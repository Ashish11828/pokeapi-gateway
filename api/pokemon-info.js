import { handlePokemonInfo } from '../src/handlers.js';

export default async function handler(req, res) {
  return handlePokemonInfo(req, res);
}
