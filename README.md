# AeroTwin-3D

Turbofan Remaining Useful Life (RUL) prediction on NASA C-MAPSS,
with a 3D dashboard, SHAP explanations and sensor fault simulation.

## Test results (RMSE / MAE / NASA total)

Uncapped true RUL:

| Subset | Conditions, faults | LightGBM | LSTM | TCN |
|---|---|---|---|---|
| FD001 | 1, 1 | 16.39 / 11.85 / 446 | 16.11 / 11.50 / 744 | **15.03 / 11.14 / 332** |
| FD002 | 6, 1 | 27.71 / 19.32 / 9794 | **26.31 / 17.79 / 7225** | 27.25 / 17.98 / 10125 |
| FD003 | 1, 2 | 18.26 / 13.66 / 741 | 15.51 / 11.45 / 406 | **14.79 / 11.21 / 383** |
| FD004 | 6, 2 | 27.93 / 20.34 / 5274 | **26.49 / 19.43 / 4949** | 27.87 / 19.92 / 5429 |

True RUL capped at 125:

| Subset | LightGBM | LSTM | TCN |
|---|---|---|---|
| FD002 | 15.90 / 11.83 / 1153 | 14.54 / 10.30 / 1331 | **13.54** / 10.48 / **699** |
| FD003 | 16.78 / 12.10 / 666 | 13.85 / 9.89 / 357 | **13.24 / 9.65 / 342** |
| FD004 | 16.71 / 11.64 / 1537 | **14.73 / 10.74 / 1235** | 15.73 / 11.22 / 1462 |

FD001 linear baseline (uncapped): 19.24 / 15.10 / 672.
Predictions are limited to 125 cycles. The dashboard uses the FD001 LightGBM model.
Compare NASA totals only within a subset.

## RUL ranges (FD001, LightGBM)
Target coverage 80%, reached 75% on test engines (true RUL capped at 125).
Average width: 32 cycles.

## Sensor fault detection (FD001, simulated faults)
False alarms on unmodified test data: 1 of 100 engines.

| Fault (last 30 cycles) | Flagged | Correct sensor |
|---|---|---|
| Bias 1σ | 85.3% | 79.3% |
| Bias 3σ | 100% | 93.4% |
| Bias -3σ | 100% | 93.2% |
| Bias 6σ | 100% | 93.0% |
| Drift 3σ | 100% | 93.4% |
| Noise 3σ | 100% | 93.1% |
| Dropout | 100% | 92.9% |

Percentages cover only engines with no false alarm.

## Run it
Put the C-MAPSS text files in `ml/data/`, then:

    pip install -e "ml[dev]"
    python -m aerotwin.prepare
    python -m aerotwin.train
    python -m aerotwin.train_lstm
    python -m aerotwin.train_tcn
    python -m aerotwin.evaluate
    python -m aerotwin.run_regimes FD002
    python -m uvicorn backend.app.main:app

In a second terminal:

    cd frontend
    npm install
    npm run dev

**Live demo:** https://aerotwin-3d.onrender.com/
(free hosting, so the first load can take about a minute)

![AeroTwin-3D dashboard](docs/dashboard.png)

## Limitations
- The dashboard covers FD001 only.
- Section colouring is an interpretation, not a diagnosis.
- Fault tests change one simulated sensor at a time.
- Each neural model was trained with one random seed.