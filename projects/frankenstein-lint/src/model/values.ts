export const nbtTypeNames = new Set(['byte', 'short', 'int', 'long', 'float', 'double', 'string', 'list', 'compound',
  'byte_array', 'int_array', 'long_array']);
export const isNbtType = (name: string): boolean => name.startsWith('minecraft_') && nbtTypeNames.has(name.slice(10));
