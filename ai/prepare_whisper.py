"""Convert the pinned Mozilla Whisper checkpoint without loading it into RAM.

Tensor mapping and binary layout follow whisper.cpp's MIT-licensed converter:
https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/models/convert-h5-to-ggml.py
"""
import json
import struct
from collections import defaultdict

import numpy as np
from safetensors import safe_open

RENAME = {
    "self_attn.k_proj": "attn.key",
    "self_attn.q_proj": "attn.query",
    "self_attn.v_proj": "attn.value",
    "self_attn.out_proj": "attn.out",
    "self_attn_layer_norm": "attn_ln",
    "encoder_attn.k_proj": "cross_attn.key",
    "encoder_attn.q_proj": "cross_attn.query",
    "encoder_attn.v_proj": "cross_attn.value",
    "encoder_attn.out_proj": "cross_attn.out",
    "encoder_attn_layer_norm": "cross_attn_ln",
    "fc1": "mlp.0",
    "fc2": "mlp.2",
    "final_layer_norm": "mlp_ln",
}
TOP_LEVEL = {
    "encoder.layer_norm": "encoder.ln_post",
    "decoder.layer_norm": "decoder.ln",
    "encoder.embed_positions": "encoder.positional_embedding",
    "decoder.embed_positions": "decoder.positional_embedding",
    "decoder.embed_tokens": "decoder.token_embedding",
}


def tensor_name(source):
    section, path = source.removeprefix("model.").split(".", 1)
    if path.startswith("layers."):
        _, index, layer = path.split(".", 2)
        operation, parameter = layer.rsplit(".", 1)
        return f"{section}.blocks.{index}.{RENAME[operation]}.{parameter}"
    layer, parameter = f"{section}.{path}".rsplit(".", 1)
    if path == "embed_positions.weight":
        return TOP_LEVEL[layer]
    return f"{TOP_LEVEL.get(layer, layer)}.{parameter}"


def token_bytes():
    visible = set(range(33, 127)) | set(range(161, 173)) | set(range(174, 256))
    extra = iter(range(256, 512))
    return {chr(byte if byte in visible else next(extra)): byte for byte in range(256)}


def integer(output, *values):
    output.write(struct.pack(f"<{len(values)}i", *values))


def convert(snapshot, mel_path, target):
    config = json.loads((snapshot / "config.json").read_text())
    vocab = json.loads((snapshot / "vocab.json").read_text())
    index = json.loads((snapshot / "model.safetensors.index.json").read_text())["weight_map"]
    by_shard = defaultdict(list)
    for name, filename in index.items():
        if name != "proj_out.weight":
            by_shard[filename].append(name)

    decode = token_bytes()
    with np.load(mel_path) as filters, target.open("wb") as output:
        mel = filters[f"mel_{config['num_mel_bins']}"]
        integer(output, 0x67676D6C, config["vocab_size"], config["max_source_positions"],
                config["d_model"], config["encoder_attention_heads"], config["encoder_layers"],
                config.get("max_length") or config["max_target_positions"], config["d_model"], config["decoder_attention_heads"],
                config["decoder_layers"], config["num_mel_bins"], 1)
        integer(output, *mel.shape)
        mel.astype("<f4").tofile(output)
        integer(output, len(vocab))
        for token in sorted(vocab, key=vocab.get):
            encoded = bytes(decode[char] for char in token)
            integer(output, len(encoded))
            output.write(encoded)

        for filename, names in by_shard.items():
            with safe_open(snapshot / filename, framework="np") as shard:
                for source in names:
                    name = tensor_name(source)
                    values = shard.get_tensor(source).squeeze()
                    conv_bias = name in ("encoder.conv1.bias", "encoder.conv2.bias")
                    if conv_bias:
                        values = values.reshape(-1, 1)
                    f16 = values.ndim >= 2 and not conv_bias and not name.endswith(".positional_embedding")
                    encoded = name.encode()
                    integer(output, values.ndim, len(encoded), int(f16), *reversed(values.shape))
                    output.write(encoded)
                    values.astype("<f2" if f16 else "<f4").tofile(output)
