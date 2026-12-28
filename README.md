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