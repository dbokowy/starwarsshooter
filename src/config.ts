import * as THREE from 'three';
import { CameraRig, PlayArea, PlayerConfig } from './types.js';

export const ASSETS_PATH = `${import.meta.env.BASE_URL}assets`;

export const CAMERA_RIG: CameraRig = {
  cameraOffset: new THREE.Vector3(0, 6, 14),
  lookOffset: new THREE.Vector3(0, 2.3, -14)
};

export const PLAY_AREA: PlayArea = {
  minZ: -5000,
  maxZ: 10000,
  maxX: 23000,
  minX: -12000,
  maxY: 5200,
  minY: -5200
};

// The dispersed level-two fleets extend well beyond the first map's limits.
export const LEVEL_TWO_PLAY_AREA: PlayArea = {
  ...PLAY_AREA,
  minX: -26000,
  maxX: 26000,
  minY: -6500,
  maxY: 6500,
  maxZ: 31000
};

export const PLAYER_CONFIG: PlayerConfig = {
  baseSpeed: 4.6,
  strafeSpeed: 18,
  boostMultiplier: 26.0869565217, // baseSpeed * boostMultiplier = 120 max cruise
  maxHealth: 100,
  muzzleOffsets: [
    new THREE.Vector3(7.6, 1.4, -3.2),   // upper right wingtip
    new THREE.Vector3(7.6, -1.4, -3.2),  // lower right wingtip
    new THREE.Vector3(-5.6, 0.9, -3.2),  // upper left wingtip
    new THREE.Vector3(-5.6, -0.9, -3.2)  // lower left wingtip
  ],
  // Front ends of the four cannons on the transformed X-wing model.
  wingtipOffsets: [
    new THREE.Vector3(6.89, 2.19, -2.73),
    new THREE.Vector3(6.91, -0.89, -2.62),
    new THREE.Vector3(-4.69, 2.41, -3.06),
    new THREE.Vector3(-4.90, -0.84, -2.92)
  ],
  flameOffsets: [
    new THREE.Vector3(-0.58, 2.1, 4.8),
    new THREE.Vector3(-0.7, -0.2, 4.8),
    new THREE.Vector3(2.3, 2.0, 4.8),
    new THREE.Vector3(2.4, -0.2, 4.8)
  ]
};


