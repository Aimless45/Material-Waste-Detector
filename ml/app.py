from flask import Flask, request, jsonify
import joblib
import numpy as np

app = Flask(__name__)

print("🔥 Flask app.py loaded")

# Load model (adjust file name if needed)
model = joblib.load("model.pkl")

@app.route('/')
def home():
    return jsonify({"status": "Flask ML service running"})

@app.route('/predict', methods=['POST'])
def predict():
    data = request.get_json(force=True)
    print("Received data:", data)

    # Handle either {"features": [...]} or just [...]
    if isinstance(data, dict) and "features" in data:
        features = data["features"]
    elif isinstance(data, list):
        features = data
    else:
        return jsonify({"error": "Invalid input format"}), 400

    # Convert to NumPy array
    X = [[float(item.get("quantity", 0)), float(item.get("days_used", 0))] for item in features]
    preds = model.predict(X).tolist()

    print("Predictions:", preds)
    return jsonify({"predictions": preds})

if __name__ == "__main__":
    print("✅ Flask starting on port 5001")
    app.run(port=5001, debug=True)
