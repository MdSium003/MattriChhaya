"""Train a research-only XGBoost classifier on UCI's recorded risk labels."""
import argparse
import csv
import hashlib
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import xgboost as xgb

FEATURES = ["age", "systolic", "diastolic"]
COLUMNS = ["Age", "SystolicBP", "DiastolicBP"]


def load_examples(path):
    groups = defaultdict(set)
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            age, sys, dia = key = tuple(int(row[name]) for name in COLUMNS)
            if not (12 <= age <= 55 and 60 <= sys <= 260 and 30 <= dia < sys and dia <= 180):
                continue
            label = row["RiskLevel"].strip().lower()
            if label in {"low risk", "mid risk", "high risk"}:
                groups[key].add(int(label == "high risk"))
    # A vital-sign profile occurs in at most one partition. Exclude profiles
    # with contradictory binary labels for this deliberately reduced feature set.
    examples = [(key, next(iter(labels))) for key, labels in sorted(groups.items()) if len(labels) == 1]
    return examples, sum(len(labels) > 1 for labels in groups.values())


def train(csv_path, output):
    examples, conflicts = load_examples(csv_path)
    rng = np.random.default_rng(42)
    train_rows, test_rows = [], []
    for label in (0, 1):
        rows = [values for values, y in examples if y == label]
        if len(rows) < 5:
            raise ValueError("At least five distinct profiles per label are required")
        rows = np.asarray(rows)[rng.permutation(len(rows))].tolist()
        split = max(1, round(len(rows) * 0.2))
        train_rows.extend((values, label) for values in rows[split:])
        test_rows.extend((values, label) for values in rows[:split])

    def matrix(rows):
        values, labels = zip(*rows)
        return xgb.DMatrix(np.asarray(values), label=labels, feature_names=FEATURES, nthread=2)

    train_data, test_data = matrix(train_rows), matrix(test_rows)
    model = xgb.train(
        {"objective": "binary:logistic", "eval_metric": "logloss", "max_depth": 2,
         "eta": 0.1, "seed": 42, "nthread": 2},
        train_data, num_boost_round=40,
    )
    actual = test_data.get_label().astype(bool)
    predicted = model.predict(test_data) >= 0.5
    contributions = model.predict(test_data, pred_contribs=True)
    np.testing.assert_allclose(contributions.sum(axis=1), model.predict(test_data, output_margin=True), atol=1e-5)
    output.mkdir(parents=True, exist_ok=True)
    model.save_model(output / "risk.ubj")
    report = {
        "source": "UCI Maternal Health Risk #863",
        "dataset_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "target": "recorded high risk vs medium/low risk",
        "features": FEATURES,
        "excluded_conflicting_profiles": conflicts,
        "train_profiles": len(train_rows),
        "test_profiles": len(test_rows),
        "held_out": {
            "true_positive": int((predicted & actual).sum()),
            "false_positive": int((predicted & ~actual).sum()),
            "true_negative": int((~predicted & ~actual).sum()),
            "false_negative": int((~predicted & actual).sum()),
        },
    }
    (output / "metrics.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "artifacts")
    args = parser.parse_args()
    train(args.csv, args.output)
