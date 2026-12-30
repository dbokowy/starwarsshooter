"""Make renderable local copies of the user's Meshy GLBs; never alter the originals.

Requires the already available NumPy and Pillow. Example on this workstation:
  python scripts/optimize_meshy_debris.py "C:/Users/MSI/Downloads" public/assets/meshy-debris

The originals are unusually dense (millions of vertices each). Spatial/UV vertex
clustering preserves the UV seams and separates opposite normals on thin wings;
duplicate and collapsed triangles are discarded. Textures are downsampled once.
"""
import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image


MODELS = [
    ("StarWarsSpaceDebrisCluster", "debris-cluster.glb", 25, False),
    ("WreckedTieWingModel", "tie-wing.glb", 36, True),
    ("WreckedXWingWingModel", "x-wing-wing.glb", 28, True),
    ("WreckedStarshipEngineModel", "starship-engine.glb", 28, False),
]


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def optimize(source_path, target_path, grid, preserve_opposite_normals, texture_size=1024):
    with source_path.open("rb") as source:
        magic, version, _ = struct.unpack("<4sII", source.read(12))
        json_size, chunk_type = struct.unpack("<I4s", source.read(8))
        if (magic, version, chunk_type) != (b"glTF", 2, b"JSON"):
            raise ValueError(f"Not a GLB 2.0 file: {source_path}")
        doc = json.loads(source.read(json_size))
        binary_size, binary_type = struct.unpack("<I4s", source.read(8))
        if binary_type != b"BIN\0":
            raise ValueError("Missing binary chunk")
        binary_offset = source.tell()
        if len(doc.get("meshes", [])) != 1 or len(doc["meshes"][0]["primitives"]) != 1:
            raise ValueError("Expected one static textured mesh")
        if doc.get("animations") or doc.get("skins") or doc.get("extensionsRequired"):
            raise ValueError("Unsupported animated, skinned or compressed source")
        primitive = doc["meshes"][0]["primitives"][0]
        attributes = set(primitive["attributes"])
        if attributes not in ({"POSITION", "NORMAL", "TEXCOORD_0"}, {"POSITION", "NORMAL"}) or primitive.get("mode", 4) != 4:
            raise ValueError("Unexpected geometry attributes or primitive type")

        def accessor(index):
            item = doc["accessors"][index]
            view = doc["bufferViews"][item["bufferView"]]
            components = {"VEC2": 2, "VEC3": 3, "SCALAR": 1}[item["type"]]
            dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[item["componentType"]]
            if view.get("byteStride"):
                raise ValueError("Interleaved source geometry is not supported")
            offset = binary_offset + view.get("byteOffset", 0) + item.get("byteOffset", 0)
            return np.memmap(source_path, mode="r", dtype=dtype, offset=offset, shape=(item["count"], components))

        position = accessor(primitive["attributes"]["POSITION"])
        normal = accessor(primitive["attributes"]["NORMAL"])
        uv = accessor(primitive["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in attributes else np.zeros((len(position), 2), dtype="<f4")
        faces = accessor(primitive["indices"]).reshape(-1, 3)
        if len(position) != len(normal) or len(position) != len(uv):
            raise ValueError("Inconsistent vertex attributes")
        lo, hi = position.min(axis=0), position.max(axis=0)
        extent = hi - lo
        if not np.isfinite(extent).all() or extent.max() <= 0:
            raise ValueError("Empty geometry")

        # A combined key keeps separate texture islands when points share a voxel.
        keys = np.zeros(len(position), dtype=np.uint64)
        for axis in range(3):
            keys |= np.clip((position[:, axis] - lo[axis]) / extent.max() * grid, 0, grid - 1).astype(np.uint64) << (axis * 7)
        for axis in range(2):
            keys |= np.clip(uv[:, axis] * 16, 0, 15).astype(np.uint64) << (21 + axis * 4)
        if preserve_opposite_normals:
            axis = int(np.argmin(extent))
            keys |= (normal[:, axis] > 0).astype(np.uint64) << 29
        _, inverse = np.unique(keys, return_inverse=True)
        del keys
        groups = int(inverse.max()) + 1
        if groups >= 2**21:
            raise ValueError("Too many clusters for triangle deduplication")
        mapped = inverse[faces].astype(np.uint32)
        valid = (mapped[:, 0] != mapped[:, 1]) & (mapped[:, 1] != mapped[:, 2]) & (mapped[:, 2] != mapped[:, 0])
        triangles = mapped[valid]
        del mapped, valid
        canonical = np.sort(triangles, axis=1).astype(np.uint64)
        face_keys = canonical[:, 0] | (canonical[:, 1] << 21) | (canonical[:, 2] << 42)
        _, unique_faces = np.unique(face_keys, return_index=True)
        triangles = triangles[np.sort(unique_faces)]
        del canonical, face_keys, unique_faces
        used = np.unique(triangles)
        remap = np.zeros(groups, dtype=np.uint32)
        remap[used] = np.arange(len(used), dtype=np.uint32)
        triangles = remap[triangles].astype("<u4", copy=False)
        counts = np.bincount(inverse, minlength=groups)[used]

        def average(values):
            out = np.empty((len(used), values.shape[1]), dtype="<f4")
            for axis in range(values.shape[1]):
                out[:, axis] = np.bincount(inverse, weights=values[:, axis], minlength=groups)[used] / counts
            return out

        new_position, new_normal, new_uv = average(position), average(normal), average(uv)
        lengths = np.linalg.norm(new_normal, axis=1)
        new_normal /= np.maximum(lengths[:, None], 1e-8)
        zero_normals = lengths < 1e-8
        new_normal[zero_normals] = [0, 1, 0]

        # Preserve the three original PBR maps. Output remains a normal GLB.
        image_bytes = []
        for index, item in enumerate(doc.get("images", [])):
            view = doc["bufferViews"][item["bufferView"]]
            source.seek(binary_offset + view.get("byteOffset", 0))
            img = Image.open(io.BytesIO(source.read(view["byteLength"]))).convert("RGB")
            maximum = texture_size // 2 if index == 1 else texture_size
            img.thumbnail((maximum, maximum), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            if index == 0:
                img.save(output, format="JPEG", quality=88, optimize=True, subsampling=0)
                mime = "image/jpeg"
            else:
                img.save(output, format="PNG", optimize=True)
                mime = "image/png"
            image_bytes.append((output.getvalue(), mime, img.size))

    blob = bytearray()
    views = []
    def append_view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        result = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if target is not None:
            result["target"] = target
        views.append(result)
        blob.extend(data)
        return len(views) - 1

    pos_view = append_view(new_position.tobytes(), 34962)
    normal_view = append_view(new_normal.tobytes(), 34962)
    uv_view = append_view(new_uv.tobytes(), 34962)
    index_view = append_view(triangles.tobytes(), 34963)
    doc["accessors"] = [
        {"bufferView": pos_view, "componentType": 5126, "count": len(used), "type": "VEC3", "min": new_position.min(axis=0).tolist(), "max": new_position.max(axis=0).tolist()},
        {"bufferView": normal_view, "componentType": 5126, "count": len(used), "type": "VEC3"},
        {"bufferView": uv_view, "componentType": 5126, "count": len(used), "type": "VEC2"},
        {"bufferView": index_view, "componentType": 5125, "count": triangles.size, "type": "SCALAR"},
    ]
    primitive["attributes"] = {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}
    primitive["indices"] = 3
    for image, (data, mime, _) in zip(doc.get("images", []), image_bytes):
        image["bufferView"] = append_view(data)
        image["mimeType"] = mime
        image.pop("uri", None)
    while len(blob) % 4:
        blob.append(0)
    doc["bufferViews"] = views
    doc["buffers"] = [{"byteLength": len(blob)}]
    encoded = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    encoded += b" " * (-len(encoded) % 4)
    total = 12 + 8 + len(encoded) + 8 + len(blob)
    with target_path.open("wb") as target:
        target.write(struct.pack("<4sII", b"glTF", 2, total))
        target.write(struct.pack("<I4s", len(encoded), b"JSON")); target.write(encoded)
        target.write(struct.pack("<I4s", len(blob), b"BIN\0")); target.write(blob)
    return {"source": source_path.name, "sourceBytes": source_path.stat().st_size,
            "sourceSha256": sha256_file(source_path), "output": target_path.name,
            "outputBytes": target_path.stat().st_size, "originalVertices": len(position),
            "originalTriangles": len(faces), "vertices": len(used), "triangles": len(triangles),
            "textures": [list(size) for _, _, size in image_bytes], "grid": grid}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("downloads", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    results = []
    for label, output, grid, split_normals in MODELS:
        source = args.downloads / f"Meshy_AI_{label}_20261229_image-to-3d-texture.glb"
        if not source.is_file():
            raise FileNotFoundError(source)
        target = args.output / output
        print(f"Optimizing {source.name}", flush=True)
        info = optimize(source, target, grid, split_normals)
        results.append(info)
        print(json.dumps(info), flush=True)
    (args.output / "optimization.json").write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
