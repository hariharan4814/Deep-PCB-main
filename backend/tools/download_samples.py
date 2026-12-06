"""Fetch three small original DeepPCB test pairs, annotations and license; never the dataset."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
COMMIT = "08e98c4db5922613fb97176eb3d6497d48260cb1"
BASE = f"https://raw.githubusercontent.com/tangsanli5201/DeepPCB/{COMMIT}/"


def main():
    destination = ROOT / "samples"
    destination.mkdir(exist_ok=True)
    manifest = {"repository": "https://github.com/tangsanli5201/DeepPCB", "commit": COMMIT,
                "purpose": "integration smoke samples, not dataset-level evaluation", "files": []}
    paths = ["LICENSE", "PCBData/test.txt"]
    for number in [20085291, 20085292, 20085293]:
        paths += [f"PCBData/group20085/20085/{number}_test.jpg", f"PCBData/group20085/20085/{number}_temp.jpg",
                  f"PCBData/group20085/20085_not/{number}.txt"]
    for path in paths:
        name = "DeepPCB-LICENSE" if path == "LICENSE" else "source-test-split.txt" if path == "PCBData/test.txt" else Path(path).name
        target = destination / name
        if not target.exists():
            with urlopen(BASE + path, timeout=45) as response:
                target.write_bytes(response.read())
        data = target.read_bytes()
        manifest["files"].append({"file": name, "source": BASE + path, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        print(name, len(data))
    (destination / "sources.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
