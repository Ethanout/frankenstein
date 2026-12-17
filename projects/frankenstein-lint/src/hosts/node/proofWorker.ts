import { parentPort } from 'node:worker_threads';
import { init, killThreads } from 'z3-solver';
import type { ProofProblem, SolverAnswer } from '../../proof/model.js';
import { conjunction, sortText } from '../../proof/model.js';
import type { ProofOptions } from '../../model/contracts.js';

/** Dedicated, disposable solver. The parent enforces the wall-clock limit including WASM initialization. */
parentPort!.once('message', async ({ problem, options }: { problem: ProofProblem; options: ProofOptions }) => {
  const start = performance.now(); let api: Awaited<ReturnType<typeof init>> | undefined;
  const answer: SolverAnswer = { status: 'unknown', goals: [], elapsedMs: 0, engine: 'z3-wasm-5.4.1' };
  try {
    // Emscripten's argv environment is Latin-1; the real worker path may contain Chinese or emoji.
    api = await init({ thisProgram: 'frank-proof' }); const context = new api.Context('frank');
    const solver = new context.Solver(); solver.set('timeout', Math.max(1, options.timeoutMs ?? 2000));
    const definitions = problem.variables.map(variable => `(declare-const ${variable.id} ${sortText(variable.sort)})`).join('\n');
    const assumptions = conjunction(problem.assumptions);
    const check = async (constraint: string) => { solver.reset(); solver.fromString(definitions + '\n(assert ' + conjunction([assumptions, constraint]) + ')'); return solver.check(); };
    const feasible = await check('true');
    if (feasible === 'unsat') { answer.status = 'inconsistent'; answer.goals = problem.goals.map(() => ({ status: 'inconsistent', reason: 'inconsistent-preconditions' })); }
    else if (feasible === 'unknown') { answer.reason = 'solver-unknown-or-timeout'; answer.goals = problem.goals.map(() => ({ status: 'unknown', reason: answer.reason })); }
    else {
      for (const goal of problem.goals) {
        if (goal.invalid) { answer.goals.push({ status: 'invalid', reason: 'invalid-contract-expression' }); continue; }
        if (goal.reason) { answer.goals.push({ status: 'unknown', reason: goal.reason }); continue; }
        let status: SolverAnswer['goals'][number] = { status: 'unreachable', reason: 'no-normal-return-path' };
        for (const candidate of goal.cases) {
          const reachable = await check(candidate.condition);
          if (reachable === 'unsat') { continue; }
          if (reachable === 'unknown') { status = { status: 'unknown', reason: 'solver-unknown-or-timeout' }; continue; }
          const result = await check(conjunction([candidate.condition, candidate.domain ?? 'true', `(not ${candidate.assertion})`]));
          if (result === 'unsat') {
            const undefinedDomain = await check(conjunction([candidate.condition, `(not ${candidate.domain ?? 'true'})`]));
            if (undefinedDomain !== 'unsat') { status = { status: 'unknown', reason: 'expression-domain-not-guaranteed' }; }
            else if (status.status === 'unreachable') { status = { status: 'proved' }; } continue;
          }
          if (result === 'unknown' || candidate.reasons.length) { status = { status: 'unknown', reason: result === 'unknown' ? 'solver-unknown-or-timeout' : [...new Set(candidate.reasons)].join(', ') }; continue; }
          const model = solver.model();
          status = { status: 'counterexample', path: candidate.path, inputs: problem.variables.filter(variable => variable.name !== 'unknown' && !variable.name.startsWith('callback-')).map(variable => {
            const expr = variable.sort === 'BV32' ? context.BitVec.const(variable.id, 32) : variable.sort === 'Bool' ? context.Bool.const(variable.id) : variable.sort === 'Real' ? context.Real.const(variable.id) : context.Int.const(variable.id);
            const value = model.eval(expr, true);
            return { id: variable.id, value: variable.sort === 'BV32' && context.isBitVecVal(value) ? String(BigInt.asIntN(32, value.value())) : value.toString() };
          }) };
          break;
        }
        answer.goals.push(status);
      }
      answer.status = answer.goals.some(goal => goal.status === 'invalid') ? 'invalid' : answer.goals.some(goal => goal.status === 'counterexample') ? 'counterexample'
        : answer.goals.some(goal => goal.status === 'unknown') || !answer.goals.length ? 'unknown' : answer.goals.every(goal => goal.status === 'unreachable') ? 'unreachable' : 'proved';
      if (!problem.goals.length) { answer.reason = problem.reasons.join(', '); }
    }
  } catch (error) { answer.reason = 'solver-error: ' + (error instanceof Error ? error.message : String(error)); answer.goals = problem.goals.map(() => ({ status: 'unknown', reason: answer.reason })); }
  finally {
    if (api) { await killThreads(api.em); }
    answer.elapsedMs = performance.now() - start; parentPort!.postMessage(answer); parentPort!.close();
  }
});
