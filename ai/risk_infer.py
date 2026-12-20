"""Run XGBoost in a separate process from PyTorch's OpenMP runtime."""
import json
import sys

import numpy as np
import xgboost as xgb

from train import FEATURES


def explain(path, values):
    model = xgb.Booster(params={"nthread": 2})
    model.load_model(path)
    row = xgb.DMatrix(
        np.asarray([[values[key] for key in FEATURES]]), feature_names=FEATURES, nthread=2,
    )
    *effects, baseline = model.predict(row, pred_contribs=True)[0].tolist()
    return {
        "probability": float(model.predict(row)[0]),
        "baseline": baseline,
        "contributions": dict(zip(FEATURES, effects)),
        "model": "UCI-863 XGBoost",
    }


if __name__ == "__main__":
    print(json.dumps(explain(sys.argv[1], json.load(sys.stdin))))
