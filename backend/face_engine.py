from typing import Any

import cv2
import numpy as np
from insightface.app import FaceAnalysis

_face_app: FaceAnalysis | None = None


def init_face_engine() -> FaceAnalysis:
    """Load and prepare the InsightFace buffalo_l model once on startup."""
    global _face_app
    if _face_app is None:
        app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        app.prepare(ctx_id=0, det_size=(640, 640))
        _face_app = app
    return _face_app


def get_face_engine() -> FaceAnalysis:
    """Return the singleton FaceAnalysis instance, initializing if needed."""
    return init_face_engine()


def _decode_image_from_bytes(image_bytes: bytes, index: int) -> np.ndarray:
    """Decode raw uploaded image bytes in memory without touching disk."""
    if not image_bytes:
        raise ValueError(f"Photo #{index + 1} is empty.")
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"Photo #{index + 1} could not be decoded as a valid image.")
    height, width = img.shape[:2]
    max_dim = 1600
    if max(height, width) > max_dim:
        scale = max_dim / float(max(height, width))
        img = cv2.resize(
            img,
            (max(1, int(width * scale)), max(1, int(height * scale))),
            interpolation=cv2.INTER_AREA,
        )
    return img


def _l2_normalize(vec: np.ndarray) -> np.ndarray:
    """Return L2-normalized float32 vector."""
    vec = np.asarray(vec, dtype=np.float32)
    norm = float(np.linalg.norm(vec))
    if norm == 0.0:
        raise ValueError("Encountered a zero-norm face embedding.")
    return vec / norm


def _bbox_area(face: Any) -> float:
    """Compute bounding box area for an InsightFace detection."""
    x1, y1, x2, y2 = face.bbox
    return float(max(0.0, x2 - x1) * max(0.0, y2 - y1))


def extract_averaged_embedding(image_bytes_list: list[bytes]) -> list[float]:
    """
    Read 3 to 5 enrollment photos in memory, extract the largest face's 512-D
    embedding from each, average them, and L2-normalize into a single 512-D vector.
    """
    if not (3 <= len(image_bytes_list) <= 5):
        raise ValueError("Please upload between 3 and 5 enrollment photos.")

    app = get_face_engine()
    embeddings: list[np.ndarray] = []

    for idx, image_bytes in enumerate(image_bytes_list):
        img = _decode_image_from_bytes(image_bytes, idx)
        faces = app.get(img)
        if not faces:
            raise ValueError(
                f"No face detected in enrollment photo #{idx + 1}. Please use clear, well-lit photos."
            )

        largest_face = max(faces, key=_bbox_area)
        embeddings.append(_l2_normalize(largest_face.embedding))

    averaged = np.mean(np.stack(embeddings, axis=0), axis=0)
    normalized = _l2_normalize(averaged)
    return normalized.astype(float).tolist()


def match_classroom_photos(
    image_bytes_list: list[bytes],
    enrolled_students: list[dict[str, Any]],
    threshold: float = 0.42,
) -> dict[str, Any]:
    """
    Process up to 5 classroom photos in memory, extract all detected faces,
    compute cosine similarity against all enrolled students, and return the
    set union of matched student IDs along with confidence scores.
    """
    if not (1 <= len(image_bytes_list) <= 5):
        raise ValueError("Please upload between 1 and 5 classroom photos.")

    app = get_face_engine()

    student_vectors: list[tuple[int, np.ndarray]] = []
    for student in enrolled_students:
        emb = _l2_normalize(np.asarray(student["embedding"], dtype=np.float32))
        student_vectors.append((int(student["id"]), emb))

    matched_scores: dict[int, float] = {}
    total_faces_detected = 0

    for idx, image_bytes in enumerate(image_bytes_list):
        img = _decode_image_from_bytes(image_bytes, idx)
        faces = app.get(img)
        total_faces_detected += len(faces)

        if not student_vectors:
            continue

        for face in faces:
            face_emb = _l2_normalize(face.embedding)
            best_student_id: int | None = None
            best_score = -1.0

            for student_id, student_emb in student_vectors:
                similarity = float(np.dot(face_emb, student_emb))
                if similarity > best_score:
                    best_score = similarity
                    best_student_id = student_id

            if best_student_id is not None and best_score >= threshold:
                prev_score = matched_scores.get(best_student_id)
                if prev_score is None or best_score > prev_score:
                    matched_scores[best_student_id] = round(best_score, 4)

    return {
        "matched_student_ids": set(matched_scores.keys()),
        "confidence_scores": matched_scores,
        "total_faces_detected": total_faces_detected,
    }
