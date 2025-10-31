import os, joblib, numpy as np, pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = os.path.join(ROOT, "..", "data", "gw_events", "events.csv")
MODELS = os.path.join(ROOT, "models")
os.makedirs(MODELS, exist_ok=True)

def first(df, names):
    for a in names:
        if a in df.columns:
            return df[a]
        for c in df.columns:
            if c.lower() == a.lower():
                return df[c]
    return None

df = pd.read_csv(DATA)

chirp = first(df, ["chirp_mass_source","chirp_mass","m_chirp"])
snr   = first(df, ["network_matched_filter_snr","snr","network_snr"])
z     = first(df, ["redshift","z"])
mtot  = first(df, ["total_mass_source","total_mass","m_total"])
dist  = first(df, ["luminosity_distance","dl","distance"])
chi   = first(df, ["chi_eff","chi","spin"])          # new
pastro= first(df, ["p_astro","pastro","pastro_prob"])# new

# ---- Construct full feature set ----
features = pd.DataFrame({
    "chirp_mass": pd.to_numeric(chirp, errors="coerce"),
    "snr": pd.to_numeric(snr, errors="coerce")
})

# mass ratio (q)
if mtot is not None and chirp is not None:
    mt = pd.to_numeric(mtot, errors="coerce")
    mc = pd.to_numeric(chirp, errors="coerce")
    q_syn = np.clip((mc / (mt / 2 + 1e-6)) ** (5/3), 0.1, 1.0)
    features["mass_ratio"] = q_syn
else:
    features["mass_ratio"] = 0.8

# add extra features (with fallbacks)
features["chi_eff"] = pd.to_numeric(chi, errors="coerce").fillna(0.0)
features["p_astro"] = pd.to_numeric(pastro, errors="coerce").fillna(0.9)
# you can include redshift if not using it as target for regressor:
features["redshift"] = pd.to_numeric(z, errors="coerce").fillna(0.2)

# ---- Define classification + regression targets ----
targets_cls = (pd.to_numeric(snr, errors="coerce") > 12).astype(int)
targets_reg = pd.to_numeric(dist, errors="coerce") if dist is not None else None

data = features.dropna()
y_cls = targets_cls.loc[data.index].fillna(0).astype(int).values
X = data.values

FEATURE_NAMES = list(data.columns)  # keep order

# ---- Train-test split ----
Xtr, Xte, ytr, yte = train_test_split(X, y_cls, test_size=0.2, random_state=42)
scaler = StandardScaler().fit(Xtr)
Xtr_s = scaler.transform(Xtr)

# ensure feature names are saved in scaler
setattr(scaler, "feature_names_in_", np.array(FEATURE_NAMES, dtype=object))

# ---- Classifier ----
clf = RandomForestClassifier(
    n_estimators=300,
    random_state=42,
    class_weight="balanced"
)
clf.fit(Xtr_s, ytr)

joblib.dump(clf, os.path.join(MODELS, "waves_classifier.joblib"))
joblib.dump(scaler, os.path.join(MODELS, "waves_scaler.joblib"))

# ---- Optional Regressor ----
if targets_reg is not None and targets_reg.notna().sum() > 100:
    y_reg = targets_reg.loc[data.index].values
    mask = ~np.isnan(y_reg)
    Xr = X[mask]
    yr = y_reg[mask]
    Xr_tr, Xr_te, yr_tr, yr_te = train_test_split(Xr, yr, test_size=0.2, random_state=42)
    Xr_tr_s = scaler.transform(Xr_tr)
    reg = RandomForestRegressor(n_estimators=400, random_state=42)
    reg.fit(Xr_tr_s, yr_tr)
    joblib.dump(reg, os.path.join(MODELS, "waves_regressor.joblib"))
    print("Saved waves_regressor.joblib")
else:
    print("No distance column; skipping regressor")

print("Trained on features:", FEATURE_NAMES)
print("waves_* models saved to", MODELS)

