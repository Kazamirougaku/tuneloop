import fs from 'node:fs';
import path from 'node:path';

const soundtouchPath = path.resolve('node_modules/soundtouchjs/dist/soundtouch.js');
const outputPath = path.resolve('public/worklets/soundtouch-processor.js');

const src = fs.readFileSync(soundtouchPath, 'utf8');
const lines = src.split(/\r?\n/);
const core = lines.slice(0, 650).join('\n');

const processorCode = `

// --- SoundTouch AudioWorkletProcessor (Real-time Tempo + Pitch + Seamless AB Loop) ---
class SoundTouchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.soundtouch = new SoundTouch();
    this.soundtouch.stretch.setParameters(globalThis.sampleRate || 44100, 0, 0, 8);
    this.left = null;
    this.right = null;
    this.totalSamples = 0;
    this.sampleRate = globalThis.sampleRate || 44100;

    this.playing = false;
    this.tempo = 1.0;
    this.semitones = 0;

    this.loopEnabled = false;
    this.loopStartSample = 0;
    this.loopEndSample = 0;

    this.readSample = 0;
    this.playheadSample = 0;
    this.eofReached = false;
    this.flushed = false;
    this.blockCounter = 0;

    this.feedBuf = new Float32Array(32768 * 2);
    this.outInterleaved = new Float32Array(512 * 2);

    this.port.onmessage = (event) => this.handleMessage(event.data);
  }

  clearSoundTouch() {
    this.soundtouch.clear();
    this.soundtouch.inputBuffer.clear();
    this.soundtouch.outputBuffer.clear();
    this.soundtouch._intermediateBuffer.clear();
  }

  seekInternal(sample) {
    const clamped = Math.max(0, Math.min(this.totalSamples, sample));
    this.readSample = Math.floor(clamped);
    this.playheadSample = clamped;
    this.eofReached = false;
    this.flushed = false;
    this.clearSoundTouch();
  }

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'load': {
        this.left = msg.left;
        this.right = msg.right || msg.left;
        this.totalSamples = this.left ? this.left.length : 0;
        this.sampleRate = msg.sampleRate || globalThis.sampleRate || 44100;
        this.soundtouch.stretch.setParameters(this.sampleRate, 0, 0, 8);
        this.playing = false;
        this.seekInternal(msg.startSample || 0);
        this.port.postMessage({ type: 'loaded', totalSamples: this.totalSamples });
        break;
      }
      case 'clear': {
        this.left = null;
        this.right = null;
        this.totalSamples = 0;
        this.playing = false;
        this.seekInternal(0);
        break;
      }
      case 'play': {
        if (!this.left || this.totalSamples === 0) return;
        if (this.loopEnabled && this.loopEndSample > this.loopStartSample + 128) {
          if (this.playheadSample < this.loopStartSample || this.playheadSample >= this.loopEndSample) {
            this.seekInternal(this.loopStartSample);
          }
        } else if (this.playheadSample >= this.totalSamples - 128) {
          this.seekInternal(0);
        }
        this.playing = true;
        break;
      }
      case 'pause': {
        this.playing = false;
        this.port.postMessage({ type: 'position', sample: this.playheadSample });
        break;
      }
      case 'seek': {
        this.seekInternal(msg.sample || 0);
        this.port.postMessage({ type: 'position', sample: this.playheadSample });
        break;
      }
      case 'params': {
        if (typeof msg.tempo === 'number') {
          this.tempo = Math.max(0.5, Math.min(3.0, msg.tempo));
          this.soundtouch.tempo = this.tempo;
        }
        if (typeof msg.semitones === 'number') {
          this.semitones = Math.max(-12, Math.min(12, msg.semitones));
          this.soundtouch.pitchSemitones = this.semitones;
        }
        break;
      }
      case 'loop': {
        this.loopEnabled = !!msg.enabled;
        this.loopStartSample = Math.max(0, Math.min(this.totalSamples, Math.floor(msg.startSample || 0)));
        this.loopEndSample = Math.max(0, Math.min(this.totalSamples, Math.floor(msg.endSample || this.totalSamples)));
        if (
          this.loopEnabled &&
          this.loopEndSample > this.loopStartSample + 128 &&
          (this.playheadSample < this.loopStartSample || this.playheadSample >= this.loopEndSample)
        ) {
          this.seekInternal(this.loopStartSample);
          this.port.postMessage({ type: 'position', sample: this.playheadSample });
        }
        break;
      }
    }
  }

  feedSamples(numFrames) {
    if (!this.left || this.totalSamples === 0 || numFrames <= 0) return 0;
    if (this.feedBuf.length < numFrames * 2) {
      this.feedBuf = new Float32Array(numFrames * 2);
    }
    const left = this.left;
    const right = this.right;
    const loopActive = this.loopEnabled && this.loopEndSample > this.loopStartSample + 128;

    let written = 0;
    if (loopActive) {
      if (this.readSample < this.loopStartSample || this.readSample >= this.loopEndSample) {
        this.readSample = this.loopStartSample;
      }
      const span = this.loopEndSample - this.loopStartSample;
      while (written < numFrames) {
        const chunk = Math.min(numFrames - written, this.loopEndSample - this.readSample);
        for (let i = 0; i < chunk; i++) {
          const idx = this.readSample + i;
          const outIdx = (written + i) * 2;
          this.feedBuf[outIdx] = left[idx];
          this.feedBuf[outIdx + 1] = right[idx];
        }
        written += chunk;
        this.readSample += chunk;
        if (this.readSample >= this.loopEndSample) {
          this.readSample = this.loopStartSample + ((this.readSample - this.loopStartSample) % span);
        }
      }
    } else {
      const remaining = this.totalSamples - this.readSample;
      if (remaining <= 0) {
        this.eofReached = true;
        return 0;
      }
      written = Math.min(numFrames, remaining);
      for (let i = 0; i < written; i++) {
        const idx = this.readSample + i;
        const outIdx = i * 2;
        this.feedBuf[outIdx] = left[idx];
        this.feedBuf[outIdx + 1] = right[idx];
      }
      this.readSample += written;
      if (this.readSample >= this.totalSamples) {
        this.eofReached = true;
      }
    }

    if (written > 0) {
      this.soundtouch.inputBuffer.putSamples(this.feedBuf, 0, written);
    }
    return written;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output[1] || outL;
    const blockFrames = outL.length;

    if (!this.playing || !this.left || this.totalSamples === 0) {
      outL.fill(0);
      if (outR !== outL) outR.fill(0);
      return true;
    }

    const reqFrames = Math.max(
      2048,
      Math.ceil(this.soundtouch.stretch.inputChunkSize * Math.max(1, this.soundtouch.rate)) + 512
    );

    let safety = 0;
    while (this.soundtouch.outputBuffer.frameCount < blockFrames && safety < 8) {
      safety++;
      const needed = reqFrames - this.soundtouch.inputBuffer.frameCount;
      if (needed > 0 && !this.eofReached) {
        this.feedSamples(needed);
      }
      if (this.eofReached && !this.flushed && this.soundtouch.inputBuffer.frameCount < reqFrames) {
        const padFrames = reqFrames - this.soundtouch.inputBuffer.frameCount;
        if (this.feedBuf.length < padFrames * 2) {
          this.feedBuf = new Float32Array(padFrames * 2);
        }
        this.feedBuf.fill(0, 0, padFrames * 2);
        this.soundtouch.inputBuffer.putSamples(this.feedBuf, 0, padFrames);
        this.flushed = true;
      }
      const before = this.soundtouch.outputBuffer.frameCount;
      this.soundtouch.process();
      if (this.soundtouch.outputBuffer.frameCount === before && this.eofReached) {
        break;
      }
    }

    const avail = Math.min(blockFrames, this.soundtouch.outputBuffer.frameCount);
    if (avail > 0) {
      if (this.outInterleaved.length < avail * 2) {
        this.outInterleaved = new Float32Array(avail * 2);
      }
      this.soundtouch.outputBuffer.receiveSamples(this.outInterleaved, avail);
      for (let i = 0; i < avail; i++) {
        outL[i] = this.outInterleaved[i * 2];
        if (outR !== outL) {
          outR[i] = this.outInterleaved[i * 2 + 1];
        }
      }
    }
    if (avail < blockFrames) {
      outL.fill(0, avail);
      if (outR !== outL) outR.fill(0, avail);
    }

    this.playheadSample += avail * this.tempo;

    const loopActive = this.loopEnabled && this.loopEndSample > this.loopStartSample + 128;
    if (loopActive) {
      const span = this.loopEndSample - this.loopStartSample;
      if (this.playheadSample >= this.loopEndSample) {
        this.playheadSample = this.loopStartSample + ((this.playheadSample - this.loopStartSample) % span);
      }
    } else if (this.playheadSample >= this.totalSamples || (this.eofReached && avail === 0)) {
      this.playheadSample = this.totalSamples;
      this.playing = false;
      this.port.postMessage({ type: 'position', sample: this.totalSamples });
      this.port.postMessage({ type: 'ended' });
      return true;
    }

    this.blockCounter++;
    if (this.blockCounter >= 12) {
      this.blockCounter = 0;
      this.port.postMessage({ type: 'position', sample: this.playheadSample });
    }

    return true;
  }
}

registerProcessor('soundtouch-processor', SoundTouchProcessor);
`;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, core + processorCode, 'utf8');
console.log('Generated:', outputPath, 'Size:', fs.statSync(outputPath).size, 'bytes');
