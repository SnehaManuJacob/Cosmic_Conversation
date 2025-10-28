import os, re, joblib, numpy as np, pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestRegressor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = os.path.join(ROOT, "..", "data", "stars", "stars.csv")
MODELS = os.path.join(ROOT, "models")
os.makedirs(MODELS, exist_ok=True)

def normalize(name: str) -> str:
    """
    Lowercase, remove all non-alphanumeric characters so:
      'Temperature (K)'          -> 'temperaturek'
      'Radius(R/Ro)'             -> 'radiusrro'
      'Absolute magnitude(Mv)'   -> 'absolutemagnitudemv'
      'Luminosity(L/Lo)'         -> 'luminosityllo'
    """
    return re.sub(r"[^a-z0-9]+", "", name.lower())

def find_col(df: pd.DataFrame, alias_list):
    # build normalized map once
    norm_map = {normalize(c): c for c in df.columns}
    for a in alias_list:
        a_norm = normalize(a)
        # exact normalized match
        if a_norm in norm_map:
            return pd.to_numeric(df[norm_map[a_norm]], errors="coerce")
        # fallback: substring find on normalized names
        for k, orig in norm_map.items():
            if a_norm in k:
                return pd.to_numeric(df[orig], errors="coerce")
    return None

# --- load data
df = pd.read_csv(DATA, encoding="utf-8", engine="python")

# --- map columns using normalized aliases
temp = find_col(df, ["Temperature (K)", "temperature", "teff", "temp_k"])
rad  = find_col(df, ["Radius(R/Ro)", "radius", "rad_rsun", "r"])
mag  = find_col(df, ["Absolute magnitude(Mv)", "absolute_magnitude", "abs_mag", "magnitude"])
lum  = find_col(df, ["Luminosity(L/Lo)", "luminosity", "l_lsun"])

# --- build feature matrix
# we'll use [temperature, radius, magnitude] as inputs; magnitude can be NaN and filled later
X = pd.DataFrame({
    "temperature": temp,
    "radius": rad,
    "magnitude": mag
})

# Require at least temperature & radius
X = X.dropna(subset=["temperature", "radius"])
if X.empty:
    raise SystemExit(
        "No rows after mapping temperature/radius. "
        "Check that your CSV is at data/stars/stars.csv and headers match."
    )

# --- build target y: prefer provided Luminosity, else physics
T_SUN = 5778.0
if lum is not None:
    y_raw = lum.loc[X.index]
    # we need L>0 for log10
    mask = y_raw > 0
    X = X.loc[mask]
    y = np.log10(y_raw.loc[mask].values)
else:
    y = np.log10((X["radius"].values ** 2) * ((X["temperature"].values / T_SUN) ** 4))

# --- fill missing magnitude with 0 (or median) to avoid dropping rows
if X["magnitude"].isna().any():
    X["magnitude"] = X["magnitude"].fillna(0.0)

# --- simple train/split with guard for tiny datasets
if len(X) < 10:
    # too small for a proper split: use all data to fit a model
    scaler = StandardScaler().fit(X.values)
    Xs = scaler.transform(X.values)
    reg = RandomForestRegressor(n_estimators=300, random_state=42)
    reg.fit(Xs, y)
else:
    X_train, X_test, y_train, y_test = train_test_split(
        X.values, y, test_size=0.2, random_state=42
    )
    scaler = StandardScaler().fit(X_train)
    Xs = scaler.transform(X_train)
    reg = RandomForestRegressor(n_estimators=400, random_state=42)
    reg.fit(Xs, y_train)

# --- save artifacts
joblib.dump(reg, os.path.join(MODELS, "stars_model.joblib"))
joblib.dump(scaler, os.path.join(MODELS, "stars_scaler.joblib"))
print("stars_* models saved to", MODELS)
