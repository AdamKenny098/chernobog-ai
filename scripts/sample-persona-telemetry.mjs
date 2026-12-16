import { isAbsolute } from 'node:path';
import { capturePersonaTelemetry } from '../lib/unification/persona-telemetry.mjs';

const file = process.env.CHERNOBOG_PERSONA_TELEMETRY_FILE;
if (!file || !isAbsolute(file)) {
  console.error('Configure the Persona telemetry archive before scheduling this sampler.');
  process.exitCode = 1;
} else {
  const result = await capturePersonaTelemetry();
  if (result.storage !== 'available') {
    console.error('Persona telemetry storage is unavailable.');
    process.exitCode = 1;
  }
}
