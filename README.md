# AeroTwin-3D

Turbofan Remaining Useful Life (RUL) prediction on NASA C-MAPSS FD001,
with a 3D dashboard, SHAP explanations and sensor fault simulation.

## Test results (FD001, 100 engines)
| Model | MAE | RMSE | NASA total |
|---|---|---|---|
| TCN | 11.14 | 15.03 | 331.93 |
| LSTM | 11.50 | 16.11 | 744.18 |
| LightGBM | 11.85 | 16.39 | 446.30 |
| Linear | 15.10 | 19.24 | 671.90 |

The dashboard uses LightGBM.

## Test results (FD002, six operating conditions)
| Model | MAE | RMSE | NASA total |
|---|---|---|---|
| TCN (uncapped) | 17.98 | 27.25 | 10124.69 |
| LSTM (uncapped) | 17.79 | 26.31 | 7225.03 |
| LightGBM (uncapped) | 19.32 | 27.71 | 9793.75 |
| TCN (capped at 125) | 10.48 | 13.54 | 699.09 |
| LSTM (capped at 125) | 10.30 | 14.54 | 1331.43 |
| LightGBM (capped at 125) | 11.83 | 15.90 | 1152.98 |

FD001 results above are uncapped. The dashboard uses the FD001 model.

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

Predictions are limited to 125 cycles. The dashboard uses the FD001 LightGBM model.
NASA totals depend on the number of test engines, so compare them within a subset only.

- RUL ranges (FD001, LightGBM) target 80% coverage and reached 75% on the test
  engines (true RUL capped at 125), with an average width of 32 cycles.

## Run it
Put the FD001 text files in `ml/data/`, then:

    pip install -e "ml[dev]" fastapi uvicorn lightgbm torch
    python -m aerotwin.prepare
    python -m aerotwin.train
    python -m aerotwin.train_lstm
    python -m aerotwin.train_tcn
    python -m aerotwin.evaluate
    python -m uvicorn backend.app.main:app

In a second terminal:

    cd frontend
    npm install
    npm run dev

## Limitations
- FD001 only.
- Section colouring is an interpretation, not a diagnosis.
- The fault checker has only been spot-checked.