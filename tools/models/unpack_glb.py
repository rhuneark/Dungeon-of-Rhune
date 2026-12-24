"""Rewrite .glb files so Godot can import them: quantized vertex data
(KHR_mesh_quantization) becomes plain floats. Usage: unpack_glb.py in.glb out.glb"""
import json, struct, sys
from array import array

FMT = {5120: ("b", 1, 127.0), 5121: ("B", 1, 255.0), 5122: ("h", 2, 32767.0), 5123: ("H", 2, 65535.0), 5126: ("f", 4, 1.0)}
N = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def unpack(src, dst):
    b = open(src, "rb").read()
    n = struct.unpack_from("<I", b, 12)[0]
    doc = json.loads(b[20:20 + n])
    blob = bytearray(b[28 + n:28 + n + struct.unpack_from("<I", b, 20 + n)[0]])
    todo = set()
    for m in doc.get("meshes", []):
        for p in m["primitives"]:
            for sem, a in p["attributes"].items():
                if sem in ("POSITION", "NORMAL", "TANGENT") or sem.startswith("TEXCOORD"):
                    if doc["accessors"][a]["componentType"] != 5126:
                        todo.add(a)
    for i in sorted(todo):
        a = doc["accessors"][i]
        view = doc["bufferViews"][a["bufferView"]]
        code, size, top = FMT[a["componentType"]]
        k = N[a["type"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = view.get("byteStride", size * k)
        norm = a.get("normalized", False)
        out = array("f")
        for e in range(a["count"]):
            for v in struct.unpack_from("<%d%s" % (k, code), blob, start + e * step):
                out.append(max(-1.0, v / top) if norm else v)
        while len(blob) % 4:
            blob.append(0)
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(out) * 4, "target": 34962})
        blob += out.tobytes()
        a.update(componentType=5126, bufferView=len(doc["bufferViews"]) - 1)
        for key in ("byteOffset", "normalized"):
            a.pop(key, None)
        if "min" in a:
            a["min"] = [min(out[c::k]) for c in range(k)]
            a["max"] = [max(out[c::k]) for c in range(k)]
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = [x for x in doc.get(key, []) if x != "KHR_mesh_quantization"]
        if not doc[key]:
            del doc[key]
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(dst, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(blob)))
        f.write(struct.pack("<I4s", len(j), b"JSON") + j)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + blob)


if __name__ == "__main__":
    unpack(sys.argv[1], sys.argv[2])
