import { parseGuardRailFile } from '@phuot/shared';
import guardrailsJson from '../guardrails/ha-giang.json' with { type: 'json' };

export const haGiangGuardRails = parseGuardRailFile(guardrailsJson);
