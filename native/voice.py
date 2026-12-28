"""Speaks lines with Kokoro, on this Mac, and says when each word starts. Reads {model, voices, who, speed, lines: [{words, out}]} from stdin, prints [{seconds, times}]."""
import json
import sys

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx.tokenizer import Tokenizer

RATE, job = 24000, json.load(sys.stdin)
model = ort.InferenceSession(job["model"], providers=["CPUExecutionProvider"])
style, tok, lang = np.load(job["voices"])[job["who"]], Tokenizer(), "en-gb" if job["who"].startswith("b") else "en-us"
space, out = tok.vocab[" "], []
for line in job["lines"]:
    words = line["words"].split(" ")
    ids = tok.tokenize(tok.phonemize(line["words"], lang))[:508]
    sound, took = model.run(None, {"input_ids": np.array([[0, *ids, 0]], dtype=np.int64), "style": style[min(len(ids), len(style)) - 1].reshape(1, 256).astype(np.float32), "speed": np.array([job["speed"]], dtype=np.float32)})
    sound, took = sound.ravel(), took.ravel().astype(float)
    # The model counts in its own steps; scaled to the sound it really made.
    ends = np.cumsum(took) * (len(sound) / RATE) / took.sum()
    begin, stop = max(0.0, ends[0] - 0.04), min(len(sound) / RATE, ends[-2] + 0.12)
    starts = [ends[i] for i in range(len(ids)) if i == 0 or ids[i - 1] == space]
    if len(starts) != len(words):
        # Some words are spoken as one, or a number as several. Shared out by how long each word is alone.
        size = np.array([max(1, len(tok.phonemize(w, lang))) + 1 for w in words], dtype=float)
        at = np.concatenate([[0], np.cumsum(size)[:-1]]) / size.sum()
        starts = [ends[min(len(ids) - 1, int(round(k * len(ids))))] for k in at]
    piece = sound[int(begin * RATE):int(stop * RATE)]
    sf.write(line["out"], piece / max(1e-6, float(np.abs(piece).max())) * 0.85, RATE)
    out.append({"seconds": round(len(piece) / RATE, 3), "times": [round(max(0.0, s - begin), 3) for s in starts]})
print(json.dumps(out))
