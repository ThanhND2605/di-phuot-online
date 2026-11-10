import type { MotorbikeParams } from '@phuot/shared';

export const defaultMotorbike: MotorbikeParams = {
  // About 60 km/h leaves a loaded 110cc bike a conservative touring pace.
  maxSpeedMps: 16.7,
  // Luggage and rider weight justify a modest launch and roughly 11 s to cruising speed.
  accelMps2: 1.5,
  // Around 0.5 g allows firm braking without assuming sport-bike grip.
  brakeDecelMps2: 5,
  // Rolling resistance and engine braking should bring a coasting bike to rest.
  dragDecelMps2: 0.3,
  // A 10% climb cuts the cruising cap by 30% to reflect limited engine power.
  gradeSpeedFactor: 3,
  // Crossing half a narrow lane takes about two seconds at cruising speed.
  steerRateMps: 1.5,
  // About 29 degrees keeps cornering restrained with touring luggage.
  maxLeanRad: 0.5,
  // Half a second to full lean avoids an abrupt visual snap.
  leanRatePerS: 1,
};
