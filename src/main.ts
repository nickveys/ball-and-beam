import Phaser from 'phaser';
import { SimulationScene } from './scenes/SimulationScene';
import { ControlPanel } from './ui/ControlPanel';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 960,
  height: 600,
  backgroundColor: '#0f172a',
  scene: [SimulationScene],
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});

game.events.once(Phaser.Core.Events.READY, () => {
  const scene = game.scene.getScene('SimulationScene') as SimulationScene;
  const container = document.getElementById('control-panel');
  if (!container) throw new Error('Missing #control-panel container');

  const panel = new ControlPanel(container, {
    onGainsChange: (gains) => scene.setGains(gains),
    onSetpointChange: (value) => scene.setSetpoint(value),
    onReset: () => scene.resetBall(),
    onNudge: (deltaV) => scene.nudge(deltaV),
    onPauseToggle: () => scene.togglePause(),
    onModeChange: (mode) => scene.setMode(mode),
  });
  scene.onTelemetry = (telemetry) => panel.updateTelemetry(telemetry);
});