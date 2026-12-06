/**
 * Timeouts for tests that render audio offline (placeholder synths, foley, footstep loudness):
 * each renders seconds of 48 kHz audio and measures it, ~1 s alone but well past vitest's 5 s
 * default when the whole suite runs in parallel on a loaded machine or a CI runner. Used as the
 * `timeout` option of those describe blocks, so only they get the headroom.
 */
export const SYNTH_RENDER_TIMEOUT = 30_000;
