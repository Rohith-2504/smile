"""Download the CC0 Poly Haven assets used for the photoreal garden backdrop (local only, not committed).
python fetch_garden_assets.py OUTDIR"""
import json, os, sys, urllib.error, urllib.request

OUT = sys.argv[1]
UA = {"User-Agent": "smile-garden-build"}
HDRI = ("suburban_garden", "4k")
MODELS = {  # id: resolution
    "leafy_grass": "2k", "stone_pathway": "2k", "painted_wooden_bench": "2k", "island_tree_02": "1k",
    "shrub_02": "2k", "shrub_04": "2k", "fern_02": "2k", "grass_medium_01": "1k", "grass_medium_02": "2k",
    "grass_bermuda_01": "2k", "flower_gazania": "1k", "dandelion_01": "1k", "celandine_01": "2k", "periwinkle_plant": "1k",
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
hid, hres = HDRI
h = files(hid)["hdri"][hres]["hdr"]
total += get(h["url"], os.path.join(OUT, "hdri", f"{hid}_{hres}.hdr"))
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
