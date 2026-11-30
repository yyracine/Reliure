"""Tests des routes d'aperçu et d'archive d'un lot."""

from __future__ import annotations

import io
import unittest
import zipfile

from app import JOB_STORE, app


class PreviewAndZipTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = app.test_client()
        self.jobs = []

    def tearDown(self) -> None:
        for job in self.jobs:
            JOB_STORE.delete(job.id)

    def _finished_job(self, filename: str) -> str:
        job = JOB_STORE.create()
        job.set(filename=filename, status="done", pages=3, size=5)
        (job.directory / filename).write_bytes(b"%PDF-1.4\n%%EOF\n")
        self.jobs.append(job)
        return job.id

    def test_preview_sert_le_pdf_en_ligne(self) -> None:
        job_id = self._finished_job("livre.pdf")
        response = self.client.get(f"/api/jobs/{job_id}/preview")
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertIn("inline", response.headers.get("Content-Disposition", ""))
        self.assertFalse(response.headers.get("Content-Disposition", "").startswith("attachment"))

    def test_preview_inconnu(self) -> None:
        self.assertEqual(self.client.get("/api/jobs/inconnu/preview").status_code, 404)

    def test_zip_assemble_les_pdf_termines(self) -> None:
        first = self._finished_job("livre.pdf")
        second = self._finished_job("livre.pdf")
        response = self.client.get(f"/api/jobs/zip?ids={first},{second}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/zip")
        with zipfile.ZipFile(io.BytesIO(response.data)) as bundle:
            names = sorted(bundle.namelist())
        self.assertEqual(names, ["livre (2).pdf", "livre.pdf"])

    def test_zip_sans_pdf_termine(self) -> None:
        self.assertEqual(self.client.get("/api/jobs/zip?ids=inconnu").status_code, 404)
        self.assertEqual(self.client.get("/api/jobs/zip").status_code, 400)


if __name__ == "__main__":
    unittest.main()
