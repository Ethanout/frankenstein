/** Shared ceilings bound editor latency and memory independently of the host's JS stack. */
export const parserLimits = Object.freeze({ input: 65_536, graphSteps: 8192, captures: 512, nesting: 128 });
