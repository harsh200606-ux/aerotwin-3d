"""Run from the repo root: python -m aerotwin.train_tcn"""
import pandas as pd
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .metrics import rmse
from .sequences import make_windows
from .train import report


class CausalBlock(nn.Module):
    def __init__(self, inputs, outputs, dilation):
        super().__init__()
        self.pad = 2 * dilation  # pad the past only (kernel size 3)
        self.conv = nn.Conv1d(inputs, outputs, 3, dilation=dilation)
        self.drop = nn.Dropout(0.2)
        self.skip = nn.Conv1d(inputs, outputs, 1) if inputs != outputs else nn.Identity()

    def forward(self, x):
        out = self.conv(nn.functional.pad(x, (self.pad, 0)))
        return self.drop(torch.relu(out)) + self.skip(x)


class TCNModel(nn.Module):
    def __init__(self, n_features):
        super().__init__()
        self.blocks = nn.Sequential(
            CausalBlock(n_features, 64, 1), CausalBlock(64, 64, 2),
            CausalBlock(64, 64, 4), CausalBlock(64, 64, 8))
        self.head = nn.Linear(64, 1)

    def forward(self, x):
        out = self.blocks(x.transpose(1, 2))
        return self.head(out[:, :, -1]).squeeze(-1)


def main():
    torch.manual_seed(42)
    tr = pd.read_csv("ml/artifacts/train.csv")
    val = pd.read_csv("ml/artifacts/val.csv")
    X_tr = torch.from_numpy(make_windows(tr))
    X_val = torch.from_numpy(make_windows(val))
    y_tr = torch.tensor(tr.rul.values / 125, dtype=torch.float32)

    loader = DataLoader(TensorDataset(X_tr, y_tr), batch_size=256, shuffle=True)
    model = TCNModel(X_tr.shape[2])
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.MSELoss()
    best, best_pred, waited = float("inf"), None, 0

    for epoch in range(1, 61):
        model.train()
        for xb, yb in loader:
            opt.zero_grad()
            loss_fn(model(xb), yb).backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()

        model.eval()
        with torch.no_grad():
            pred = model(X_val).numpy() * 125
        score = rmse(val.rul, pred.clip(0, 125))
        print(f"epoch {epoch:2d}  val RMSE {score:.2f}")

        if score < best:
            best, best_pred, waited = score, pred, 0
            torch.save(model.state_dict(), "ml/artifacts/tcn.pt")
        else:
            waited += 1
            if waited == 8:
                break

    report("tcn", val.rul, best_pred)


if __name__ == "__main__":
    main()