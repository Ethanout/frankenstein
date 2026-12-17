import type { CoverageGap } from '../model/commands.js';
import type { CapabilityResult } from '../model/editor.js';
import { msg, renderMessage, type Locale } from '../model/messages.js';

export function capabilityStages(gaps: CoverageGap[], pending: boolean, locale: Locale): CapabilityResult['stages'] {
  return (['syntax', 'schema', 'effects', 'project', 'contracts'] as const).map(stage => ({ stage, complete: !pending && !gaps.some(gap => gap.stage === stage),
    gaps: [...new Map(gaps.filter(gap => gap.stage === stage).map(gap => [gap.code + '\0' + gap.reason, {
      code: gap.code, reason: gap.reason, next: renderMessage(msg(gap.code === 'NO_VERSION' ? 'capability.version'
        : gap.code === 'PARSE_ERROR' ? 'capability.syntax' : gap.code === 'RESOURCE_LIMIT' ? 'capability.budget'
        : gap.code === 'DISABLED' ? 'capability.enable' : gap.code === 'ENVIRONMENT' ? 'capability.environment'
        : gap.code === 'DYNAMIC_MACRO' ? 'capability.dynamic' : 'capability.boundary'), locale),
    }])).values()] }));
}
