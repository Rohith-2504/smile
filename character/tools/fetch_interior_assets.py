"""Download the CC0 Poly Haven assets used for the photoreal Cafe and Room backdrops (local only, not committed).
python fetch_interior_assets.py OUTDIR"""
import json, os, sys, urllib.error, urllib.request

OUT = sys.argv[1]
UA = {"User-Agent": "smile-garden-build"}
HDRIS = [("comfy_cafe", "8k"), ("lythwood_lounge", "8k")]
MODELS = {  # id: resolution
    "round_wooden_table_01": "2k", "coffee_table_round_01": "2k", "potted_plant_01": "2k", "potted_plant_02": "2k",
    "side_table_01": "2k", "ceramic_vase_01": "2k",
}


def get(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return 0
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    part = dest + ".part"
    # stream to disk and resume an interrupted download (slow links drop out)
    for attempt in range(30):
        have = os.path.getsize(part) if os.path.exists(part) else 0
        headers = dict(UA, Range=f"bytes={have}-") if have else UA
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r, open(part, "ab" if have and r.status == 206 else "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            break
        except (OSError, urllib.error.URLError) as e:
            print("retry", os.path.basename(dest), attempt + 1, e, flush=True)
    else:
        raise SystemExit(f"could not download {url}")
    os.replace(part, dest)
    return os.path.getsize(dest)


def files(asset_id):
    with urllib.request.urlopen(urllib.request.Request(f"https://api.polyhaven.com/files/{asset_id}", headers=UA)) as r:
        return json.load(r)


total = 0
for hid, hres in HDRIS:
    h = files(hid)["hdri"][hres]["hdr"]
    total += get(h["url"], os.path.join(OUT, "hdri", f"{hid}_{hres}.hdr"))
    print("ok", hid, flush=True)
for mid, res in MODELS.items():
    g = files(mid)["gltf"][res]["gltf"]
    base = os.path.join(OUT, mid)
    total += get(g["url"], os.path.join(base, os.path.basename(g["url"])))
    for rel, inc in g.get("include", {}).items():
        dest = os.path.normpath(os.path.join(base, rel))
        if not dest.startswith(os.path.normpath(base)):
            raise SystemExit(f"refusing path outside asset folder: {rel}")
        total += get(inc["url"], dest)
    print("ok", mid, flush=True)
print(f"downloaded {total / 1e6:.1f} MB into {OUT}")
