import type { ParserBackend } from '../../src/model/backend.js';
import { parseCommand } from './commands.js';
import { macroParameters, checkNbtPath, nbtPathKeys, describeNbtType, fitsNbtInteger } from './values.js';

export const spyglassBackend: ParserBackend = { parseCommand, macroParameters, checkNbtPath, nbtPathKeys,
  describeNbtType, fitsNbtInteger };
