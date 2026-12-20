# AI evaluation for Demo Day

The existing local AI pipeline was evaluated on 48 synthetic Bangla, Banglish and English messages. The labels cover all 12 signs, negation, hypothetical wording and third-person reports. Precision and recall are micro-averaged across sign labels. Agreement is the intersection of the two readers' predictions.

| Reader | Precision | Recall | True / false positives | Missed signs |
| --- | ---: | ---: | ---: | ---: |
| Rules alone | 88.9% | 100.0% | 24 / 3 | 0 |
| Qwen alone | 48.6% | 70.8% | 17 / 18 | 7 |
| Rules and Qwen agree | 89.5% | 70.8% | 17 / 2 | 7 |

Whisper-BN Q5_0 word error rate was **20.5%** (9 word edits over 44 reference words) on 12 synthetic audio clips. The clips were generated with Apple's Bangla Piya voice from the flagged fixture rows. This small synthetic benchmark measures prototype behavior. The results do not estimate clinical accuracy or performance on actual calls. Use the figures together with the sample sizes in the deck.

The [labeled fixture](../web/tests/fixtures/bangla-reports.json) and [evaluation script](../web/scripts/evaluate-ai.mjs) are reproducible. Run the launcher, then:

```sh
EVAL_AI_URL=http://127.0.0.1:5173 node web/scripts/evaluate-ai.mjs
```

For WER, set `EVAL_AUDIO_DIR` to a folder containing 16 kHz mono WAV files named for the fixture IDs `bn-01.wav` through `bn-12.wav`. The script reports all transcripts returned by the service, including review responses, against the same references.
