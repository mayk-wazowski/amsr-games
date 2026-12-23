// The game rules shared with the browser. The server imports them straight from
// the game's source so both sides always run the same code.
export * from '../../src/game/progression/index.js';
export { CUSTOMERS, getCustomer, countTargets } from '../../src/game/data/customers.js';
