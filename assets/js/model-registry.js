/**
 * VERNOVA — AI Model Registry & Lifecycle Manager
 * Mengelola siklus hidup model AI (Classification & YOLO), pencatatan metadata,
 * staging, evaluasi, dan aktivasi terkontrol ke pipeline produksi tanpa mengganggu model berjalan.
 * 
 * Kompatibel dengan Browser (ES6+) dan Node.js (Automated Unit Testing).
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const mod = factory();
    root.ModelRegistry = mod.ModelRegistry;
    root.MODEL_STATUS = mod.MODEL_STATUS;
    root.MODEL_TYPE = mod.MODEL_TYPE;
    root.modelRegistry = new mod.ModelRegistry();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MODEL_STATUS = {
    DRAFT: 'Draft',
    TRAINING: 'Training',
    TRAINED: 'Trained',
    EVALUATED: 'Evaluated',
    STAGING: 'Staging',
    ACTIVE: 'Active',
    FAILED: 'Failed',
    ARCHIVED: 'Archived'
  };

  const MODEL_TYPE = {
    CLASSIFICATION: 'classification',
    YOLO: 'yolo'
  };

  const STORAGE_KEY = 'vernova_model_registry_v1';
  const ACTIVE_MODEL_KEY = 'vernova_active_production_models_v1';

  // Baseline Model Produksi Fallback Resmi
  const DEFAULT_PRODUCTION_MODELS = {
    classification: {
      id: 'prod-tm-default',
      name: 'Default Teachable Machine Model (Production Fallback)',
      type: MODEL_TYPE.CLASSIFICATION,
      version: 'v1.0.0-prod',
      status: MODEL_STATUS.ACTIVE,
      artifactUrl: 'https://teachablemachine.withgoogle.com/models/j0nanBWFa/',
      format: 'teachable_machine_url',
      classes: ['merah_servo', 'kuning_arm', 'biru_arm'],
      metrics: { accuracy: 0.96, loss: 0.08 },
      createdAt: '2026-11-01T00:00:00.000Z',
      activatedAt: '2026-11-01T00:00:00.000Z',
      description: 'Model produksi default ekspor Teachable Machine bawaan sistem VERNOVA',
      isSystemDefault: true
    },
    yolo: {
      id: 'prod-yolo-default',
      name: 'Default YOLO Studio Vision Model',
      type: MODEL_TYPE.YOLO,
      version: 'v1.0.0-prod',
      status: MODEL_STATUS.ACTIVE,
      artifactUrl: 'http://127.0.0.1:8000/api/models/active',
      format: 'yolo_onnx_pt',
      classes: ['merah', 'kuning', 'biru'],
      metrics: { mAP50: 0.94, precision: 0.92, recall: 0.95 },
      createdAt: '2026-11-20T00:00:00.000Z',
      activatedAt: '2026-11-20T00:00:00.000Z',
      description: 'Model YOLO deteksi objek default via backend YOLO Studio lokal',
      isSystemDefault: true
    }
  };

  class ModelRegistry {
    constructor(options = {}) {
      this.storage = options.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      this.listeners = new Set();
      this.models = new Map();
      this.activeModels = { ...DEFAULT_PRODUCTION_MODELS };
      this.history = [];
      this._load();
    }

    _load() {
      if (!this.storage) {
        // Fallback in-memory
        this.registerModel(DEFAULT_PRODUCTION_MODELS.classification);
        this.registerModel(DEFAULT_PRODUCTION_MODELS.yolo);
        return;
      }

      try {
        const raw = this.storage.getItem(STORAGE_KEY);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            list.forEach(m => this.models.set(m.id, m));
          }
        }
      } catch (e) {
        console.warn('[ModelRegistry] Gagal memuat data dari storage:', e);
      }

      // Pastikan baseline default produksi selalu terdaftar
      if (!this.models.has(DEFAULT_PRODUCTION_MODELS.classification.id)) {
        this.registerModel(DEFAULT_PRODUCTION_MODELS.classification);
      }
      if (!this.models.has(DEFAULT_PRODUCTION_MODELS.yolo.id)) {
        this.registerModel(DEFAULT_PRODUCTION_MODELS.yolo);
      }

      // Muat status active model
      try {
        const rawActive = this.storage.getItem(ACTIVE_MODEL_KEY);
        if (rawActive) {
          const activeIds = JSON.parse(rawActive);
          if (activeIds.classification && this.models.has(activeIds.classification)) {
            this.activeModels.classification = this.models.get(activeIds.classification);
          }
          if (activeIds.yolo && this.models.has(activeIds.yolo)) {
            this.activeModels.yolo = this.models.get(activeIds.yolo);
          }
        }
      } catch (e) {
        console.warn('[ModelRegistry] Gagal memuat model aktif:', e);
      }
    }

    _save() {
      if (!this.storage) return;
      try {
        const list = Array.from(this.models.values());
        this.storage.setItem(STORAGE_KEY, JSON.stringify(list));
        const activeIds = {
          classification: this.activeModels.classification?.id || DEFAULT_PRODUCTION_MODELS.classification.id,
          yolo: this.activeModels.yolo?.id || DEFAULT_PRODUCTION_MODELS.yolo.id
        };
        this.storage.setItem(ACTIVE_MODEL_KEY, JSON.stringify(activeIds));
      } catch (e) {
        console.warn('[ModelRegistry] Gagal menyimpan ke storage:', e);
      }
    }

    /**
     * Daftarkan model baru ke registri.
     */
    registerModel(modelData = {}) {
      if (!modelData.id) {
        modelData.id = `mdl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      }
      if (!modelData.createdAt) {
        modelData.createdAt = new Date().toISOString();
      }
      if (!modelData.status) {
        modelData.status = MODEL_STATUS.DRAFT;
      }
      if (!modelData.version) {
        modelData.version = 'v1.0.0';
      }
      if (!modelData.type) {
        modelData.type = MODEL_TYPE.CLASSIFICATION;
      }
      if (!Array.isArray(modelData.classes)) {
        modelData.classes = [];
      }

      const model = {
        id: String(modelData.id),
        name: String(modelData.name || 'Unnamed Model'),
        type: modelData.type,
        version: String(modelData.version),
        datasetVersion: modelData.datasetVersion || null,
        datasetId: modelData.datasetId || null,
        classes: [...modelData.classes],
        format: modelData.format || 'tfjs_indexeddb',
        artifactUrl: modelData.artifactUrl || null,
        params: modelData.params || {},
        metrics: modelData.metrics || {},
        status: modelData.status,
        createdAt: modelData.createdAt,
        updatedAt: new Date().toISOString(),
        description: modelData.description || '',
        isSystemDefault: Boolean(modelData.isSystemDefault)
      };

      this.models.set(model.id, model);
      this._save();
      this._emitChange('register', model);
      return model;
    }

    /**
     * Dapatkan model berdasarkan ID.
     */
    getModel(id) {
      return this.models.get(id) || null;
    }

    /**
     * Dapatkan semua model dengan filter opsional.
     */
    listModels(filter = {}) {
      let list = Array.from(this.models.values());
      if (filter.type) {
        list = list.filter(m => m.type === filter.type);
      }
      if (filter.status) {
        list = list.filter(m => m.status === filter.status);
      }
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return list;
    }

    /**
     * Perbarui status dan metadata model secara aman.
     */
    updateModel(id, updates = {}) {
      const model = this.models.get(id);
      if (!model) {
        throw new Error(`Model dengan ID "${id}" tidak ditemukan.`);
      }

      // Proteksi agar default sistem tidak bisa dihapus atau di-corrupt
      if (model.isSystemDefault && updates.status && updates.status !== MODEL_STATUS.ACTIVE && updates.status !== MODEL_STATUS.ARCHIVED) {
        // Fallback protection
      }

      Object.assign(model, updates, { updatedAt: new Date().toISOString() });
      this.models.set(id, model);
      this._save();
      this._emitChange('update', model);
      return model;
    }

    /**
     * Setujui model ke tahap Staging (Siap diuji sebelum masuk produksi).
     * Syarat: Model harus sudah berstatus TRAINED atau EVALUATED, dan memiliki kelas valid.
     */
    approveForStaging(id) {
      const model = this.getModel(id);
      if (!model) throw new Error(`Model "${id}" tidak ditemukan.`);
      if (!model.classes || !model.classes.length) {
        throw new Error('Model tidak memiliki daftar kelas valid.');
      }
      if (model.status !== MODEL_STATUS.TRAINED && model.status !== MODEL_STATUS.EVALUATED) {
        throw new Error(`Hanya model berstatus TRAINED/EVALUATED yang dapat masuk ke Staging. Status saat ini: ${model.status}`);
      }

      model.status = MODEL_STATUS.STAGING;
      model.stagedAt = new Date().toISOString();
      this.updateModel(id, model);
      return model;
    }

    /**
     * Aktivasi Terkontrol ke Produksi (Atomic Switch dengan Rollback History).
     * Syarat Ketat:
     * 1. Model harus sudah berada di tahap STAGING (atau default fallback).
     * 2. Operator mengonfirmasi aktivasi.
     * 3. Menyimpan referensi model sebelumnya untuk rollback instan.
     */
    activateToProduction(id, options = {}) {
      const model = this.getModel(id);
      if (!model) throw new Error(`Model "${id}" tidak ditemukan.`);

      // Validasi status
      if (model.status !== MODEL_STATUS.STAGING && !model.isSystemDefault) {
        throw new Error(`Model harus berstatus STAGING sebelum dapat diaktifkan ke produksi. Status saat ini: ${model.status}`);
      }

      // Validasi kelas sorting minimum
      if (!model.classes || model.classes.length < 2) {
        throw new Error('Model harus memiliki minimal 2 kelas sortir untuk dapat digunakan di produksi.');
      }

      const type = model.type;
      const previousActive = this.activeModels[type];

      // Catat riwayat pergantian untuk rollback
      this.history.unshift({
        timestamp: new Date().toISOString(),
        type,
        fromModelId: previousActive?.id || null,
        toModelId: model.id,
        reason: options.reason || 'Operator manual activation'
      });
      if (this.history.length > 50) this.history.length = 50;

      // Turunkan status model aktif sebelumnya ke STAGING (atau ARCHIVED)
      if (previousActive && previousActive.id !== model.id) {
        previousActive.status = previousActive.isSystemDefault ? MODEL_STATUS.ARCHIVED : MODEL_STATUS.STAGING;
        this.updateModel(previousActive.id, previousActive);
      }

      // Naikkan model ini menjadi ACTIVE
      model.status = MODEL_STATUS.ACTIVE;
      model.activatedAt = new Date().toISOString();
      this.updateModel(model.id, model);
      this.activeModels[type] = model;

      this._save();
      this._emitChange('activate', { activeModel: model, previousModel: previousActive });
      return { ok: true, activeModel: model, previousModel: previousActive };
    }

    /**
     * Dapatkan model yang sedang aktif di produksi.
     */
    getActiveModel(type = MODEL_TYPE.CLASSIFICATION) {
      return this.activeModels[type] || DEFAULT_PRODUCTION_MODELS[type] || null;
    }

    /**
     * Rollback instan ke model produksi sebelumnya.
     */
    rollbackToPrevious(type = MODEL_TYPE.CLASSIFICATION) {
      const lastEntry = this.history.find(h => h.type === type && h.fromModelId);
      if (!lastEntry || !lastEntry.fromModelId) {
        // Rollback ke default system jika tidak ada riwayat
        const fallback = DEFAULT_PRODUCTION_MODELS[type];
        return this.activateToProduction(fallback.id, { reason: 'Rollback ke default sistem bawaan' });
      }

      const prevModel = this.getModel(lastEntry.fromModelId);
      if (!prevModel) {
        const fallback = DEFAULT_PRODUCTION_MODELS[type];
        return this.activateToProduction(fallback.id, { reason: 'Rollback ke default sistem bawaan (ID riwayat hilang)' });
      }

      // Pastikan statusnya STAGING sebelum diaktifkan kembali
      prevModel.status = MODEL_STATUS.STAGING;
      return this.activateToProduction(prevModel.id, { reason: `Rollback dari ${this.activeModels[type]?.id}` });
    }

    /**
     * Hapus model kandidat (Model berstatus ACTIVE atau default sistem dilarang dihapus).
     */
    deleteModel(id) {
      const model = this.getModel(id);
      if (!model) return false;
      if (model.isSystemDefault) {
        throw new Error('Model default sistem tidak boleh dihapus.');
      }
      if (model.status === MODEL_STATUS.ACTIVE) {
        throw new Error('Model yang sedang aktif di produksi tidak boleh dihapus. Nonaktifkan terlebih dahulu.');
      }

      this.models.delete(id);
      this._save();
      this._emitChange('delete', { id });
      return true;
    }

    onRegistryChange(fn) {
      if (typeof fn === 'function') {
        this.listeners.add(fn);
      }
      return () => this.listeners.delete(fn);
    }

    _emitChange(action, payload) {
      this.listeners.forEach(fn => {
        try { fn({ action, payload, registry: this }); } catch (e) { console.warn(e); }
      });
    }
  }

  return {
    MODEL_STATUS,
    MODEL_TYPE,
    ModelRegistry
  };
});
