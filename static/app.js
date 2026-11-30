(() => {
  "use strict";

  const MAX_BYTES = 100 * 1024 * 1024;
  const MAX_FILES = 20;
  const STAGE_ORDER = ["reading", "extracting", "assembling", "rendering"];
  const LAYOUT_PRESETS = {
    roman: { format: "a5", margins: "normal", size: "11", leading: "1.55" },
    essai: { format: "a5", margins: "wide", size: "11", leading: "1.7" },
    manuel: { format: "a4", margins: "narrow", size: "11", leading: "1.4" },
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = (id) => document.getElementById(id);
  const els = {
    engine: $("engine"),
    engineLabel: document.querySelector("#engine .engine-label"),
    dropzone: $("dropzone"),
    fileInput: $("fileInput"),
    analyzing: $("analyzing"),
    bookCard: $("bookCard"),
    bookCover: $("bookCover"),
    bookCoverImage: $("bookCoverImage"),
    coverFallback: $("coverFallback"),
    bookTitle: $("bookTitle"),
    bookAuthor: $("bookAuthor"),
    bookMeta: $("bookMeta"),
    bookWarnings: $("bookWarnings"),
    bookChecks: $("bookChecks"),
    changeFile: $("changeFile"),
    fileError: $("fileError"),
    batchCard: $("batchCard"),
    batchTitle: $("batchTitle"),
    batchList: $("batchList"),
    changeBatch: $("changeBatch"),
    filename: $("filename"),
    filenameField: $("filenameField"),
    convertBtn: $("convertBtn"),
    convertSpinner: $("convertSpinner"),
    progress: $("progress"),
    progressLabel: $("progressLabel"),
    progressPercent: $("progressPercent"),
    progressBar: $("progressBar"),
    steps: $("steps"),
    result: $("result"),
    resultTitle: $("resultTitle"),
    resultMeta: $("resultMeta"),
    resultReport: $("resultReport"),
    reportSummary: $("reportSummary"),
    reportChecks: $("reportChecks"),
    previewBtn: $("previewBtn"),
    downloadBtn: $("downloadBtn"),
    resetBtn: $("resetBtn"),
    batchResult: $("batchResult"),
    batchResultTitle: $("batchResultTitle"),
    batchResultMeta: $("batchResultMeta"),
    batchResults: $("batchResults"),
    zipBtn: $("zipBtn"),
    batchResetBtn: $("batchResetBtn"),
    previewPanel: $("previewPanel"),
    previewTitle: $("previewTitle"),
    previewOpen: $("previewOpen"),
    previewClose: $("previewClose"),
    previewFrame: $("previewFrame"),
    errorPanel: $("errorPanel"),
    errorTitle: $("errorTitle"),
    errorBody: $("errorBody"),
    errorDetails: $("errorDetails"),
    errorHint: $("errorHint"),
    optToc: $("optToc"),
    optPages: $("optPages"),
    optCover: $("optCover"),
    optFormat: $("optFormat"),
    optMargins: $("optMargins"),
    optFontSize: $("optFontSize"),
    optLineHeight: $("optLineHeight"),
    layoutNote: $("layoutNote"),
  };

  const state = {
    file: null,
    info: null,
    files: [],
    batch: false,
    jobId: null,
    currentJob: null,
    pollTimer: null,
    busy: false,
  };

  const numberFr = new Intl.NumberFormat("fr-FR");

  function formatBytes(bytes) {
    if (!bytes) return "—";
    const units = ["o", "Ko", "Mo", "Go"];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
      value /= 1024;
      index += 1;
    }
    const digits = index === 0 ? 0 : 1;
    return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(value)} ${units[index]}`;
  }

  function plural(count, word) {
    return `${numberFr.format(count)} ${word}${count > 1 ? "s" : ""}`;
  }

  /* --- Moteur ---------------------------------------------------------- */

  function setEngine(mode, label) {
    if (!els.engine) return;
    els.engine.dataset.state = mode;
    if (els.engineLabel) els.engineLabel.textContent = label;
  }

  async function checkEngine() {
    try {
      const response = await fetch("/api/health", { headers: { Accept: "application/json" } });
      const data = await response.json();
      if (data.ready) {
        setEngine("ready", "Moteur prêt");
        return;
      }
      setEngine("error", "Moteur indisponible");
      showError(
        "Le moteur de rendu PDF n'est pas disponible.",
        data.hint || "WeasyPrint n'a pas pu charger les bibliothèques natives Pango."
      );
    } catch (error) {
      setEngine("error", "Serveur injoignable");
    }
  }

  /* --- Messages -------------------------------------------------------- */

  function showError(message, hint) {
    els.errorTitle.textContent = message;
    els.errorBody.classList.add("hidden");
    els.errorBody.textContent = "";
    if (hint) {
      els.errorHint.textContent = hint;
      els.errorDetails.classList.remove("hidden");
      els.errorDetails.open = true;
    } else {
      els.errorDetails.classList.add("hidden");
    }
    els.errorPanel.classList.remove("hidden");
  }

  function clearError() {
    els.errorPanel.classList.add("hidden");
  }

  function setFileError(message) {
    els.fileError.textContent = message || "";
    els.fileError.classList.toggle("hidden", !message);
  }

  /* --- Mise en page --------------------------------------------------- */

  function updateLayoutNote() {
    if (!els.layoutNote) return;
    const format = els.optFormat.selectedOptions[0];
    const margins = els.optMargins.selectedOptions[0];
    els.layoutNote.textContent = [
      format?.dataset.short || "A5",
      `${margins?.dataset.mm || "17"} mm`,
      `${els.optFontSize.value} pt`,
    ].join(" · ");
  }

  function applyPreset(name) {
    const preset = LAYOUT_PRESETS[name];
    if (!preset) return;
    els.optFormat.value = preset.format;
    els.optMargins.value = preset.margins;
    els.optFontSize.value = preset.size;
    els.optLineHeight.value = preset.leading;
    updateLayoutNote();
  }

  /* --- Aperçu PDF ------------------------------------------------------ */

  function openPreview(job) {
    if (!job || !job.id) return;
    const url = `/api/jobs/${job.id}/preview`;
    els.previewFrame.src = url;
    els.previewOpen.href = url;
    els.previewTitle.textContent = job.filename || "Aperçu du PDF";
    els.previewPanel.classList.remove("hidden");
    els.previewPanel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  }

  function closePreview() {
    els.previewFrame.src = "about:blank";
    els.previewPanel.classList.add("hidden");
  }

  /* --- Fichier --------------------------------------------------------- */

  function resetResult() {
    els.result.classList.add("hidden");
    els.resultReport.classList.add("hidden");
    els.downloadBtn.removeAttribute("href");
  }

  function resetBatchResult() {
    els.batchResult.classList.add("hidden");
    els.batchResults.innerHTML = "";
    els.zipBtn.removeAttribute("href");
  }

  function showDropzone() {
    els.dropzone.classList.remove("hidden");
    els.bookCard.classList.add("hidden");
    els.batchCard.classList.add("hidden");
    els.analyzing.classList.add("hidden");
  }

  function setConvertLabel(text) {
    const label = els.convertBtn.querySelector(".btn-label");
    if (label) label.textContent = text;
  }

  function resetFileUi() {
    state.file = null;
    state.info = null;
    state.currentJob = null;
    els.filenameField.classList.remove("hidden");
    setConvertLabel("Convertir en PDF");
    closePreview();
    resetResult();
    resetBatchResult();
    showDropzone();
  }

  function validateFiles(files) {
    if (files.length > MAX_FILES) {
      setFileError(`Vous pouvez convertir jusqu'à ${MAX_FILES} fichiers à la fois.`);
      return false;
    }
    const wrongType = files.find((file) => !file.name.toLowerCase().endsWith(".epub"));
    if (wrongType) {
      setFileError(`« ${wrongType.name} » n'est pas un EPUB. Choisissez des fichiers .epub.`);
      return false;
    }
    const tooBig = files.find((file) => file.size > MAX_BYTES);
    if (tooBig) {
      setFileError(`« ${tooBig.name} » dépasse la limite de 100 Mo (${formatBytes(tooBig.size)}).`);
      return false;
    }
    return true;
  }

  async function acceptFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    clearError();
    closePreview();
    resetResult();
    resetBatchResult();

    if (!validateFiles(files)) return;
    setFileError("");
    await discardAllJobs();

    if (files.length === 1) {
      await acceptSingleFile(files[0]);
      return;
    }

    state.batch = true;
    state.file = null;
    state.info = null;
    state.currentJob = null;
    state.files = files.map((file) => ({
      file,
      name: file.name,
      size: file.size,
      status: "pending",
      progress: 0,
      message: "",
      job: null,
      jobId: null,
      error: null,
      hint: null,
    }));

    els.dropzone.classList.add("hidden");
    els.bookCard.classList.add("hidden");
    els.analyzing.classList.add("hidden");
    els.filenameField.classList.add("hidden");
    els.convertBtn.disabled = false;
    els.progress.classList.add("hidden");
    setConvertLabel(`Convertir ${files.length} fichiers`);
    renderBatchCard();
    els.batchCard.classList.remove("hidden");
  }

  async function acceptSingleFile(file) {
    state.batch = false;
    state.files = [];
    state.file = file;
    state.info = null;
    state.currentJob = null;

    els.batchCard.classList.add("hidden");
    els.filenameField.classList.remove("hidden");
    setConvertLabel("Convertir en PDF");
    els.dropzone.classList.add("hidden");
    els.bookCard.classList.add("hidden");
    els.analyzing.classList.remove("hidden");
    els.convertBtn.disabled = true;

    const form = new FormData();
    form.append("file", file);

    try {
      const response = await fetch("/api/inspect", { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw data;
      renderBook(data);
    } catch (error) {
      state.file = null;
      showDropzone();
      showError(error.error || "Impossible de lire cet EPUB.", error.hint);
    } finally {
      els.analyzing.classList.add("hidden");
    }
  }

  function renderBook(data) {
    const book = data.book || {};
    const preflight = data.preflight || {};
    state.info = book;

    els.bookTitle.textContent = book.title || data.file?.name || "Sans titre";
    els.bookAuthor.textContent = book.author || "Auteur inconnu";

    els.bookMeta.innerHTML = "";
    const meta = [
      plural(book.chapters || 0, "chapitre"),
      formatBytes(data.file?.size),
      book.language_label || "Langue non renseignée",
    ];
    meta.forEach((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      els.bookMeta.appendChild(item);
    });

    if (book.cover) {
      els.bookCoverImage.src = book.cover;
      els.bookCoverImage.alt = `Couverture de ${book.title || "l'EPUB"}`;
      els.bookCoverImage.classList.remove("hidden");
      els.coverFallback.classList.add("hidden");
    } else {
      els.bookCoverImage.removeAttribute("src");
      els.bookCoverImage.classList.add("hidden");
      els.coverFallback.classList.remove("hidden");
    }

    const warnings = Array.isArray(book.warnings) ? book.warnings : [];
    els.bookWarnings.innerHTML = "";
    warnings.forEach((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      els.bookWarnings.appendChild(item);
    });
    els.bookWarnings.classList.toggle("hidden", warnings.length === 0);

    const checks = Array.isArray(preflight.checks) ? preflight.checks : [];
    els.bookChecks.innerHTML = "";
    checks.forEach((entry) => {
      const item = document.createElement("li");
      item.dataset.state = entry.state || "info";
      item.textContent = entry.label;
      els.bookChecks.appendChild(item);
    });
    els.bookChecks.classList.toggle("hidden", checks.length === 0);

    els.filename.value = (data.suggested_filename || "").replace(/\.pdf$/i, "");
    els.bookCard.classList.remove("hidden");
    els.dropzone.classList.add("hidden");
    els.convertBtn.disabled = false;
  }

  /* --- Lot ------------------------------------------------------------- */

  function batchStatus(item) {
    if (item.status === "running") {
      return item.message ? `${item.message} · ${item.progress || 0} %` : "Conversion…";
    }
    if (item.status === "done") return "Terminé";
    if (item.status === "error") return item.error || "Échec";
    return "Prêt";
  }

  function renderBatchCard() {
    els.batchTitle.textContent = plural(state.files.length, "fichier") + " dans le lot";
    els.batchList.innerHTML = "";
    state.files.forEach((item) => {
      const row = document.createElement("li");
      row.className = "batch-item";
      row.dataset.state = item.status;

      const text = document.createElement("div");
      text.className = "batch-item-text";
      const name = document.createElement("span");
      name.className = "batch-item-name";
      name.textContent = item.name;
      const detail = document.createElement("span");
      detail.className = "batch-item-meta";
      detail.textContent = `${formatBytes(item.size)} · ${batchStatus(item)}`;
      text.append(name, detail);

      const dot = document.createElement("span");
      dot.className = "batch-dot";
      dot.setAttribute("aria-hidden", "true");

      row.append(text, dot);
      els.batchList.appendChild(row);
    });
  }

  function renderBatchResults() {
    els.batchResults.innerHTML = "";
    state.files.forEach((item) => {
      const row = document.createElement("li");
      row.className = "batch-item";
      row.dataset.state = item.status;

      const text = document.createElement("div");
      text.className = "batch-item-text";
      const name = document.createElement("span");
      name.className = "batch-item-name";
      name.textContent = item.job?.filename || item.name.replace(/\.epub$/i, ".pdf");
      const detail = document.createElement("span");
      detail.className = "batch-item-meta";
      if (item.status === "done" && item.job) {
        const parts = [];
        if (item.job.pages) parts.push(plural(item.job.pages, "page"));
        if (item.job.size) parts.push(formatBytes(item.job.size));
        detail.textContent = parts.join(" · ") || "PDF prêt";
      } else {
        detail.textContent = item.error || batchStatus(item);
      }
      text.append(name, detail);

      const actions = document.createElement("div");
      actions.className = "batch-item-actions";
      if (item.status === "done" && item.job) {
        const preview = document.createElement("button");
        preview.type = "button";
        preview.className = "btn btn-ghost btn-small";
        preview.textContent = "Aperçu";
        preview.addEventListener("click", () => openPreview(item.job));

        const download = document.createElement("a");
        download.className = "btn btn-primary btn-small";
        download.href = `/api/jobs/${item.job.id}/download`;
        download.setAttribute("download", item.job.filename || "document.pdf");
        download.textContent = "Télécharger";
        actions.append(preview, download);
      }

      row.append(text, actions);
      els.batchResults.appendChild(row);
    });
  }

  function updateBatchProgress(item, job, index) {
    item.progress = Number(job.progress) || 0;
    item.message = job.message || "";
    const overall = Math.round(((index + item.progress / 100) / state.files.length) * 100);
    setProgress(job.stage, Math.min(99, overall), `${item.name} — ${job.message || "conversion…"}`);
    renderBatchCard();
  }

  async function convertBatch() {
    state.busy = true;
    clearError();
    setFileError("");
    resetBatchResult();
    closePreview();
    els.convertBtn.disabled = true;
    els.convertSpinner.classList.remove("hidden");
    setProgress("reading", 1, "Préparation du lot…");

    let index = 0;
    for (const item of state.files) {
      item.status = "running";
      item.progress = 0;
      item.message = "Préparation…";
      item.job = null;
      item.jobId = null;
      item.error = null;
      item.hint = null;
      renderBatchCard();

      try {
        const response = await fetch("/api/convert", {
          method: "POST",
          body: buildConversionForm(item.file, item.name.replace(/\.epub$/i, "")),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw data;
        item.jobId = data.id;
        const job = await waitForJob(data.id, (update) => updateBatchProgress(item, update, index));
        if (job.status === "done") {
          item.status = "done";
          item.job = job;
        } else {
          item.status = "error";
          item.error = job.error || job.message || "La conversion a échoué.";
          item.hint = job.hint;
        }
      } catch (error) {
        item.status = "error";
        item.error = error.error || "La conversion n'a pas pu démarrer.";
        item.hint = error.hint;
      }
      index += 1;
      renderBatchCard();
    }

    finishBatch();
  }

  function finishBatch() {
    state.busy = false;
    els.convertSpinner.classList.add("hidden");
    els.convertBtn.disabled = false;

    const done = state.files.filter((item) => item.status === "done");
    const failed = state.files.length - done.length;

    setProgress("done", 100, failed ? `${done.length} converti(s), ${failed} échec(s)` : "Conversion du lot terminée");
    els.batchResultTitle.textContent = done.length
      ? `${plural(done.length, "PDF")} prêt${done.length > 1 ? "s" : ""}`
      : "Aucun PDF produit";
    const parts = [`${plural(state.files.length, "fichier")} traité${state.files.length > 1 ? "s" : ""}`];
    if (failed) parts.push(`${failed} échec${failed > 1 ? "s" : ""}`);
    parts.push(`format ${els.optFormat.selectedOptions[0]?.dataset.short || "A5"}`);
    els.batchResultMeta.textContent = parts.join(" · ");

    if (done.length) {
      els.zipBtn.href = `/api/jobs/zip?ids=${done.map((item) => item.job.id).join(",")}`;
      els.zipBtn.classList.remove("hidden");
    } else {
      els.zipBtn.removeAttribute("href");
      els.zipBtn.classList.add("hidden");
    }
    renderBatchResults();
    els.batchResult.classList.remove("hidden");
    els.batchResult.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  }

  /* --- Progression ----------------------------------------------------- */

  function setProgress(stage, percent, message) {
    els.progress.classList.remove("hidden");
    els.progressBar.style.width = `${percent}%`;
    els.progressPercent.textContent = `${percent} %`;
    els.progressLabel.textContent = message || "Conversion…";
    paintSteps(stage);
  }

  function paintSteps(stage) {
    const effective = stage === "finalizing" ? "rendering" : stage;
    const current = STAGE_ORDER.indexOf(effective);
    Array.from(els.steps.children).forEach((step) => {
      const index = STAGE_ORDER.indexOf(step.dataset.stage);
      const done = stage === "done" || (current > -1 && index < current);
      step.classList.toggle("is-done", done);
      step.classList.toggle("is-active", !done && index === current);
    });
  }

  async function waitForJob(jobId, onUpdate) {
    if (state.pollTimer) {
      window.clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
    for (;;) {
      const response = await fetch(`/api/jobs/${jobId}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw await response.json().catch(() => ({}));
      const job = await response.json();
      if (onUpdate) onUpdate(job);
      if (job.status === "done" || job.status === "error") return job;
      await new Promise((resolve) => {
        state.pollTimer = window.setTimeout(resolve, 650);
      });
      state.pollTimer = null;
    }
  }

  function buildConversionForm(file, filename) {
    const form = new FormData();
    form.append("file", file);
    form.append("filename", filename || "");
    form.append("toc", els.optToc.checked ? "1" : "0");
    form.append("page_numbers", els.optPages.checked ? "1" : "0");
    form.append("cover_page", els.optCover.checked ? "1" : "0");
    form.append("page_format", els.optFormat.value);
    form.append("margins", els.optMargins.value);
    form.append("font_size", els.optFontSize.value);
    form.append("line_height", els.optLineHeight.value);
    return form;
  }

  async function convert() {
    if (!state.file || state.busy) return;

    state.busy = true;
    clearError();
    resetResult();
    setFileError("");
    els.convertBtn.disabled = true;
    els.convertSpinner.classList.remove("hidden");
    setProgress("reading", 5, "Préparation…");

    try {
      const response = await fetch("/api/convert", {
        method: "POST",
        body: buildConversionForm(state.file, els.filename.value.trim()),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw data;
      state.jobId = data.id;
      const job = await waitForJob(data.id, applyJob);
      if (job.status === "done") {
        finishWithSuccess(job);
      } else {
        finishWithError(job.error || job.message || "La conversion a échoué.", job.hint);
      }
    } catch (error) {
      finishWithError(error.error || "La conversion n'a pas pu démarrer.", error.hint);
    }
  }

  function applyJob(job) {
    const percent = Math.max(0, Math.min(100, Number(job.progress) || 0));
    els.progress.classList.remove("hidden");
    els.progressBar.style.width = `${percent}%`;
    els.progressPercent.textContent = `${percent} %`;
    els.progressLabel.textContent = job.message || "Conversion…";
    paintSteps(job.stage);
  }

  function finishWithSuccess(job) {
    state.busy = false;
    state.currentJob = job;
    els.convertSpinner.classList.add("hidden");
    els.convertBtn.disabled = false;
    els.progressBar.style.width = "100%";
    els.progressPercent.textContent = "100 %";
    els.progressLabel.textContent = "Conversion terminée";
    paintSteps("done");

    els.resultTitle.textContent = job.filename || "Votre PDF";
    const parts = [];
    if (job.pages) parts.push(plural(job.pages, "page"));
    if (job.size) parts.push(formatBytes(job.size));
    parts.push(`format ${els.optFormat.selectedOptions[0]?.dataset.short || "A5"}`);
    els.resultMeta.textContent = parts.join(" · ");

    els.downloadBtn.href = `/api/jobs/${job.id}/download`;
    els.downloadBtn.setAttribute("download", job.filename || "document.pdf");
    renderReport(job.report);
    els.result.classList.remove("hidden");
    els.result.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  }

  function renderReport(report) {
    const checks = report && Array.isArray(report.checks) ? report.checks : [];
    const worried = report?.state === "warn";

    els.reportChecks.innerHTML = "";
    checks.forEach((entry) => {
      const item = document.createElement("li");
      item.dataset.state = entry.state || "info";
      item.textContent = entry.label;
      els.reportChecks.appendChild(item);
    });

    els.resultReport.dataset.state = worried ? "warn" : "ok";
    els.reportSummary.textContent = worried
      ? "Contrôle qualité : points à vérifier"
      : "Contrôle qualité : conforme";
    els.resultReport.classList.toggle("hidden", checks.length === 0);
  }

  function finishWithError(message, hint) {
    state.busy = false;
    state.currentJob = null;
    els.convertSpinner.classList.add("hidden");
    els.convertBtn.disabled = !state.file;
    els.progress.classList.add("hidden");
    showError(message, hint);
  }

  async function discardJob(jobId) {
    if (!jobId) return;
    try {
      await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
    } catch (error) {
      /* la purge automatique s'en chargera */
    }
  }

  async function discardAllJobs() {
    if (state.pollTimer) {
      window.clearTimeout(state.pollTimer);
      state.pollTimer = null;
    }
    const ids = new Set();
    if (state.jobId) ids.add(state.jobId);
    state.files.forEach((item) => {
      if (item.jobId) ids.add(item.jobId);
      if (item.job?.id) ids.add(item.job.id);
    });
    state.jobId = null;
    state.currentJob = null;
    state.files.forEach((item) => {
      item.jobId = null;
      item.job = null;
    });
    await Promise.all(Array.from(ids, (id) => discardJob(id)));
  }

  async function resetAll() {
    await discardAllJobs();
    state.file = null;
    state.info = null;
    state.files = [];
    state.batch = false;
    state.busy = false;

    els.convertBtn.disabled = true;
    els.convertSpinner.classList.add("hidden");
    els.filename.value = "";
    els.progress.classList.add("hidden");
    els.progressBar.style.width = "0%";
    els.progressPercent.textContent = "0 %";
    els.batchList.innerHTML = "";
    resetResult();
    resetBatchResult();
    closePreview();
    clearError();
    setFileError("");
    resetFileUi();
    els.convertBtn.disabled = true;
    els.dropzone.focus();
  }

  /* --- Écouteurs ------------------------------------------------------- */

  function pickFiles() {
    if (!state.busy) els.fileInput.click();
  }

  function bindEvents() {
    els.dropzone.addEventListener("click", pickFiles);

    els.dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        els.dropzone.click();
      }
    });

    els.fileInput.addEventListener("change", () => {
      const files = Array.from(els.fileInput.files || []);
      els.fileInput.value = "";
      if (files.length) acceptFiles(files);
    });

    ["dragenter", "dragover"].forEach((type) => {
      els.dropzone.addEventListener(type, (event) => {
        event.preventDefault();
        els.dropzone.classList.add("is-dragging");
      });
    });

    ["dragleave", "dragend"].forEach((type) => {
      els.dropzone.addEventListener(type, () => els.dropzone.classList.remove("is-dragging"));
    });

    els.dropzone.addEventListener("drop", (event) => {
      event.preventDefault();
      els.dropzone.classList.remove("is-dragging");
      const files = Array.from(event.dataTransfer?.files || []);
      if (files.length) acceptFiles(files);
    });

    window.addEventListener("dragover", (event) => event.preventDefault());
    window.addEventListener("drop", (event) => event.preventDefault());

    els.changeFile.addEventListener("click", pickFiles);
    els.changeBatch.addEventListener("click", pickFiles);

    els.convertBtn.addEventListener("click", () => (state.batch ? convertBatch() : convert()));
    els.resetBtn.addEventListener("click", resetAll);
    els.batchResetBtn.addEventListener("click", resetAll);
    els.previewBtn.addEventListener("click", () => openPreview(state.currentJob));
    els.previewClose.addEventListener("click", closePreview);

    [els.optFormat, els.optMargins, els.optFontSize, els.optLineHeight].forEach((select) => {
      select?.addEventListener("change", updateLayoutNote);
    });
    document.querySelectorAll(".preset").forEach((button) => {
      button.addEventListener("click", () => applyPreset(button.dataset.preset));
    });
  }

  bindEvents();
  updateLayoutNote();
  checkEngine();
})();
