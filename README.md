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