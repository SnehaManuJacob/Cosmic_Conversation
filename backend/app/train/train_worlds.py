import os, joblib, numpy as np, pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.cluster import KMeans

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = os.path.join(ROOT, "..", "data", "exoplanets", "phl_exoplanet_catalog_2019.csv")
MODELS = os.path.join(ROOT, "models")
os.makedirs(MODELS, exist_ok=True)

def first_col(df, names):
    for a in names:
        if a in df.columns: return df[a]
        for c in df.columns:
            if c.lower()==a.lower(): return df[c]
    return None

df = pd.read_csv(DATA)

r = first_col(df, ["P_RADIUS","p_radius","radius_earth","radius"]).astype(float)
m = first_col(df, ["P_MASS","p_mass","mass_earth","mass"]).astype(float)
t = first_col(df, ["P_TEMP_EQUIL","p_temp_equil","teq","equilibrium_temperature"]).astype(float)
sM = first_col(df, ["S_MASS","s_mass","star_mass","st_mass"])
sR = first_col(df, ["S_RADIUS","s_radius","star_radius","st_rad"])
per= first_col(df, ["P_PERIOD","p_period","orbital_period","period"])

cols = {
  "p_radius": r, "p_mass": m, "p_temp_equil": t,
  "s_mass": sM if sM is not None else pd.Series(np.nan, index=df.index),
  "s_radius": sR if sR is not None else pd.Series(np.nan, index=df.index),
  "p_period": per if per is not None else pd.Series(np.nan, index=df.index),
}
X = pd.DataFrame(cols).apply(pd.to_numeric, errors="coerce").dropna()
if len(X) < 100:
    raise SystemExit("Not enough rows with complete features.")

# crude target proxy: “habitable-ish” if Earth-ish radius and teq 200–350K
y = ((X["p_radius"].between(0.5, 2.5)) & (X["p_temp_equil"].between(200, 350))).astype(int)

X_train, X_test, y_train, y_test = train_test_split(X.values, y.values, test_size=0.2, random_state=42)
scaler = StandardScaler().fit(X_train)
Xtr = scaler.transform(X_train)

clf = LogisticRegression(max_iter=1000, class_weight="balanced")
clf.fit(Xtr, y_train)

# clustering just for an optional “cluster id”
km = KMeans(n_clusters=3, random_state=42)
km.fit(Xtr)

joblib.dump(clf, os.path.join(MODELS, "worlds_model.joblib"))
joblib.dump(scaler, os.path.join(MODELS, "worlds_scaler.joblib"))
joblib.dump(km, os.path.join(MODELS, "worlds_kmeans.joblib"))

print("worlds_* models saved to", MODELS)
