/**
 * VERNOVA — AI Model Studio UI Coordinator
 * Mengelola interaktivitas UI antarmuka AI Model Studio:
 * 1. Overview Dashboard
 * 2. Image Classification Studio (Dataset Manager, Webcam Capture, Browser Training, Evaluation)
 * 3. YOLO Object Detection Link & Status
 * 4. Model Registry, Staging & Controlled Production Activation
 */

(function (root) {
  'use strict';

  class AIStudioUI {
    constructor() {
      this.currentTab = 'overview';
      this.activeClassCapture = null;
      this.isCapturing = false;
      this.captureStream = null;
    }

    init() {
      if (typeof window.tmStudio !== 'undefined' && window.tmStudio.datasetManager) {
        window.tmStudio.datasetManager.onDatasetChange(() => this.renderDatasetUI());
        window.tmStudio.engine.onTrainingStatus((ev) => this.handleTrainingEvent(ev));
      }
      if (typeof window.modelRegistry !== 'undefined') {
        window.modelRegistry.onRegistryChange(() => {
          this.renderOverviewUI();
          this.renderRegistryUI();
        });
      }
      this.renderOverviewUI();
      this.renderDatasetUI();
      this.renderRegistryUI();
    }

    switchTab(tabName) {
      this.currentTab = tabName;
      document.querySelectorAll('.ai-studio-tab-btn').forEach(btn => {
        const isActive = btn.getAttribute('data-tab') === tabName;
        btn.classList.toggle('border-indigo-600', isActive);
        btn.classList.toggle('text-indigo-600', isActive);
        btn.classList.toggle('text-slate-500', !isActive);
      });

      document.querySelectorAll('.ai-studio-subpage').forEach(page => {
        page.classList.toggle('hidden', page.id !== `ai-tab-${tabName}`);
      });

      if (tabName === 'overview') this.renderOverviewUI();
      if (tabName === 'classification') this.renderDatasetUI();
      if (tabName === 'registry') this.renderRegistryUI();
    }

    /* =========================================================================
     * 1. OVERVIEW TAB
     * ========================================================================= */
    renderOverviewUI() {
      const activeClsEl = document.getElementById('ai-overview-active-tm');
      const activeYoloEl = document.getElementById('ai-overview-active-yolo');
      const totalModelsEl = document.getElementById('ai-overview-total-models');
      const totalDatasetsEl = document.getElementById('ai-overview-total-datasets');
      const stagedModelsEl = document.getElementById('ai-overview-staged-models');

      if (!window.modelRegistry) return;

      const activeCls = window.modelRegistry.getActiveModel('classification');
      const activeYolo = window.modelRegistry.getActiveModel('yolo');
      const allModels = window.modelRegistry.listModels();
      const staged = allModels.filter(m => m.status === 'Staging');

      if (activeClsEl) {
        activeClsEl.innerHTML = `
          <div class="flex items-center justify-between">
            <div>
              <strong class="text-xs text-indigo-700 dark:text-indigo-300 block">${activeCls?.name || 'Default Teachable Machine'}</strong>
              <span class="text-[10px] t-muted">ID: ${activeCls?.id} · Version: ${activeCls?.version}</span>
            </div>
            <span class="pill green text-[10px] font-bold">ACTIVE PRODUCTION</span>
          </div>
          <div class="mt-2 text-[11px] t-muted flex items-center gap-2 flex-wrap">
            <span>Kelas: <strong>${(activeCls?.classes || []).join(', ')}</strong></span>
            <span>Akurasi: <strong class="text-emerald-600">${Math.round((activeCls?.metrics?.accuracy || 0.95) * 100)}%</strong></span>
          </div>
        `;
      }

      if (activeYoloEl) {
        activeYoloEl.innerHTML = `
          <div class="flex items-center justify-between">
            <div>
              <strong class="text-xs text-blue-700 dark:text-blue-300 block">${activeYolo?.name || 'Default YOLO Vision'}</strong>
              <span class="text-[10px] t-muted">ID: ${activeYolo?.id} · Version: ${activeYolo?.version}</span>
            </div>
            <span class="pill green text-[10px] font-bold">ACTIVE PRODUCTION</span>
          </div>
          <div class="mt-2 text-[11px] t-muted flex items-center gap-2 flex-wrap">
            <span>Kelas: <strong>${(activeYolo?.classes || []).join(', ')}</strong></span>
            <span>mAP50: <strong class="text-blue-600">${Math.round((activeYolo?.metrics?.mAP50 || 0.94) * 100)}%</strong></span>
          </div>
        `;
      }

      if (totalModelsEl) totalModelsEl.textContent = allModels.length;
      if (stagedModelsEl) stagedModelsEl.textContent = staged.length;
      if (totalDatasetsEl && window.tmStudio?.datasetManager) {
        const proj = window.tmStudio.datasetManager.getActiveProject();
        totalDatasetsEl.textContent = `${proj?.samples?.length || 0} sampel (${proj?.classes?.length || 0} kelas)`;
      }
    }

    /* =========================================================================
     * 2. CLASSIFICATION STUDIO TAB
     * ========================================================================= */
    renderDatasetUI() {
      const container = document.getElementById('tm-classes-grid');
      const projNameEl = document.getElementById('tm-active-project-name');
      const valAlertEl = document.getElementById('tm-dataset-validation-alert');
      if (!window.tmStudio?.datasetManager) return;

      const proj = window.tmStudio.datasetManager.getActiveProject();
      if (!proj) return;

      if (projNameEl) {
        projNameEl.textContent = `${proj.name} (${proj.version})`;
      }

      const camInd = document.getElementById('tm-cam-indicator');
      if (camInd) {
        const hasCam = this.getActiveCameraCanvas() !== null;
        if (hasCam) {
          camInd.className = 'pill green text-[9px] uppercase font-bold flex items-center gap-1';
          camInd.innerHTML = '<i class="fas fa-video"></i><span>Kamera: Live</span>';
        } else {
          camInd.className = 'pill gray text-[9px] uppercase font-bold flex items-center gap-1';
          camInd.innerHTML = '<i class="fas fa-video-slash"></i><span>Kamera: Standby</span>';
        }
      }

      const val = window.tmStudio.datasetManager.validateDataset();
      if (valAlertEl) {
        if (!val.valid) {
          valAlertEl.classList.remove('hidden');
          valAlertEl.innerHTML = `<i class="fas fa-triangle-exclamation mr-1.5"></i><strong>Perhatian Dataset:</strong> ${val.issues.join(' | ')}`;
        } else {
          valAlertEl.classList.add('hidden');
        }
      }

      if (!container) return;
      container.innerHTML = proj.classes.map(cls => {
        const samples = proj.samples.filter(s => s.classId === cls.id || s.className === cls.name);
        const previewThumbs = samples.slice(-8).map(s => `
          <div class="relative group w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100">
            <img src="${s.dataUrl}" alt="Sample" class="w-full h-full object-cover">
            <button type="button" onclick="window.aiStudioUI.deleteSample('${s.id}')" class="absolute inset-0 bg-rose-600/80 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] transition-opacity" title="Hapus sampel">
              <i class="fas fa-trash"></i>
            </button>
          </div>
        `).join('');

        return `
          <div class="card p-4 flex flex-col justify-between border" style="border-color:var(--border)">
            <div>
              <div class="flex items-center justify-between mb-2">
                <span class="font-black text-xs text-indigo-700 dark:text-indigo-300 font-mono">${cls.name}</span>
                <span class="pill gray text-[10px] font-bold">${samples.length} Sampel</span>
              </div>
              <p class="text-[11px] t-muted mb-3">${cls.label || cls.name}</p>

              <!-- Thumbnail Preview Grid -->
              <div class="flex flex-wrap gap-1.5 mb-3 min-h-[50px] p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-800">
                ${previewThumbs || '<span class="text-[10px] t-muted italic self-center mx-auto">Belum ada gambar</span>'}
              </div>
            </div>

            <!-- Action Controls Per Class -->
            <div class="flex items-center gap-2 pt-2 border-t" style="border-color:var(--border)">
              <button type="button" onclick="window.aiStudioUI.captureWebcamSample('${cls.id}')" class="btn-primary !py-1.5 !px-2.5 text-[11px] flex-1 flex items-center justify-center gap-1" title="Ambil foto via webcam">
                <i class="fas fa-camera"></i><span>Capture</span>
              </button>
              <label class="btn-ghost !py-1.5 !px-2.5 text-[11px] border cursor-pointer flex items-center justify-center gap-1" title="Upload gambar dari komputer">
                <i class="fas fa-upload"></i>
                <input type="file" accept="image/*" multiple class="sr-only" onchange="window.aiStudioUI.handleFileUpload('${cls.id}', this.files)">
              </label>
              <button type="button" onclick="window.aiStudioUI.deleteClass('${cls.id}')" class="icon-btn text-rose-500 hover:text-rose-600 !w-7 !h-7" title="Hapus kelas">
                <i class="fas fa-trash text-xs"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    addClass() {
      const inp = document.getElementById('tm-new-class-name');
      const val = inp?.value?.trim();
      if (!val) {
        if (typeof showToast === 'function') showToast('Masukkan nama kelas baru!');
        return;
      }
      try {
        window.tmStudio.datasetManager.addClass(val);
        if (inp) inp.value = '';
        if (typeof showToast === 'function') showToast(`Kelas "${val}" berhasil ditambahkan.`);
      } catch (e) {
        if (typeof showToast === 'function') showToast(`Gagal: ${e.message}`);
      }
    }

    deleteClass(classId) {
      if (confirm('Yakin ingin menghapus kelas ini beserta seluruh sampel fotonya?')) {
        window.tmStudio.datasetManager.removeClass(classId);
        if (typeof showToast === 'function') showToast('Kelas berhasil dihapus.');
      }
    }

    deleteSample(sampleId) {
      window.tmStudio.datasetManager.removeSample(sampleId);
    }

    getActiveCameraCanvas() {
      // 1. Cek window.webcam dari Teachable Machine image
      if (typeof window !== 'undefined' && window.webcam && window.webcam.canvas) {
        return window.webcam.canvas;
      }
      // 2. Query canvas aktif di dalam container webcam Dashboard / AI Vision
      if (typeof document !== 'undefined') {
        const containerCanvas = document.querySelector('#webcam-container canvas');
        if (containerCanvas && (containerCanvas.width > 0 || containerCanvas.clientWidth > 0)) {
          return containerCanvas;
        }
        // 3. Query video di dalam container webcam Dashboard jika berupa video stream
        const containerVideo = document.querySelector('#webcam-container video');
        if (containerVideo && containerVideo.videoWidth > 0 && containerVideo.videoHeight > 0) {
          const c = document.createElement('canvas');
          c.width = containerVideo.videoWidth;
          c.height = containerVideo.videoHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(containerVideo, 0, 0, c.width, c.height);
          return c;
        }
        // 4. Video live capture YOLO jika sedang aktif
        const yoloVid = document.getElementById('yolo-capture-video');
        if (yoloVid && yoloVid.videoWidth > 0 && yoloVid.videoHeight > 0) {
          const c = document.createElement('canvas');
          c.width = yoloVid.videoWidth;
          c.height = yoloVid.videoHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(yoloVid, 0, 0, c.width, c.height);
          return c;
        }
        // 5. Studio internal stream jika aktif
        if (this.studioVideo && this.studioVideo.videoWidth > 0) {
          const c = document.createElement('canvas');
          c.width = this.studioVideo.videoWidth;
          c.height = this.studioVideo.videoHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(this.studioVideo, 0, 0, c.width, c.height);
          return c;
        }
      }
      return null;
    }

    captureWebcamSample(classId) {
      const canvas = this.getActiveCameraCanvas();
      if (!canvas) {
        if (typeof showToast === 'function') {
          showToast('Kamera belum aktif. Buka halaman Dashboard dan nyalakan AI Vision / Kamera terlebih dahulu!');
        }
        return;
      }
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        window.tmStudio.datasetManager.addSample(classId, dataUrl);
        if (typeof showToast === 'function') {
          showToast('Foto sampel berhasil diambil dari kamera!');
        }
      } catch (e) {
        console.warn('Capture sample error:', e);
        if (typeof showToast === 'function') {
          showToast('Gagal mengambil foto: ' + (e.message || e));
        }
      }
    }

    handleFileUpload(classId, files) {
      if (!files || !files.length) return;
      Array.from(files).forEach(file => {
        const reader = new FileReader();
        reader.onload = (e) => {
          window.tmStudio.datasetManager.addSample(classId, e.target.result);
        };
        reader.readAsDataURL(file);
      });
      if (typeof showToast === 'function') showToast(`${files.length} foto berhasil diunggah.`);
    }

    async startTraining() {
      const btnTrain = document.getElementById('tm-btn-start-training');
      const btnAbort = document.getElementById('tm-btn-abort-training');
      const epochsInp = document.getElementById('tm-train-epochs');
      const progressBox = document.getElementById('tm-training-progress-box');

      const epochs = epochsInp ? parseInt(epochsInp.value) : 20;

      if (btnTrain) btnTrain.disabled = true;
      if (btnAbort) btnAbort.classList.remove('hidden');
      if (progressBox) progressBox.classList.remove('hidden');

      try {
        if (typeof showToast === 'function') showToast(`Memulai training transfer learning (${epochs} epoch)...`);
        const result = await window.tmStudio.engine.trainModel({ epochs });
        if (typeof showToast === 'function') showToast('Training & Evaluasi selesai! Model tersimpan di Staging.');
        this.renderEvaluationResults(result.metrics);
      } catch (e) {
        if (typeof showToast === 'function') showToast(`Training dihentikan: ${e.message}`);
      } finally {
        if (btnTrain) btnTrain.disabled = false;
        if (btnAbort) btnAbort.classList.add('hidden');
      }
    }

    abortTraining() {
      if (window.tmStudio?.engine) {
        window.tmStudio.engine.abortTraining();
      }
    }

    handleTrainingEvent(ev) {
      const progressBar = document.getElementById('tm-train-progress-bar');
      const epochLabel = document.getElementById('tm-train-epoch-label');
      const metricsText = document.getElementById('tm-train-metrics-text');

      if (ev.event === 'epoch_end') {
        const { epoch, epochs, metrics } = ev.data;
        const pct = Math.round((epoch / epochs) * 100);
        if (progressBar) progressBar.style.width = `${pct}%`;
        if (epochLabel) epochLabel.textContent = `Epoch ${epoch} / ${epochs} (${pct}%)`;
        if (metricsText) {
          metricsText.textContent = `Loss: ${metrics.trainLoss} · Acc: ${(metrics.trainAcc * 100).toFixed(1)}% · Val Loss: ${metrics.valLoss} · Val Acc: ${(metrics.valAcc * 100).toFixed(1)}%`;
        }
      }
    }

    renderEvaluationResults(metrics) {
      const evalBox = document.getElementById('tm-evaluation-box');
      if (!evalBox || !metrics) return;

      evalBox.classList.remove('hidden');
      const accEl = document.getElementById('tm-eval-accuracy');
      const lossEl = document.getElementById('tm-eval-loss');
      const matrixEl = document.getElementById('tm-eval-confusion-matrix');

      if (accEl) accEl.textContent = `${((metrics.testAccuracy || metrics.trainAccuracy) * 100).toFixed(1)}%`;
      if (lossEl) lossEl.textContent = metrics.valLoss || metrics.trainLoss;

      if (matrixEl && metrics.confusionMatrix) {
        const matrix = metrics.confusionMatrix;
        matrixEl.innerHTML = `
          <table class="w-full text-center text-xs border-collapse">
            <thead>
              <tr class="border-b t-muted text-[10px]">
                <th class="p-1">Actual \\ Pred</th>
                ${matrix.map((_, i) => `<th class="p-1">Class ${i}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${matrix.map((row, r) => `
                <tr class="border-b border-slate-100 dark:border-slate-800">
                  <td class="font-bold p-1 text-[10px] text-left">Class ${r}</td>
                  ${row.map((val, c) => `
                    <td class="p-1 font-mono font-bold ${r === c ? 'bg-emerald-500/10 text-emerald-600' : 'text-slate-400'}">${val}</td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    }

    /* =========================================================================
     * 3. MODEL REGISTRY TAB
     * ========================================================================= */
    renderRegistryUI() {
      const container = document.getElementById('model-registry-list');
      if (!container || !window.modelRegistry) return;

      const models = window.modelRegistry.listModels();
      if (!models.length) {
        container.innerHTML = '<p class="text-xs t-muted italic p-4 text-center">Belum ada model yang terdaftar.</p>';
        return;
      }

      container.innerHTML = models.map(m => {
        const isActive = m.status === 'Active';
        const isStaged = m.status === 'Staging';
        const statusClass = isActive ? 'green' : (isStaged ? 'blue' : (m.status === 'Failed' ? 'red' : 'gray'));

        return `
          <div class="card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border ${isActive ? 'border-2 border-emerald-500 bg-emerald-500/5' : ''}" style="border-color:var(--border)">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="font-bold text-xs t-main">${m.name}</span>
                <span class="pill ${statusClass} text-[9px] uppercase font-bold">${m.status}</span>
                <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 t-muted">${m.type}</span>
              </div>
              <p class="text-[11px] t-muted">ID: <span class="font-mono">${m.id}</span> · Versi: <strong>${m.version}</strong> · Kelas: [${m.classes.join(', ')}]</p>
              <div class="text-[10px] t-muted flex items-center gap-3">
                <span>Dibuat: ${new Date(m.createdAt).toLocaleDateString('id-ID')}</span>
                <span>Format: ${m.format}</span>
                ${m.metrics?.accuracy ? `<span>Akurasi: <strong class="text-emerald-600">${Math.round(m.metrics.accuracy * 100)}%</strong></span>` : ''}
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              ${isStaged ? `
                <button type="button" onclick="window.aiStudioUI.activateModelToProduction('${m.id}')" class="btn-primary !py-1.5 !px-3 text-xs flex items-center gap-1.5 font-bold shadow-sm">
                  <i class="fas fa-rocket text-amber-300"></i><span>Aktifkan ke Produksi</span>
                </button>
              ` : ''}
              ${isActive ? `
                <button type="button" onclick="window.aiStudioUI.rollbackModel('${m.type}')" class="btn-ghost !py-1.5 !px-3 text-xs border text-amber-600 border-amber-500/30 flex items-center gap-1.5" title="Rollback ke model sebelumnya">
                  <i class="fas fa-rotate-left"></i><span>Rollback</span>
                </button>
              ` : ''}
              ${!isActive && !m.isSystemDefault ? `
                <button type="button" onclick="window.aiStudioUI.deleteModel('${m.id}')" class="icon-btn text-rose-500 hover:text-rose-600" title="Hapus model">
                  <i class="fas fa-trash text-xs"></i>
                </button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');
    }

    activateModelToProduction(modelId) {
      if (!window.modelRegistry) return;
      const model = window.modelRegistry.getModel(modelId);
      if (!model) return;

      const confirmMsg = `PENTING: Anda akan mengaktifkan model "${model.name}" (${model.version}) ke PIPELINE PRODUKSI.\n\n` +
        `Kelas yang dipelajari: ${model.classes.join(', ')}\n\n` +
        `Model saat ini akan disimpan sebagai riwayat dan dapat di-rollback kapan saja.\nLanjutkan aktivasi?`;

      if (confirm(confirmMsg)) {
        try {
          const res = window.modelRegistry.activateToProduction(modelId, { reason: 'Operator confirmed activation' });
          if (typeof showToast === 'function') {
            showToast(`Sukses: Model "${model.name}" aktif di pipeline produksi!`);
          }
          this.renderOverviewUI();
          this.renderRegistryUI();
        } catch (e) {
          if (typeof showToast === 'function') showToast(`Gagal aktivasi: ${e.message}`);
        }
      }
    }

    rollbackModel(type) {
      if (!window.modelRegistry) return;
      if (confirm('Yakin ingin me-rollback pipeline produksi ke model sebelumnya?')) {
        try {
          const res = window.modelRegistry.rollbackToPrevious(type);
          if (typeof showToast === 'function') {
            showToast(`Rollback sukses: Kembali ke model "${res.activeModel.name}".`);
          }
          this.renderOverviewUI();
          this.renderRegistryUI();
        } catch (e) {
          if (typeof showToast === 'function') showToast(`Rollback gagal: ${e.message}`);
        }
      }
    }

    deleteModel(modelId) {
      if (!window.modelRegistry) return;
      if (confirm('Yakin ingin menghapus model kandidat ini?')) {
        try {
          window.modelRegistry.deleteModel(modelId);
          if (typeof showToast === 'function') showToast('Model kandidat berhasil dihapus.');
          this.renderOverviewUI();
          this.renderRegistryUI();
        } catch (e) {
          if (typeof showToast === 'function') showToast(`Gagal: ${e.message}`);
        }
      }
    }
  }

  const uiInstance = new AIStudioUI();
  root.aiStudioUI = uiInstance;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AIStudioUI, aiStudioUI: uiInstance };
  }
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
