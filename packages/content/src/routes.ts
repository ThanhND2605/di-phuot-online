import { parseRoute } from '@phuot/shared';
import type { Route } from '@phuot/shared';
import haGiangJson from '../routes/ha-giang.json';

// Validate once at import so malformed route data fails early; parsing takes only a few milliseconds.
export const haGiangRoute: Route = parseRoute(haGiangJson);
