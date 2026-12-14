from pathlib import Path
import joblib
import numpy as np
import torch
from scipy.sparse import hstack
from transformers import AutoTokenizer, XLMRobertaForSequenceClassification

class HinglishEmotionPredictor:
    def __init__(self, model_dir, device=None):
        self.model_dir = Path(model_dir)
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        self.lexical = joblib.load(self.model_dir / "lexical_branch.joblib")
        self.word_vectorizer = self.lexical["word_vectorizer"]
        self.char_vectorizer = self.lexical["char_vectorizer"]
        self.lexical_model = self.lexical["logistic_regression"]
        self.char_weight = float(self.lexical["char_weight"])
        self.labels = list(self.lexical["class_names"])
        self.alpha = 0.53
        self.max_length = 128
        xlmr_dir = self.model_dir / "xlmr"
        self.tokenizer = AutoTokenizer.from_pretrained(xlmr_dir)
        self.xlmr = XLMRobertaForSequenceClassification.from_pretrained(xlmr_dir)
        self.xlmr.to(self.device).eval()

    @torch.inference_mode()
    def predict_proba(self, texts, batch_size=16):
        if isinstance(texts, str):
            texts = [texts]
        texts = ["" if x is None else str(x) for x in texts]
        if not texts:
            return np.empty((0, len(self.labels)), dtype=np.float32)

        Xw = self.word_vectorizer.transform(texts)
        Xc = self.char_vectorizer.transform(texts)
        X = hstack([Xw, self.char_weight * Xc], format="csr", dtype=np.float32)
        p_lex = self.lexical_model.predict_proba(X)

        p_chunks = []
        for start in range(0, len(texts), batch_size):
            chunk = texts[start:start + batch_size]
            batch = self.tokenizer(chunk, truncation=True, padding=True,
                                   max_length=self.max_length, return_tensors="pt")
            batch = {k: v.to(self.device) for k, v in batch.items()}
            logits = self.xlmr(**batch).logits
            p_chunks.append(torch.softmax(logits.float(), dim=-1).cpu().numpy())
        p_xlmr = np.vstack(p_chunks)
        return self.alpha * p_lex + (1.0 - self.alpha) * p_xlmr

    def predict(self, texts, batch_size=16):
        probs = self.predict_proba(texts, batch_size=batch_size)
        ids = probs.argmax(axis=1)
        return [
            {"emotion": self.labels[int(i)],
             "confidence": float(probs[row, i]),
             "probabilities": {label: float(probs[row, j])
                               for j, label in enumerate(self.labels)}}
            for row, i in enumerate(ids)
        ]
