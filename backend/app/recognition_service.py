import cv2
import numpy as np
import os
import json
import time
import threading
from sqlalchemy.orm import Session
from .vector_index import vector_index_service

class RecognitionService:
    def __init__(self):
        self.detector = None
        self.low_light_detector = None
        self.recognizer = None
        self._models_lock = threading.Lock()
        self.student_records = {}
        self._institution_matrices = {}
        self._cache_version = {}
        self._last_db_check_at = {}

    def invalidate_cache(self, institution_id: int = None):
        """Invalidate recognition cache for an institution or globally."""
        from .cache_service import bump_recognition_version, cache_delete_pattern
        vector_index_service.invalidate(institution_id)
        if institution_id is not None:
            bump_recognition_version(institution_id)
            self._cache_version.pop(institution_id, None)
            self._institution_matrices.pop(institution_id, None)
            for k in [k for k in list(getattr(self, "_last_db_check_at", {})) if k[1] == institution_id]:
                self._last_db_check_at.pop(k, None)
            cache_delete_pattern(f"recognition:embeddings:{institution_id}")
        else:
            self.student_records = {}
            self._institution_matrices = {}
            self._cache_version = {}
            self._last_db_check_at = {}
            cache_delete_pattern("recognition:")

    def _load_models(self):
        """Loads the YuNet detector and SFace recognizer via face_utils helper."""
        lock = getattr(self, "_models_lock", None)
        if lock is None:
            lock = threading.Lock()
            self._models_lock = lock
        with lock:
            if self.detector is not None and self.recognizer is not None:
                return
            try:
                from .face_utils import get_face_engines
                self.detector, self.recognizer = get_face_engines()
                self.low_light_detector, _ = get_face_engines(score_threshold=0.25)
                print("SFace and YuNet models loaded successfully in RecognitionService.")
            except Exception as e:
                print(f"Error loading SFace/YuNet models: {e}")
                self.detector = None
                self.low_light_detector = None
                self.recognizer = None

    def warmup(self):
        """Load and warm up YuNet detector and SFace recognizer with a dummy frame."""
        try:
            self._load_models()
            if self.detector is not None and self.recognizer is not None:
                dummy = np.zeros((112, 112, 3), dtype=np.uint8)
                self.detector.setInputSize((112, 112))
                self.detector.detect(dummy)
                # AlignCrop dummy test with standard landmark array
                mock_face = np.array([10, 10, 80, 80, 25, 30, 65, 30, 45, 50, 30, 70, 60, 70, 0.95], dtype=np.float32)
                try:
                    aligned = self.recognizer.alignCrop(dummy, mock_face)
                    self.recognizer.feature(aligned)
                except Exception:
                    pass
                print("RecognitionService: YuNet and SFace models warmed up successfully.")
        except Exception as e:
            print(f"RecognitionService warmup warning: {e}")

    def load_student_records(self, db: Session, institution_id: int = None):
        """Loads student embeddings, scoped by institution with version-based cache and pre-computed normalized matrices."""
        from sqlalchemy import func
        from . import models
        from .cache_service import get_recognition_version
        
        if institution_id is not None:
            version = get_recognition_version(institution_id)
            cached = self._institution_matrices.get(institution_id)
            if self._cache_version.get(institution_id) == version and cached is not None:
                try:
                    bind_id = id(db.get_bind())
                except Exception:
                    bind_id = 0
                check_key = (bind_id, institution_id)
                now = time.monotonic()
                if now < getattr(self, "_last_db_check_at", {}).get(check_key, 0.0):
                    return
                stats_row = (
                    db.query(
                        func.count(models.StudentModel.id),
                        func.max(models.StudentModel.face_enrolled_at),
                    )
                    .filter(
                        models.StudentModel.institution_id == institution_id,
                        models.StudentModel.face_embedding != None,
                    )
                    .first()
                )
                db_count = int(stats_row[0] or 0) if stats_row else 0
                db_max_at = stats_row[1] if stats_row else None
                if db_count == len(cached["students"]) and db_max_at == cached.get("max_enrolled_at"):
                    self._last_db_check_at[check_key] = now + 15.0
                    return
        
        try:
            query = db.query(models.StudentModel).filter(models.StudentModel.face_embedding != None)
            if institution_id is not None:
                query = query.filter(models.StudentModel.institution_id == institution_id)
            students = query.all()
            records = {}
            max_enrolled_by_inst = {}
            for s in students:
                try:
                    from .encryption_service import decrypt_embedding
                    decrypted = decrypt_embedding(s.face_embedding)
                    emb = json.loads(decrypted)
                    emb_np = np.array(emb, dtype=np.float32).reshape(1, -1)
                    records[s.id] = {
                        "name": s.name,
                        "roll": s.roll,
                        "dep": s.dep,
                        "embedding": emb_np,
                        "institution_id": s.institution_id
                    }
                    enrolled_at = getattr(s, "face_enrolled_at", None)
                    if enrolled_at is not None:
                        prev_max = max_enrolled_by_inst.get(s.institution_id)
                        if prev_max is None or enrolled_at > prev_max:
                            max_enrolled_by_inst[s.institution_id] = enrolled_at
                except Exception as parse_err:
                    print(f"Failed to parse embedding for student ID {s.id}: {parse_err}")
            
            self.student_records = records

            # Build high-speed vectorized NumPy matrix per institution (BLAS-accelerated dot product)
            grouped = {}
            for s_id, rec in records.items():
                inst = rec.get("institution_id")
                if inst not in grouped:
                    grouped[inst] = {"vectors": [], "students": []}
                vec = rec["embedding"].reshape(128,)
                norm = float(np.linalg.norm(vec))
                if norm > 1e-9:
                    vec = vec / norm
                grouped[inst]["vectors"].append(vec)
                grouped[inst]["students"].append({
                    "user_id": s_id,
                    "name": rec["name"],
                    "roll": rec["roll"],
                    "dep": rec["dep"],
                    "institution_id": inst
                })

            if institution_id is not None and institution_id not in grouped:
                self._institution_matrices.pop(institution_id, None)
                vector_index_service.invalidate(institution_id)

            for inst, data in grouped.items():
                if data["vectors"]:
                    self._institution_matrices[inst] = {
                        "matrix": np.vstack(data["vectors"]).astype(np.float32),
                        "students": data["students"],
                        "max_enrolled_at": max_enrolled_by_inst.get(inst),
                    }
                    vector_index_service.get_or_create(inst).build(data["vectors"], data["students"])

            if institution_id is not None:
                self._cache_version[institution_id] = get_recognition_version(institution_id)
            print(f"Loaded {len(self.student_records)} student embeddings into vectorized matrix for recognition.")
        except Exception as db_err:
            print(f"Database query failed in load_student_records: {db_err}")

    def _enhance_image(self, image: np.ndarray) -> np.ndarray:
        """Apply CLAHE contrast enhancement in LAB color space for better detection in varied lighting."""
        try:
            lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
            l_channel, a, b = cv2.split(lab)
            clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
            cl = clahe.apply(l_channel)
            enhanced_lab = cv2.merge((cl, a, b))
            return cv2.cvtColor(enhanced_lab, cv2.COLOR_LAB2BGR)
        except Exception:
            return image  # fallback: return original if enhancement fails

    def recognize_faces_in_frame(self, image: np.ndarray, institution_id: int = None, return_metrics: bool = False):
        """Detects and recognizes faces in a single video frame using SFace and YuNet with vectorized BLAS matching.

        Returns:
            List[dict] if return_metrics is False, or
            Tuple[List[dict], dict] containing results and performance timing metrics if return_metrics is True.
        """
        t_start = time.perf_counter()
        metrics = {
            "detect_ms": 0.0,
            "embed_ms": 0.0,
            "match_ms": 0.0,
            "total_ms": 0.0
        }

        if self.detector is None or self.recognizer is None:
            self._load_models()
            if self.detector is None or self.recognizer is None:
                raise Exception("Models are not loaded. Cannot recognize faces.")

        # --- Step 1: Pre-process frame & progressive detection for low light / glasses ---
        enhanced = self._enhance_image(image)
        align_source = enhanced
        h, w = enhanced.shape[:2]

        t_detect_start = time.perf_counter()
        retval, faces = False, None
        detectors = [d for d in (self.detector, self.low_light_detector) if d is not None]
        for det in detectors:
            for candidate_img in (enhanced, image):
                ch, cw = candidate_img.shape[:2]
                det.setInputSize((cw, ch))
                retval, faces = det.detect(candidate_img)
                if retval and faces is not None and len(faces) > 0:
                    align_source = candidate_img
                    break
            if retval and faces is not None and len(faces) > 0:
                break

        metrics["detect_ms"] = round((time.perf_counter() - t_detect_start) * 1000, 2)
        idx_service = vector_index_service.get_or_create(institution_id) if institution_id is not None else None
        if institution_id is not None:
            enrolled_count = (
                len(idx_service.students)
                if idx_service and idx_service.is_built
                else len(self._institution_matrices.get(institution_id, {}).get("students", []))
            )
        else:
            enrolled_count = len(self.student_records)
        metrics["enrolled_count"] = enrolled_count
        metrics["faces_detected"] = int(len(faces)) if retval and faces is not None else 0

        if not retval or faces is None or len(faces) == 0:
            metrics["total_ms"] = round((time.perf_counter() - t_start) * 1000, 2)
            return ([], metrics) if return_metrics else []

        recognized_faces = []
        total_embed_time = 0.0
        total_match_time = 0.0

        for face in faces:
            x, y, box_w, box_h = face[0:4]

            # Skip tiny / distant faces (too blurry to match reliably)
            if box_w < 30 or box_h < 30:
                continue

            t_embed_start = time.perf_counter()
            alt_source = image if align_source is enhanced else enhanced
            candidate_feats = []
            for src_img in (align_source, alt_source):
                try:
                    aligned = self.recognizer.alignCrop(src_img, face)
                    candidate_feats.append(self.recognizer.feature(aligned))
                except Exception as extract_err:
                    print(f"Failed SFace feature extraction: {extract_err}")
            if not candidate_feats:
                continue
            total_embed_time += (time.perf_counter() - t_embed_start)

            # Ultra-fast vectorized cosine matching across raw + CLAHE-enhanced embeddings
            t_match_start = time.perf_counter()
            best_id = None
            best_score = -1.0
            second_best_score = -1.0
            best_student = None

            for feat in candidate_feats:
                cand_id = None
                cand_score = -1.0
                cand_second = -1.0
                cand_student = None

                if idx_service and idx_service.is_built and len(idx_service.students) > 0:
                    matches = idx_service.query(feat, top_k=2)
                    if matches:
                        cand_student, cand_score = matches[0]
                        cand_id = cand_student["user_id"]
                        if len(matches) > 1:
                            cand_second = float(matches[1][1])
                else:
                    inst_cache = self._institution_matrices.get(institution_id)
                    if inst_cache and len(inst_cache["students"]) > 0:
                        matrix = inst_cache["matrix"]
                        students_list = inst_cache["students"]
                        feat_flat = feat.flatten()
                        norm = float(np.linalg.norm(feat_flat))
                        feat_norm = (feat_flat / norm) if norm > 1e-9 else feat_flat
                        scores = np.dot(matrix, feat_norm)
                        best_idx = int(np.argmax(scores))
                        cand_score = float(scores[best_idx])
                        cand_student = students_list[best_idx]
                        cand_id = cand_student["user_id"]
                        if len(scores) > 1:
                            sorted_scores = np.sort(scores)
                            cand_second = float(sorted_scores[-2])
                    else:
                        # Fallback: single comparison loop
                        for student_id, record in self.student_records.items():
                            if institution_id is not None and record.get("institution_id") != institution_id:
                                continue
                            ref_emb = record["embedding"]
                            score = self.recognizer.match(feat, ref_emb, cv2.FaceRecognizerSF_FR_COSINE)
                            if score > cand_score:
                                cand_second = cand_score
                                cand_score = score
                                cand_id = student_id
                            elif score > cand_second:
                                cand_second = score
                        if cand_id is not None:
                            cand_student = self.student_records[cand_id]

                if cand_score > best_score:
                    best_score = cand_score
                    second_best_score = cand_second
                    best_id = cand_id
                    best_student = cand_student

            total_match_time += (time.perf_counter() - t_match_start)

            # Calibrated SFace FR_COSINE thresholds (OpenCV official same-person cutoff is 0.363):
            # >= 0.42 (with >= 0.04 margin over runner-up if < 0.50): High confidence auto-attendance
            # 0.36 <= score < 0.42 (or ambiguous tie): Borderline staged for human review
            # < 0.36: Rejected (unenrolled / impostor face)
            if best_id is not None and best_score >= 0.36 and best_student is not None:
                is_ambiguous = second_best_score > 0 and best_score < 0.50 and (best_score - second_best_score) < 0.04
                match_quality = "HIGH" if (best_score >= 0.42 and not is_ambiguous) else "BORDERLINE"
                recognized_faces.append({
                    "user_id": best_id,
                    "name": best_student["name"],
                    "roll": best_student["roll"],
                    "dep": best_student["dep"],
                    "box": [int(x), int(y), int(box_w), int(box_h)],
                    "confidence": round(min(100.0, max(0.0, best_score * 100)), 2),
                    "raw_score": round(float(best_score), 4),
                    "match_quality": match_quality
                })

        metrics["embed_ms"] = round(total_embed_time * 1000, 2)
        metrics["match_ms"] = round(total_match_time * 1000, 2)
        metrics["total_ms"] = round((time.perf_counter() - t_start) * 1000, 2)

        return (recognized_faces, metrics) if return_metrics else recognized_faces

# Singleton instance
recognition_service = RecognitionService()
