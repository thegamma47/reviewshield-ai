"""Download the public training datasets into data/raw/.  Usage: python data/download.py"""
import hashlib
import io
import urllib.request
import zipfile
from pathlib import Path

RAW = Path(__file__).resolve().parent / "raw"
FAKE_REVIEWS = ("https://osf.io/download/3vds7/",  # Salminen et al., CC BY 4.0
                "ea03422988824bc917b5f7217e3867e27b597c647d5261adfae73cd7a85e1e1a")
OP_SPAM = "https://myleott.com/op_spam_v1.4.zip"  # Ott et al., CC BY-NC-SA 3.0


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "reviewshield-dataset-download"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    csv = RAW / "fake_reviews_dataset.csv"
    if not csv.exists():
        data = fetch(FAKE_REVIEWS[0])
        if hashlib.sha256(data).hexdigest() != FAKE_REVIEWS[1]:
            raise SystemExit("Checksum mismatch for the Fake Reviews Dataset; refusing to use it.")
        csv.write_bytes(data)
    if not (RAW / "op_spam_v1.4").exists():
        with zipfile.ZipFile(io.BytesIO(fetch(OP_SPAM))) as z:
            for m in z.namelist():  # guard against path traversal in the archive
                if m.startswith("/") or ".." in Path(m).parts:
                    raise SystemExit(f"Unsafe path in archive: {m}")
            z.extractall(RAW)
    print("Datasets ready in", RAW)


if __name__ == "__main__":
    main()
