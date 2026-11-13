/** Temporary historical adapter fixture; M2 graphs retain root redirects it cannot consume. */
import tree from '../../test/fixtures/commands-1.21.4.json' with { type: 'json' };
import { commandGrammar } from './commandGrammar.js';
export const grammar = commandGrammar('1.21.4', tree);
