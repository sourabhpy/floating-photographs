"use client";

class WaterAudioEngine {
  private ctx: AudioContext | null = null;
  private soundOn = true;
  private soundListeners = new Set<() => void>();

  public getSoundOn = () => this.soundOn;

  public subscribeSound = (listener: () => void) => {
    this.soundListeners.add(listener);
    return () => {
      this.soundListeners.delete(listener);
    };
  };

  public toggle = () => {
    this.soundOn = !this.soundOn;
    for (const listener of this.soundListeners) {
      listener();
    }
    return this.soundOn;
  };

  private ensureContext() {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
  }

  public triggerWaterWave(intensity = 0.4) {
    if (!this.soundOn) return;
    this.ensureContext();
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const norm = Math.max(0.08, Math.min(1.6, intensity));
    const isViolent = norm >= 0.55;
    const dur = isViolent
      ? 1.55 + norm * 0.75 + Math.random() * 0.45
      : 1.05 + norm * 0.6 + Math.random() * 0.35;

    const waveBus = ctx.createGain();
    waveBus.gain.setValueAtTime(1, now);
    waveBus.gain.setValueAtTime(1, now + dur * 0.25);
    waveBus.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    waveBus.connect(ctx.destination);

    const connectOut = (node: AudioNode, pan?: number) => {
      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan ?? (Math.random() - 0.5) * 1.1;
        node.connect(panner);
        panner.connect(waveBus);
      } else {
        node.connect(waveBus);
      }
    };

    const burstCount = isViolent ? 3 + (Math.random() < 0.5 ? 1 : 0) : 2;
    for (let b = 0; b < burstCount; b++) {
      const isTail = b === burstCount - 1;
      const bDelay = isTail
        ? dur * 0.14
        : b === 0
          ? 0
          : 0.05 + b * (0.09 + Math.random() * 0.1);
      const bDur = isTail
        ? Math.max(0.45, dur * 0.82)
        : isViolent
          ? 0.32 + Math.random() * 0.28
          : 0.22 + Math.random() * 0.18;
      const len = Math.max(1, Math.floor(ctx.sampleRate * bDur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);

      const baseDensity = isTail
        ? (isViolent ? 0.032 : 0.016)
        : isViolent
          ? 0.07
          : 0.03;
      let env = 0;
      let gurgle = 0.5;
      let gurgleTarget = Math.random();
      const gurgleStep = Math.max(1, Math.floor(ctx.sampleRate * 0.014));

      for (let i = 0; i < len; i++) {
        if (i % gurgleStep === 0) {
          gurgleTarget = 0.2 + Math.random() * 0.8;
        }
        gurgle += (gurgleTarget - gurgle) * 0.014;

        const progress = i / len;
        const density = isTail ? baseDensity * (1 - progress * 0.72) : baseDensity;

        if (Math.random() < density) {
          env = (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6);
        } else {
          env *= 0.87;
        }
        ch[i] = Math.max(-1, Math.min(1, env * gurgle * 1.35));
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      const centerHz = isViolent
        ? isTail
          ? 750 + Math.random() * 650
          : b === 0
            ? 580 + Math.random() * 550
            : 850 + Math.random() * 900
        : isTail
          ? 2100 + Math.random() * 1100
          : 1850 + Math.random() * 1250;
      bp.frequency.setValueAtTime(centerHz, now + bDelay);
      bp.frequency.exponentialRampToValueAtTime(
        centerHz * (0.7 + Math.random() * 0.4),
        now + bDelay + bDur
      );
      bp.Q.value = isViolent ? 2.0 + Math.random() * 1.8 : 3.6 + Math.random() * 2.4;

      const gain = ctx.createGain();
      const peak = Math.min(
        0.18,
        ((isViolent ? 0.065 : 0.009) + norm * (isViolent ? 0.075 : 0.014)) *
          (isTail ? 0.55 : 1.0)
      ) * (0.75 + Math.random() * 0.45);
      gain.gain.setValueAtTime(0.0001, now + bDelay);
      gain.gain.linearRampToValueAtTime(peak, now + bDelay + (isTail ? 0.08 : 0.015));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + bDelay + bDur);

      src.connect(bp);
      bp.connect(gain);
      connectOut(gain);
      src.start(now + bDelay);
      src.stop(now + bDelay + bDur + 0.02);
    }

    if (isViolent) {
      const glugCount = 3 + (Math.random() < 0.5 ? 1 : 0);
      for (let g = 0; g < glugCount; g++) {
        const gDelay = g * (0.05 + Math.random() * 0.09);
        const gDur = 0.06 + Math.random() * 0.055;
        const glugOsc = ctx.createOscillator();
        glugOsc.type = "sine";
        const f0 = 190 + Math.random() * 150;
        glugOsc.frequency.setValueAtTime(f0, now + gDelay);
        glugOsc.frequency.exponentialRampToValueAtTime(
          f0 * (1.38 + Math.random() * 0.42),
          now + gDelay + gDur
        );

        const gGain = ctx.createGain();
        const gPeak =
          Math.min(0.18, 0.055 + norm * 0.07) * (0.75 + Math.random() * 0.45);
        gGain.gain.setValueAtTime(0.0001, now + gDelay);
        gGain.gain.linearRampToValueAtTime(gPeak, now + gDelay + 0.007);
        gGain.gain.exponentialRampToValueAtTime(0.0001, now + gDelay + gDur);

        glugOsc.connect(gGain);
        connectOut(gGain);
        glugOsc.start(now + gDelay);
        glugOsc.stop(now + gDelay + gDur + 0.02);
      }
    }

    const bubbleCount = isViolent
      ? 34 + Math.floor(Math.random() * 16)
      : 16 + Math.floor(Math.random() * 10);
    for (let i = 0; i < bubbleCount; i++) {
      const tNorm = Math.pow(Math.random(), 1.35);
      const delay = 0.005 + tNorm * (dur * 0.92);
      const bDur = 0.016 + Math.random() * (isViolent ? 0.036 : 0.026);
      const osc = ctx.createOscillator();
      osc.type = "sine";

      const isDroplet = Math.random() < (isViolent ? 0.25 : 0.5);
      const baseF = isViolent
        ? isDroplet
          ? 1250 + Math.random() * 1550
          : 340 + Math.random() * 780
        : isDroplet
          ? 2100 + Math.random() * 1900
          : 1150 + Math.random() * 1150;
      const pitchSweep = 1.45 + Math.random() * 0.85;
      osc.frequency.setValueAtTime(baseF, now + delay);
      osc.frequency.exponentialRampToValueAtTime(baseF * pitchSweep, now + delay + bDur);

      const tailFade = Math.pow(Math.max(0.08, 1 - tNorm), 1.15);
      const dGain = ctx.createGain();
      const dPeak = Math.min(
        isViolent ? 0.085 : 0.036,
        ((isViolent ? 0.026 : 0.007) + norm * (isViolent ? 0.03 : 0.009)) *
          (0.45 + Math.random() * 0.75) *
          (isDroplet ? 0.65 : 1.0) *
          tailFade
      );
      dGain.gain.setValueAtTime(0.0001, now + delay);
      dGain.gain.linearRampToValueAtTime(dPeak, now + delay + 0.003);
      dGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + bDur);

      osc.connect(dGain);
      connectOut(dGain);
      osc.start(now + delay);
      osc.stop(now + delay + bDur + 0.015);
    }
  }
}

export const waterAudio = new WaterAudioEngine();
