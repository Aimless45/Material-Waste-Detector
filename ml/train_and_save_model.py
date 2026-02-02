import os
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, mean_squared_error
import joblib

MODEL_FILENAME = "model.pkl"
CSV_FILENAME = "data.csv"

def load_or_generate_data():
    if os.path.exists(CSV_FILENAME):
        print(f"Found {CSV_FILENAME}, using real dataset.")
        df = pd.read_csv(CSV_FILENAME)
        required_cols = {"quantity", "days_used", "waste"}
        if not required_cols.issubset(df.columns):
            raise ValueError(f"CSV must have columns: {required_cols}")
        return df
    else:
        print("No data.csv found. Generating demo dataset...")
        np.random.seed(42)
        N = 1000
        quantity = np.random.randint(50, 2000, size=N)
        days_used = np.random.randint(1, 30, size=N)
        waste = 0.03 * quantity + 1.5 * days_used + np.random.normal(0, 10, size=N)
        return pd.DataFrame({"quantity": quantity, "days_used": days_used, "waste": waste})

def train_and_save():
    df = load_or_generate_data()
    X = df[["quantity", "days_used"]]
    y = df["waste"]

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    pipeline = Pipeline([
        ("scaler", StandardScaler()),
        ("model", RandomForestRegressor(n_estimators=100, random_state=42))
    ])

    print("Training model...")
    pipeline.fit(X_train, y_train)

    preds = pipeline.predict(X_test)
    mae = mean_absolute_error(y_test, preds)
    rmse = np.sqrt(mean_squared_error(y_test, preds))

    print(f"Model trained. MAE={mae:.2f}, RMSE={rmse:.2f}")

    joblib.dump(pipeline, MODEL_FILENAME)
    print(f"✅ Model saved as {MODEL_FILENAME}")

if __name__ == "__main__":
    train_and_save()
