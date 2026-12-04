import type { AudioPlaceholder } from '../data/schema';

/**
 * Generated stand-in sounds. Rendered offline once into AudioBuffers so they
 * play through the same graph as real files.
 */
export async function makePlaceholderBuffer(ctx: BaseAudioContext, p: AudioPlaceholder | undefined): Promise<AudioBuffer | null> {
  if (!p || p.kind === 'silence') return null;
  const rate = ctx.sampleRate;
  const duration = Math.max(0.02, p.duration ?? 0.3);
  const length = Math.ceil(rate * duration);
  const off = new OfflineAudioContext(1, length, rate);

  let src: AudioScheduledSourceNode;
  if (p.kind === 'noise') {
    const buf = off.createBuffer(1, length, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const n = off.createBufferSource();
    n.buffer = buf;
    src = n;
  } else {
    const o = off.createOscillator();
    o.type = p.wave ?? 'sine';
    o.frequency.value = p.freq ?? 220;
    src = o;
  }

  let node: AudioNode = src;
  if (p.lowpass) {
    const f = off.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = p.lowpass;
    node.connect(f);
    node = f;
  }
  if (p.highpass) {
    const f = off.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = p.highpass;
    node.connect(f);
    node = f;
  }

  const env = off.createGain();
  const peak = p.kind === 'noise' ? 0.5 : 0.3;
  env.gain.setValueAtTime(0, 0);
  env.gain.linearRampToValueAtTime(peak, 0.005);
  if (p.decay !== undefined) {
    env.gain.setTargetAtTime(0, 0.005, Math.max(0.005, p.decay / 3));
  } else {
    env.gain.setValueAtTime(peak, Math.max(0.01, duration - 0.05));
    env.gain.linearRampToValueAtTime(0, duration);
  }
  node.connect(env);
  env.connect(off.destination);
  src.start(0);
  src.stop(duration);
  return off.startRendering();
}
