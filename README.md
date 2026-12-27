# ReviewShield AI

Explainable detection of fake, computer-generated, deceptive, promotional, duplicate and low-content
customer reviews. It uses trained machine-learning models (no paid AI APIs) and gives probability-based
results with evidence for each one.

**Live demo:** https://reviewshield-ai-18rr.vercel.app

![Results for a file of 67 reviews](reports/screenshot.png)

To try it, open [Single review](https://reviewshield-ai-18rr.vercel.app/analyze), pick an example and select
**Analyze**.

> ReviewShield produces **estimates from writing patterns, not proof**. Use it to decide which reviews a
> human should look at, not to delete reviews automatically.

## What it does

| Feature | How |
|---|---|
| Single review analysis | Prediction, fake / genuine probability, 0–100 risk score, confidence band, reasons, highlighted phrases |
| Bulk analysis | CSV, XLSX, JSON, TXT (≤ 5 MB, ≤ 5,000 reviews). Filter, sort, search, per-row explanations, CSV export |
| Duplicate detection | Character 3–5-gram TF-IDF cosine within each upload: exact (≥ 99.9%), near (≥ 85%), similar (≥ 70%) |
| Explainable AI | Exact per-feature contributions of the linear model (coefficient × value, which matches linear SHAP) |
| Review comparison | Word and character cosine, Jaccard, common phrases, differing words, shared promo indicators, style profile |
| Analytics | Label mix, flagged-vs-genuine trend, risk distribution, top spam phrases, date filtering (opt-in history) |
| Model transparency | Datasets, licences, test metrics, confusion matrix, ROC / PR curves, thresholds, limitations |

## Architecture

```
frontend/  Next.js 16 · TypeScript · Tailwind 4 · shadcn/ui (Base UI) · Recharts · Lucide
   │  fetch (NEXT_PUBLIC_API_URL)
backend/   FastAPI · Pydantic · SQLAlchemy (SQLite → Postgres via DATABASE_URL)
   app/main.py      endpoints, validation, rate limiting (60 req/min/IP)
   app/files.py     upload parsing: files are only read as data and never executed
   app/db.py        opt-in result storage and analytics aggregation
   ml/features.py   20 human-readable style signals + promo / low-content rules
   ml/train.py      data loading, model comparison, evaluation, report
   ml/detector.py   inference, labels, risk score, exact explanations, highlights
   ml/similarity.py duplicate detection and comparison
   models/          generated.joblib, deceptive.joblib, metrics.json (written by training)
data/      download.py, samples/
reports/   model_evaluation.md (written by training)
```

### Models

Two classifiers are trained, because the two public datasets label different things:

| Model | Dataset | Licence | Labels |
|---|---|---|---|
| **generated** (main) | [Fake Reviews Dataset](https://osf.io/tyue9/), Salminen et al. 2022. 40k Amazon reviews | CC BY 4.0 | original vs computer-generated |
| **deceptive** (secondary) | [Deceptive Opinion Spam v1.4](https://myleott.com/op_spam/), Ott et al. 2011/2013. 1,600 hotel reviews | CC BY-NC-SA 3.0 (**non-commercial**) | truthful vs paid deceptive |

Features: word 1–2-gram TF-IDF plus 20 standardised style signals (length, vocabulary variety, repetition,
repeated sentence openings, superlatives, positive / negative word share, first-person pronouns,
punctuation, caps, links, promotional phrases).

Candidates compared: TF-IDF + Logistic Regression, TF-IDF + calibrated Linear SVM, Random Forest and
Gradient Boosting (the last two on a 300-d SVD projection). Selection uses a validation split, and the
test split is scored once. The best **linear** model is deployed so that every explanation is exact.
Transformer models were not used, to keep the backend CPU-only and free to host.

Leakage controls:
- Exact duplicate texts are removed before splitting.
- Splits are stratified by label × product category.
- The deceptive corpus uses its published folds (1–3 train, 4 validation, 5 test).
- All feature fitting happens on the training split only.

### Results (held-out test sets, from `python -m ml.train`)

| Task | Deployed | Precision | Recall | F1 | ROC-AUC | False-positive rate |
|---|---|---|---|---|---|---|
| generated | Logistic Regression | 0.949 | 0.945 | 0.947 | 0.988 | 5.1% |
| deceptive | Logistic Regression | 0.926 | 0.544 | 0.685 | 0.917 | 4.4% |

These are measured at each model's alert threshold, which is the lowest threshold that keeps validation
false positives ≤ 5%. The deceptive model trades recall for fewer false accusations. The full comparison
table, confusion matrices and curves are in [`reports/model_evaluation.md`](reports/model_evaluation.md)
and on the in-app Model page. Retraining regenerates both.

### Labels and risk score

```
risk = 100 × max( P(generated), 0.7 × P(deceptive), promo rule score, duplicate similarity if ≥ 0.85 )
       (model terms are omitted for low-content text)
```

The first matching rule wins:
1. **Duplicate**: ≥ 85% similar to another review in the batch.
2. **Promotional spam**: promo rule score ≥ 0.5.
3. **Irrelevant**: fewer than 3 real words.
4. **Bot-generated**: P(generated) ≥ its alert threshold.
5. **Fake**: P(deceptive) ≥ its alert threshold.
6. **Suspicious**: risk ≥ 50.
7. **Genuine**: none of the above.

*Confidence* is how far the main probability is from 50/50. It is not accuracy.

### Known limitations

- The generated-text model learned 2021-era (GPT-2) generated text, so modern LLM-written reviews may
  be missed. Short reviews lean toward "generated" because length is its strongest style feature.
- Generated reviews in that dataset are often truncated and lack spaces after punctuation. The tokenizer
  ignores punctuation, but some reliance on dataset artifacts cannot be ruled out.
- The deceptive model is hotel-only and is down-weighted elsewhere.
- Promotional, duplicate and irrelevant labels are rule-based and have no labelled evaluation.
- English only. Training data is balanced 50/50 while real platforms have far fewer fakes, so the share
  of flagged reviews that are truly fake will be lower than the test precision.

## Running locally

Requirements: Python 3.11+ and Node 20+.

```powershell
# backend
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
copy .env.example .env            # optional
uvicorn app.main:app --reload --port 8000
```

```powershell
# frontend (second terminal)
cd frontend
npm install
copy .env.example .env.local      # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                       # http://localhost:3000
```

Trained models ship in `backend/models/`. To retrain from scratch (about 2–5 minutes on a laptop CPU):

```powershell
python data/download.py           # fetches both datasets (checksum-verified)
cd backend
python -m ml.train                # writes models/ and reports/model_evaluation.md
```

Tests (14 API and ML tests, covering uploads in every format, validation, rate limiting, storage opt-in,
and an exactness check of the explanations):

```powershell
cd backend
python -m pytest -q
```

Sample files in every supported format are in `data/samples/` and are also downloadable from the Bulk page.

## API

| Method | Path | Body | Purpose |
|---|---|---|---|
| GET | `/api/health` | | Status and model version |
| POST | `/api/analyze` | `{text, store?}` | Analyze one review (≤ 5,000 chars) |
| POST | `/api/bulk` | multipart `file`, `text_column?`, `store?` | Analyze a file |
| POST | `/api/compare` | `{texts: [2..5]}` | Compare reviews |
| GET | `/api/model` | | Model card and metrics |
| GET | `/api/analytics` | `?start&end` (ISO dates) | Aggregates over saved analyses |
| DELETE | `/api/history` | | Delete all saved analyses |

Interactive docs are at `http://localhost:8000/docs`.

## Security and privacy

- Nothing is stored unless the user enables **Settings → Save analyzed reviews**. When on, review text and
  results go to the configured database, and they can be deleted from Settings.
- Uploads:
  - Extension allow-list, 5 MB cap read in bounded form, and a 5,000-row cap.
  - XLSX signature check; XML parsing is hardened by `defusedxml`.
  - Parse errors are reported without stack traces.
  - Uploaded content is never evaluated or executed.
- Inputs are validated with Pydantic (length limits, empty text rejected, NUL bytes stripped).
- Rate limiting is per IP. It is in-memory, so use a shared store such as Redis behind several workers.
- CSV export prefixes cells starting with `= + - @` to prevent spreadsheet formula injection.
- CORS is restricted to `CORS_ORIGINS`. The default allows `http://localhost:3000` and the live demo.

## Deployment

The live demo is two Vercel projects from this repository: the frontend at
https://reviewshield-ai-18rr.vercel.app and the API at https://reviewshield-ai-nu.vercel.app.

If the app shows "Cannot reach the ReviewShield API" while the API's `/api/health` works, the API is not
allowing the frontend's address. Add it to `CORS_ORIGINS` (with `https://`, without a trailing `/`) or to
`DEFAULT_CORS_ORIGINS` in `backend/app/config.py`, then redeploy the backend.

**Backend: Vercel (Python)**
Deploy `backend/` as its own Vercel project: `vercel deploy --prod` from `backend/`. `index.py` exposes the
FastAPI app. Set `CORS_ORIGINS` to the frontend URL. On Vercel, SQLite lives in per-instance `/tmp`, so saved
history is temporary. Use `DATABASE_URL` with Postgres for durable history.

**Backend: Hugging Face Spaces (Docker) or any container host**
1. Create a Space with the *Docker* SDK and push the contents of `backend/` to it, including `models/`.
2. The `Dockerfile` serves on port 7860 as a non-root user.
3. Set the `CORS_ORIGINS` secret to your frontend URL.
4. For persistent history, set `DATABASE_URL` to a Postgres URL and add `psycopg[binary]` to
   `requirements.txt`. The default SQLite file in `/tmp` is lost on restart.

**Frontend: Vercel**
1. Import the repo and set the root directory to `frontend/`.
2. Set `NEXT_PUBLIC_API_URL` to the backend URL.
3. Deploy. All pages are static and call the API from the browser.

## Licences

- The code in this repository can be licensed as you choose.
- The Fake Reviews Dataset is CC BY 4.0 (attribution: Salminen et al. (2022), *Creating and detecting
  fake reviews of online products*, Journal of Retailing and Consumer Services; data at https://osf.io/tyue9/).
- The Deceptive Opinion Spam corpus is CC BY-NC-SA 3.0 (Ott et al., ACL 2011 / NAACL 2013).
  **The shipped `deceptive.joblib` model is derived from it, so check non-commercial terms before
  commercial use.** A commercial deployment would need to remove that model, which takes a small
  change in `ml/detector.py` and `ml/train.py`.
