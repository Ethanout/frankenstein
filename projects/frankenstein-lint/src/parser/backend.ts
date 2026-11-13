import type { ParserBackend } from '../model/backend.js';
import { parseOwnedCommand } from './commands.js';
import { macroParameters, checkNbtPath, nbtPathKeys, describeNbtType, fitsNbtInteger } from './values.js';

/** Pure parser: no file, network, Java or project-code access. */
export const ownedBackend: ParserBackend = { revision: 'owned-m3-1', parseCommand: parseOwnedCommand, macroParameters, checkNbtPath, nbtPathKeys, describeNbtType, fitsNbtInteger };
