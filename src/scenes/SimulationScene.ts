import Phaser from 'phaser';

export class SimulationScene extends Phaser.Scene {
  create(): void {
    this.cameras.main.setBackgroundColor(0x0f172a);
    this.add.text(480, 300, 'Ball-and-Beam PID Simulation', {
      fontFamily: 'monospace',
      fontSize: '28px',
      color: '#e2e8f0',
    }).setOrigin(0.5);
  }
}