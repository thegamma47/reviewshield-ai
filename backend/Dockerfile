# Backend image. Works on Hugging Face Spaces (Docker SDK, port 7860) and any container host.
FROM python:3.13-slim
RUN useradd -m app
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=app app ./app
COPY --chown=app ml ./ml
COPY --chown=app models ./models
USER app
ENV PORT=7860 DATABASE_URL=sqlite:////tmp/reviewshield.db
EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
