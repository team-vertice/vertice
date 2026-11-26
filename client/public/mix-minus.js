// Mix-minus: fallback for captures that still include the app's audio (Windows
// before WASAPI process-loopback and Linux without selective tee). From the
// captured audio, subtract what the app itself is playing; the rest continues.
//
// The echo is digital, not acoustic: what comes back through the loopback is a copy
// of what we play, delayed and at another volume. Estimating delay and gain and
// subtracting solves it — no full adaptive filter is needed.
//
// The delay search (GCC-PHAT, large FFTs) runs on the main thread: the
// worklet sends a sample when our sound is playing and gets back the
// echo path. Only the cheap part that must be continuous stays here.
//
// The echo path is a property of the system, not of speech: it is NOT
// forgotten during pauses. Zeroing the gain on every silence made the canceller
// relearn every sentence, and meanwhile the gate closed the transmission.

// Below this, the reference is silence: nothing to estimate or measure.
const MIN_POWER = 1e-6;
// GCC-PHAT peak over the rest of the correlation to count as echo.
const MIN_CONFIDENCE = 6;

class MixMinus extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rate = sampleRate;

    // Rings aligned in time: same position = same instant.
    this.size = 2 ** Math.ceil(Math.log2(this.rate * 1.5));
    this.mask = this.size - 1;
    this.captured = new Float32Array(this.size);
    this.reference = new Float32Array(this.size);
    this.capturedL = new Float32Array(this.size);
    this.capturedR = new Float32Array(this.size);
    this.referenceL = new Float32Array(this.size);
    this.referenceR = new Float32Array(this.size);
    this.writeIndex = 0;
    this.samplesSeen = 0;
    // The chunk that goes to the estimator: a little over one second.
    this.sampleSize = this.size / 2;

    this.delay = 0;
    this.gain = 0;
    this.targetDelay = 0;
    this.targetGain = 0;
    this.locked = false;
    this.goodEstimates = 0;
    this.waiting = false;
    this.blocksUntilRequest = Math.round(this.rate / 128 / 2);
    this.recentRefPower = 0;
    this.powerBlocks = 0;

    this.resetMeasurement();
    this.reduction = 0;

    this.port.onmessage = ({ data }) => {
      if (data?.type === "path") this.receivePath(data);
    };
  }

  resetMeasurement() {
    // Projections onto the aligned reference, at the delay in use: they say how much of the echo
    // came in and how much remains, without the music entering the count.
    this.sumCR = 0;
    this.sumER = 0;
    this.sumRR = 0;
    this.measurementBlocks = 0;
  }

  fromRing(buffer, offset) {
    return buffer[(this.writeIndex - offset) & this.mask];
  }

  fromRingFractional(buffer, offset) {
    const whole = Math.floor(offset);
    const fraction = offset - whole;
    const sample = this.fromRing(buffer, whole);
    return sample * (1 - fraction) + this.fromRing(buffer, whole + 1) * fraction;
  }

  receivePath({ delay, gain, confidence }) {
    this.waiting = false;
    const good =
      confidence >= MIN_CONFIDENCE && gain > 0.02 && gain < 4 && delay >= 0;
    if (good) {
      // Changing delay with high gain clicks: the process lowers the gain,
      // switches, and raises it again (see `process`).
      // Same delay as before is confirmation: the gain enters the average, because
      // a single sample carries the error of the mixed music; overwriting made the
      // gain jump and the echo leak.
      const confirmation = this.locked && Math.abs(delay - this.targetDelay) < 1;
      this.targetGain = confirmation ? 0.8 * this.targetGain + 0.2 * gain : gain;
      this.targetDelay = confirmation
        ? 0.8 * this.targetDelay + 0.2 * delay
        : delay;
      this.locked = true;
      this.goodEstimates = Math.min(this.goodEstimates + 1, 8);
    } else {
      this.goodEstimates = Math.max(this.goodEstimates - 1, 0);
      if (this.goodEstimates === 0) {
        this.locked = false;
        this.targetGain = 0;
      }
    }
  }

  requestPath() {
    const n = this.sampleSize;
    const captured = new Float32Array(n);
    const reference = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      captured[i] = this.fromRing(this.captured, n - i);
      reference[i] = this.fromRing(this.reference, n - i);
    }
    this.waiting = true;
    this.port.postMessage({ type: "samples", captured, reference }, [
      captured.buffer,
      reference.buffer,
    ]);
  }

  process(inputs, outputs) {
    // One input, with four channels: captured L/R and reference L/R.
    // Two separate inputs did not manage to deliver the reference.
    const channels = inputs[0] || [];
    const capturedLeft = channels[0];
    const capturedRight = channels[1] || channels[0];
    const referenceLeft = channels[2];
    const referenceRight = channels[3] || channels[2];
    const outputLeft = outputs[0]?.[0];
    const outputRight = outputs[0]?.[1] || outputs[0]?.[0];
    if (!outputLeft) return true;
    const frames = outputLeft.length;

    let blockPower = 0;
    for (let i = 0; i < frames; i += 1) {
      // The estimate works with the sum of the channels; subtraction is per channel.
      const cE = capturedLeft ? capturedLeft[i] : 0;
      const cD = capturedRight ? capturedRight[i] : 0;
      const rE = referenceLeft ? referenceLeft[i] : 0;
      const rD = referenceRight ? referenceRight[i] : 0;
      this.capturedL[this.writeIndex] = cE;
      this.capturedR[this.writeIndex] = cD;
      this.referenceL[this.writeIndex] = rE;
      this.referenceR[this.writeIndex] = rD;
      this.captured[this.writeIndex] = (cE + cD) / 2;
      const r = (rE + rD) / 2;
      this.reference[this.writeIndex] = r;
      blockPower += r * r;
      this.writeIndex = (this.writeIndex + 1) & this.mask;
    }
    this.samplesSeen += frames;
    this.recentRefPower += blockPower / frames;
    this.powerBlocks += 1;

    // Ask for the path only when our sound is playing: in silence there is no echo
    // to find, and the current path stays valid. Once locked, checking every
    // now and then is enough.
    this.blocksUntilRequest -= 1;
    if (this.blocksUntilRequest <= 0) {
      const power = this.recentRefPower / Math.max(1, this.powerBlocks);
      if (
        !this.waiting &&
        power > MIN_POWER &&
        this.samplesSeen >= this.sampleSize
      )
        this.requestPath();
      const intervalS = this.locked && this.goodEstimates >= 3 ? 2 : 0.5;
      this.blocksUntilRequest = Math.round((this.rate * intervalS) / frames);
      this.recentRefPower = 0;
      this.powerBlocks = 0;
    }

    // Only change delay with low gain, otherwise the jump clicks.
    if (Math.abs(this.delay - this.targetDelay) < 0.5)
      this.delay = this.targetDelay;
    if (this.delay !== this.targetDelay) {
      if (this.gain < 0.01) this.delay = this.targetDelay;
      else this.gain = Math.max(0, this.gain - 0.05);
    } else {
      const step = 0.03;
      this.gain += Math.max(-step, Math.min(step, this.targetGain - this.gain));
    }

    for (let i = 0; i < frames; i += 1) {
      // Frame i is "frames - i" samples behind the write position.
      const offset = frames - i;
      const cE = this.fromRing(this.capturedL, offset);
      const cD = this.fromRing(this.capturedR, offset);
      const rE = this.fromRingFractional(
        this.referenceL,
        offset + this.delay,
      );
      const rD = this.fromRingFractional(
        this.referenceR,
        offset + this.delay,
      );
      const cleanLeft = cE - this.gain * rE;
      const cleanRight = cD - this.gain * rD;
      outputLeft[i] = cleanLeft;
      if (outputRight !== outputLeft) outputRight[i] = cleanRight;

      const c = (cE + cD) / 2;
      const r = (rE + rD) / 2;
      this.sumCR += c * r;
      this.sumER += ((cleanLeft + cleanRight) / 2) * r;
      this.sumRR += r * r;
    }

    this.measurementBlocks += 1;
    if (this.measurementBlocks >= Math.round(this.rate / frames)) {
      const hasReference = this.sumRR / this.rate > MIN_POWER;
      if (hasReference) {
        // How much of the echo went away: projection of the capture onto the reference versus the
        // projection of what came out. Without a reference in the second, the last one holds.
        const joined = this.sumCR * this.sumCR;
        const remaining = this.sumER * this.sumER;
        this.reduction =
          joined > 1e-18
            ? Math.min(60, 10 * Math.log10(joined / Math.max(remaining, 1e-30)))
            : 0;
        // Refine the gain with the whole second, at the already locked delay: the
        // main-thread estimate comes from a single sample.
        if (this.locked && this.delay === this.targetDelay) {
          const measuredGain = this.sumCR / this.sumRR;
          if (measuredGain > 0.02 && measuredGain < 4)
            this.targetGain = 0.9 * this.targetGain + 0.1 * measuredGain;
        }
      }
      this.port.postMessage({
        type: "report",
        // "Reliable" = the echo path has been confirmed several times. It is the
        // signal that the gate can stay open and the music continue.
        reliable: this.locked && this.goodEstimates >= 2 && this.gain > 0.02,
        reductionDb: Number(this.reduction.toFixed(1)),
        gain: Number(this.gain.toFixed(3)),
        delayMs: Number(((this.delay / this.rate) * 1000).toFixed(1)),
      });
      this.resetMeasurement();
    }
    return true;
  }
}

registerProcessor("mix-minus", MixMinus);
