import requests

url = "http://127.0.0.1:5001/predict"  # must match app.py port
data = {"features": [{"quantity": 1000, "days_used": 5}]}

response = requests.post(url, json=data)
try:
    print(response.json())
except Exception:
    print("Response was not JSON. Raw response:")
    print(response.text)
