#!/usr/bin/env python3
"""Builds the two small models the product scanner uses (src/services/codeReader/*.onnx).

Source: PaddleOCR PP-OCRv6 tiny, Apache-2.0, from huggingface.co/PaddlePaddle at the pinned commits.
  find-text.onnx  the text finder, unchanged
  read-text.onnx  the text reader, keeping only the characters a product code line can hold, so it is
                  smaller, faster and can't answer in another alphabet

Run:  pip install onnx pyyaml && python3 scripts/models/build_code_reader.py
Then paste the printed character list into CHARS in src/utils/writtenCode.ts if it changed.
"""
import json
import pathlib
import string
import urllib.request

import onnx
import yaml
from onnx import numpy_helper

HUB = "https://huggingface.co/PaddlePaddle"
FINDER = f"{HUB}/PP-OCRv6_tiny_det_onnx/resolve/2ba1506c0380b8f0b03dd142459aac66d4421f6c"
READER = f"{HUB}/PP-OCRv6_tiny_rec_onnx/resolve/2612ab37152ae0a677521bae4e1e3d4fb4cf7c30"
OUT = pathlib.Path(__file__).resolve().parents[2] / "src/services/codeReader"
KEEP = string.digits + string.ascii_uppercase + string.ascii_lowercase + ".,-/|!$+?:*×·&()#='"


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url) as response:
        return response.read()


(OUT / "find-text.onnx").write_bytes(fetch(f"{FINDER}/inference.onnx"))

names = yaml.safe_load(fetch(f"{READER}/inference.yml"))["PostProcess"]["character_dict"]
classes = ["", *names, " "]  # class 0 is "nothing here"
kept = [c for c in KEEP if c in classes] + [" "]
rows = [0, *(classes.index(c) for c in kept)]

model = onnx.load_from_string(fetch(f"{READER}/inference.onnx"))
for tensor in model.graph.initializer:
    if tensor.name in ("linear_1.w_0", "linear_1.b_0"):
        tensor.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(tensor)[..., rows].copy(), tensor.name))
model.graph.output[0].type.tensor_type.shape.dim[2].dim_value = len(rows)
del model.graph.value_info[:]
onnx.checker.check_model(model)
onnx.save(model, OUT / "read-text.onnx")
print("CHARS =", json.dumps("".join(kept), ensure_ascii=False))
