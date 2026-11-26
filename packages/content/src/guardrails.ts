import { parseGuardRailFile } from '@phuot/shared';
import guardrailsJson from '../guardrails/ha-giang.json';

export const haGiangGuardRails = parseGuardRailFile(guardrailsJson);
