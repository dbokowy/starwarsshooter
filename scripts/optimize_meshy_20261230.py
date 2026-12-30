"""Optimize the 30 December user-provided GLBs without changing Downloads."""
import json
from pathlib import Path
from optimize_meshy_debris import optimize

DOWNLOADS = Path('C:/Users/MSI/Downloads')
OUTPUT = Path('public/assets/meshy-debris')
MODELS = [
    ('WreckedCockpitConsoleModel', 'cockpit-console.glb', 'image-to-3d-texture', 22, True, 512),
    ('WreckedManeuveringThrusterModel', 'maneuvering-thruster.glb', 'image-to-3d-texture', 22, True, 512),
    ('WreckedLaserTurretModel', 'laser-turret.glb', 'image-to-3d-texture', 22, True, 512),
    ('WreckedTrussFrameModel', 'truss-frame.glb', 'image-to-3d-texture', 24, True, 512),
    ('TexturedDebrisFieldModel', 'textured-field.glb', 'texture', 22, False, 512),
    ('DeepVolumetricWreckageCloudModel', 'wreckage-cloud.glb', 'image-to-3d-texture', 22, False, 512),
    ('DeepVolumetricWreckageCloudModel', 'wreckage-cloud-plain.glb', 'generate', 68, True, 512),
    ('SmallAvionicsJunctionBoxModel', 'avionics-box.glb', 'image-to-3d-texture', 18, True, 512),
    ('SmallDamagedConduitPipeModel', 'conduit-pipe.glb', 'image-to-3d-texture', 20, True, 512),
    ('SmallDebrisPlatingModel', 'debris-plating.glb', 'image-to-3d-texture', 20, True, 512),
    ('SmallDebrisGirderModel', 'debris-girder.glb', 'image-to-3d-texture', 20, True, 512),
    ('SmallArmorShardModel', 'armor-shard.glb', 'image-to-3d-texture', 20, True, 512),
    ('SmallHydraulicActuatorModel', 'hydraulic-actuator.glb', 'image-to-3d-texture', 20, True, 512),
    ('SmallDebrisPodModel', 'debris-pod.glb', 'image-to-3d-texture', 22, True, 512),
    ('StarDestroyerGlowingEmbersRetexture', 'destroyer-wreck.glb', 'texture', 42, True, 1024),
]

def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = OUTPUT / 'optimization-20261230.json'
    results = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else []
    completed = {entry['output']: entry for entry in results}
    for label, output, suffix, grid, normals, texture_size in MODELS:
        source = DOWNLOADS / f'Meshy_AI_{label}_20261230_{suffix}.glb'
        if not source.is_file():
            raise FileNotFoundError(source)
        if output in completed and completed[output]['grid'] == grid and (OUTPUT / output).is_file():
            print(f'Reusing {output}', flush=True)
            continue
        print(f'Optimizing {source.name}', flush=True)
        result = optimize(source, OUTPUT / output, grid, normals, texture_size)
        results = [entry for entry in results if entry['output'] != output]
        results.append(result)
        manifest.write_text(json.dumps(results, indent=2), encoding='utf-8')
        print(json.dumps(result), flush=True)

if __name__ == '__main__':
    main()
