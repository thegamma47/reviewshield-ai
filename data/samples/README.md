# Sample files

`sample_reviews.{csv,xlsx,json,txt}` contain the same 67 reviews in four formats, for testing uploads.

- 60 reviews (30 `OR` original, 30 `CG` computer-generated) are sampled from the
  **Fake Reviews Dataset** by Salminen et al. (2022), https://osf.io/tyue9/, licensed **CC BY 4.0**.
  The `source` column keeps each review's original dataset label.
- 7 reviews are hand-written for this project to exercise the promotional, duplicate and
  low-content rules.
- The `date` column is **synthetic** (random dates, Sep–Nov 2026). It only exists to demonstrate
  date filtering in Analytics and carries no meaning.

Note: the 60 dataset reviews may also appear in the model's training split, so scores on this file are
not an evaluation. See `reports/model_evaluation.md` for held-out results.
