class ProcessLoopback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 96000;
    this.left = new Float32Array(this.capacity);
    this.right = new Float32Array(this.capacity);
    this.writeIndex = 0;
    this.position = 0;
    this.stepsPerSample = 48000 / sampleRate;
    this.port.onmessage = ({ data }) => this.receive(data);
  }

  receive(pcm) {
    const bytes = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm);
    const samples = new Int16Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 2),
    );
    for (let i = 0; i + 1 < samples.length; i += 2) {
      const position = this.writeIndex % this.capacity;
      this.left[position] = samples[i] / 32768;
      this.right[position] = samples[i + 1] / 32768;
      this.writeIndex += 1;
    }
    const minPosition = this.writeIndex - this.capacity + 2;
    if (this.position < minPosition) this.position = Math.max(0, minPosition);
  }

  process(_entradas, outputs) {
    const left = outputs[0]?.[0];
    const right = outputs[0]?.[1] || left;
    if (!left) return true;

    for (let i = 0; i < left.length; i += 1) {
      const base = Math.floor(this.position);
      if (base + 1 >= this.writeIndex) {
        left[i] = 0;
        if (right !== left) right[i] = 0;
        continue;
      }
      const fraction = this.position - base;
      const current = base % this.capacity;
      const next = (base + 1) % this.capacity;
      left[i] =
        this.left[current] * (1 - fraction) + this.left[next] * fraction;
      if (right !== left)
        right[i] =
          this.right[current] * (1 - fraction) +
          this.right[next] * fraction;
      this.position += this.stepsPerSample;
    }
    return true;
  }
}

registerProcessor("process-loopback", ProcessLoopback);