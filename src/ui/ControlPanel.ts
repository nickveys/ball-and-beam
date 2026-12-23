import {
  type ControlMode,
  type PidGains,
  type PhysicsTelemetry,
} from '../physics/BallBeamPhysics';

export interface ControlPanelCallbacks {
  onGainsChange(gains: PidGains): void;
  onSetpointChange(value: number): void;
  onReset(): void;
  onNudge(deltaV: number): void;
  onPauseToggle(): void;
  onModeChange(mode: ControlMode): void;
}

interface ScopeSample {
  time: number;
  x: number;
  setpoint: number;
}

const SCOPE_WINDOW_MS = 10_000;
const SCOPE_WIDTH = 272;
const SCOPE_HEIGHT = 120;
const NUDGE_VELOCITY = 0.35;

export class ControlPanel {
  private readonly callbacks: ControlPanelCallbacks;
  private readonly kpSlider: HTMLInputElement;
  private readonly kiSlider: HTMLInputElement;
  private readonly kdSlider: HTMLInputElement;
  private readonly setpointSlider: HTMLInputElement;
  private readonly setpointNumber: HTMLInputElement;
  private readonly readoutX: HTMLElement;
  private readonly readoutV: HTMLElement;
  private readonly readoutTheta: HTMLElement;
  private readonly readoutP: HTMLElement;
  private readonly readoutI: HTMLElement;
  private readonly readoutD: HTMLElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly modeButton: HTMLButtonElement;
  private readonly scope: HTMLCanvasElement;
  private readonly scopeCtx: CanvasRenderingContext2D;
  private readonly samples: ScopeSample[] = [];
  private scopeStart = 0;

  constructor(container: HTMLElement, callbacks: ControlPanelCallbacks) {
    this.callbacks = callbacks;

    container.innerHTML = `
      <h2>PID Control</h2>
      ${this.controlRow('Kp', 'kp', 0, 3, 0.01, 1.2)}
      ${this.controlRow('Ki', 'ki', 0, 1, 0.01, 0.15)}
      ${this.controlRow('Kd', 'kd', 0, 2, 0.01, 0.8)}
      ${this.controlRow('Setpoint (m)', 'setpoint', -0.4, 0.4, 0.01, 0)}
      <div class="buttons">
        <button data-action="reset">Reset Ball</button>
        <button data-action="nudge-left">Nudge ←</button>
        <button data-action="nudge-right">Nudge →</button>
        <button data-action="pause">Pause</button>
        <button data-action="mode">Auto</button>
      </div>
      <div class="readouts">
        <div>Position <strong data-readout="x">0.000 m</strong></div>
        <div>Velocity <strong data-readout="v">0.000 m/s</strong></div>
        <div>Beam angle <strong data-readout="theta">0.0°</strong></div>
        <div>P <strong data-readout="p">0.000</strong> · I <strong data-readout="i">0.000</strong> · D <strong data-readout="d">0.000</strong> rad</div>
      </div>
      <canvas id="scope" width="${SCOPE_WIDTH}" height="${SCOPE_HEIGHT}"></canvas>
      <div class="legend"><span class="swatch position"></span> Ball position <span class="swatch setpoint"></span> Setpoint</div>
    `;

    const slider = (id: string): HTMLInputElement =>
      container.querySelector<HTMLInputElement>(`input[data-slider="${id}"]`)!;
    const number = (id: string): HTMLInputElement =>
      container.querySelector<HTMLInputElement>(`input[data-number="${id}"]`)!;
    const readout = (id: string): HTMLElement =>
      container.querySelector<HTMLElement>(`[data-readout="${id}"]`)!;

    this.kpSlider = slider('kp');
    this.kiSlider = slider('ki');
    this.kdSlider = slider('kd');
    this.setpointSlider = slider('setpoint');
    this.setpointNumber = number('setpoint');
    this.readoutX = readout('x');
    this.readoutV = readout('v');
    this.readoutTheta = readout('theta');
    this.readoutP = readout('p');
    this.readoutI = readout('i');
    this.readoutD = readout('d');
    this.pauseButton = container.querySelector<HTMLButtonElement>('button[data-action="pause"]')!;
    this.modeButton = container.querySelector<HTMLButtonElement>('button[data-action="mode"]')!;
    this.scope = container.querySelector<HTMLCanvasElement>('canvas#scope')!;
    this.scopeCtx = this.scope.getContext('2d')!;

    const bindGain = (
      sliderEl: HTMLInputElement,
      numberEl: HTMLInputElement,
      apply: (value: number) => void,
    ): void => {
      sliderEl.addEventListener('input', () => {
        numberEl.value = sliderEl.value;
        apply(Number(sliderEl.value));
      });
      numberEl.addEventListener('change', () => {
        sliderEl.value = numberEl.value;
        apply(Number(numberEl.value));
      });
    };
    bindGain(this.kpSlider, number('kp'), (kp) =>
      this.callbacks.onGainsChange({ kp, ki: this.ki, kd: this.kd }),
    );
    bindGain(this.kiSlider, number('ki'), (ki) =>
      this.callbacks.onGainsChange({ kp: this.kp, ki, kd: this.kd }),
    );
    bindGain(this.kdSlider, number('kd'), (kd) =>
      this.callbacks.onGainsChange({ kp: this.kp, ki: this.ki, kd }),
    );

    this.setpointSlider.addEventListener('input', () => {
      this.setpointNumber.value = this.setpointSlider.value;
      this.callbacks.onSetpointChange(Number(this.setpointSlider.value));
    });
    this.setpointNumber.addEventListener('change', () => {
      this.setpointSlider.value = this.setpointNumber.value;
      this.callbacks.onSetpointChange(Number(this.setpointNumber.value));
    });

    container.querySelector('button[data-action="reset"]')?.addEventListener('click', () =>
      this.callbacks.onReset(),
    );
    container.querySelector('button[data-action="nudge-left"]')?.addEventListener('click', () =>
      this.callbacks.onNudge(-NUDGE_VELOCITY),
    );
    container.querySelector('button[data-action="nudge-right"]')?.addEventListener('click', () =>
      this.callbacks.onNudge(NUDGE_VELOCITY),
    );
    this.pauseButton.addEventListener('click', () => this.callbacks.onPauseToggle());
    this.modeButton.addEventListener('click', () => {
      this.callbacks.onModeChange(this.modeButton.dataset.mode === 'manual' ? 'auto' : 'manual');
    });

    this.drawScope();
  }

  private get kp(): number {
    return Number(this.kpSlider.value);
  }
  private get ki(): number {
    return Number(this.kiSlider.value);
  }
  private get kd(): number {
    return Number(this.kdSlider.value);
  }

  private controlRow(
    label: string,
    id: string,
    min: number,
    max: number,
    step: number,
    value: number,
  ): string {
    return `
      <div class="control">
        <label for="slider-${id}">${label}</label>
        <input id="slider-${id}" type="range" data-slider="${id}" min="${min}" max="${max}" step="${step}" value="${value}" />
        <input type="number" data-number="${id}" min="${min}" max="${max}" step="${step}" value="${value}" />
      </div>`;
  }

  updateTelemetry(telemetry: PhysicsTelemetry): void {
    this.readoutX.textContent = `${telemetry.x.toFixed(3)} m`;
    this.readoutV.textContent = `${telemetry.v.toFixed(3)} m/s`;
    this.readoutTheta.textContent = `${((telemetry.theta * 180) / Math.PI).toFixed(1)}°`;
    this.readoutP.textContent = telemetry.p.toFixed(3);
    this.readoutI.textContent = telemetry.i.toFixed(3);
    this.readoutD.textContent = telemetry.d.toFixed(3);

    if (document.activeElement !== this.setpointSlider && document.activeElement !== this.setpointNumber) {
      this.setpointSlider.value = String(telemetry.setpoint);
      this.setpointNumber.value = String(telemetry.setpoint);
    }

    this.pauseButton.textContent = telemetry.paused ? 'Resume' : 'Pause';
    this.modeButton.textContent = telemetry.mode === 'auto' ? 'Auto' : 'Manual';
    this.modeButton.dataset.mode = telemetry.mode;

    const now = performance.now();
    if (this.scopeStart === 0) this.scopeStart = now;
    this.samples.push({ time: now, x: telemetry.x, setpoint: telemetry.setpoint });
    while (this.samples.length > 0 && now - this.samples[0].time > SCOPE_WINDOW_MS) {
      this.samples.shift();
    }
    this.drawScope();
  }

  private drawScope(): void {
    const ctx = this.scopeCtx;
    const w = SCOPE_WIDTH;
    const h = SCOPE_HEIGHT;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);

    const yFor = (value: number): number => (h / 2) - (value / 0.5) * (h / 2 - 8);
    const xFor = (time: number, now: number): number =>
      w - ((now - time) / SCOPE_WINDOW_MS) * w;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (const value of [-0.4, -0.2, 0, 0.2, 0.4]) {
      ctx.beginPath();
      ctx.moveTo(0, yFor(value));
      ctx.lineTo(w, yFor(value));
      ctx.stroke();
    }

    const now = performance.now();
    if (this.samples.length < 2) return;

    const plotLine = (key: 'x' | 'setpoint', color: string, dashed: boolean): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.beginPath();
      this.samples.forEach((sample, index) => {
        const px = xFor(sample.time, now);
        const py = yFor(sample[key]);
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    plotLine('setpoint', '#f59e0b', true);
    plotLine('x', '#38bdf8', false);
  }
}