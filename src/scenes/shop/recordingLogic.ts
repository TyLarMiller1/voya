/**
 * 2.3's pure rule (tests/theRecording.test.ts): which layer of Peter's recording a tuning lock
 * brings up out of the noise (tuning.json 2_3_recording's layers, in order), and the scenes.json
 * 2_3 tuning key of its level. Steps first, then the breathing, then the hum; past the last, nothing.
 */
export interface RecordingLayer {
  id: string;
  level: string;
}

export const RECORDING_LAYERS: readonly RecordingLayer[] = [
  { id: 'amb.2_3.rec.steps', level: 'recSteps' },
  { id: 'amb.2_3.rec.breath', level: 'recBreath' },
  { id: 'amb.2_3.rec.hum', level: 'recHum' },
];

export function recordingLayerSound(layer: number): RecordingLayer | null {
  return RECORDING_LAYERS[layer] ?? null;
}
