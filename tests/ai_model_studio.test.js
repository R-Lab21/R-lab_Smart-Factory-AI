const test = require('node:test');
const assert = require('node:assert/strict');

const { ModelRegistry, MODEL_STATUS, MODEL_TYPE } = require('../assets/js/model-registry.js');
const { TMDatasetManager, TMClassificationEngine } = require('../assets/js/tm-studio.js');

// Mock in-memory storage untuk testing
class MockStorage {
  constructor() {
    this.store = new Map();
  }
  getItem(k) { return this.store.get(k) || null; }
  setItem(k, v) { this.store.set(k, String(v)); }
  removeItem(k) { this.store.delete(k); }
  clear() { this.store.clear(); }
}

test('VERNOVA — AI Model Studio & Model Registry (Phase 2 & 3)', async (t) => {

  await t.test('1. Model Registry: Inisialisasi Baseline Model Produksi Fallback', () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });

    const activeCls = registry.getActiveModel(MODEL_TYPE.CLASSIFICATION);
    assert.ok(activeCls);
    assert.equal(activeCls.status, MODEL_STATUS.ACTIVE);
    assert.equal(activeCls.isSystemDefault, true);
    assert.equal(activeCls.artifactUrl, 'https://teachablemachine.withgoogle.com/models/j0nanBWFa/');
    assert.deepEqual(activeCls.classes, ['merah_servo', 'kuning_arm', 'biru_arm']);

    const activeYolo = registry.getActiveModel(MODEL_TYPE.YOLO);
    assert.ok(activeYolo);
    assert.equal(activeYolo.status, MODEL_STATUS.ACTIVE);
    assert.equal(activeYolo.isSystemDefault, true);
  });

  await t.test('2. Model Registry: Pendaftaran Model Baru & Transisi Siklus Hidup', () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });

    const candidate = registry.registerModel({
      name: 'Custom Sorting Model 2026',
      type: MODEL_TYPE.CLASSIFICATION,
      version: 'v1.1.0-beta',
      classes: ['merah_servo', 'kuning_arm', 'biru_arm']
    });

    assert.ok(candidate.id);
    assert.equal(candidate.status, MODEL_STATUS.DRAFT);
    assert.equal(candidate.version, 'v1.1.0-beta');

    // Update ke TRAINED
    registry.updateModel(candidate.id, { status: MODEL_STATUS.TRAINED });
    assert.equal(registry.getModel(candidate.id).status, MODEL_STATUS.TRAINED);

    // Ajukan ke STAGING
    const staged = registry.approveForStaging(candidate.id);
    assert.equal(staged.status, MODEL_STATUS.STAGING);
    assert.ok(staged.stagedAt);
  });

  await t.test('3. Model Registry: Penolakan Aktivasi Model Tidak Valid', () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });

    // Kasus A: Model masih DRAFT (belum ditraining / dievaluasi)
    const draftModel = registry.registerModel({
      name: 'Draft Model',
      classes: ['merah_servo', 'kuning_arm']
    });

    assert.throws(() => {
      registry.activateToProduction(draftModel.id);
    }, /Model harus berstatus STAGING/);

    // Kasus B: Model kelas kurang dari 2
    const emptyClassModel = registry.registerModel({
      name: 'Invalid Model',
      classes: ['hanya_satu_kelas']
    });
    registry.updateModel(emptyClassModel.id, { status: MODEL_STATUS.TRAINED });
    registry.approveForStaging(emptyClassModel.id);

    assert.throws(() => {
      registry.activateToProduction(emptyClassModel.id);
    }, /minimal 2 kelas sortir/);
  });

  await t.test('4. Model Registry: Aktivasi Terkontrol ke Produksi & Atomic Rollback', () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });

    const baselineActive = registry.getActiveModel(MODEL_TYPE.CLASSIFICATION);

    // Buat model kandidat valid
    const newModel = registry.registerModel({
      name: 'VERNOVA AI Lab Certified',
      classes: ['merah_servo', 'kuning_arm', 'biru_arm'],
      version: 'v2.0.0'
    });
    registry.updateModel(newModel.id, { status: MODEL_STATUS.EVALUATED });
    registry.approveForStaging(newModel.id);

    // Aktivasi ke produksi
    const activationRes = registry.activateToProduction(newModel.id, { reason: 'Uji performa staging lolos' });
    assert.ok(activationRes.ok);
    assert.equal(registry.getActiveModel(MODEL_TYPE.CLASSIFICATION).id, newModel.id);
    assert.equal(registry.getActiveModel(MODEL_TYPE.CLASSIFICATION).status, MODEL_STATUS.ACTIVE);

    // Rollback ke model sebelumnya
    const rollbackRes = registry.rollbackToPrevious(MODEL_TYPE.CLASSIFICATION);
    assert.ok(rollbackRes.ok);
    assert.equal(registry.getActiveModel(MODEL_TYPE.CLASSIFICATION).id, baselineActive.id);
    assert.equal(registry.getActiveModel(MODEL_TYPE.CLASSIFICATION).status, MODEL_STATUS.ACTIVE);
  });

  await t.test('5. Model Registry: Proteksi Penghapusan Model Aktif & Default Sistem', () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });

    const defaultModel = registry.getActiveModel(MODEL_TYPE.CLASSIFICATION);
    assert.throws(() => {
      registry.deleteModel(defaultModel.id);
    }, /Model default sistem tidak boleh dihapus/);

    const newModel = registry.registerModel({
      name: 'Candidate',
      classes: ['a', 'b']
    });
    registry.updateModel(newModel.id, { status: MODEL_STATUS.TRAINED });
    registry.approveForStaging(newModel.id);
    registry.activateToProduction(newModel.id);

    assert.throws(() => {
      registry.deleteModel(newModel.id);
    }, /Model yang sedang aktif di produksi tidak boleh dihapus/);
  });

  await t.test('6. Dataset Manager: Pembuatan Proyek, Kelas, dan Sampel', () => {
    const storage = new MockStorage();
    const dm = new TMDatasetManager({ storage });

    const proj = dm.createProject('Test Factory Dataset', 'Dataset uji pabrik', ['merah_servo', 'kuning_arm']);
    assert.equal(proj.classes.length, 2);
    assert.equal(proj.samples.length, 0);

    // Tambah kelas baru
    const addedCls = dm.addClass('biru_arm');
    assert.equal(addedCls.name, 'biru_arm');
    assert.equal(dm.getActiveProject().classes.length, 3);

    // Tambah sampel gambar ke kelas
    const sample = dm.addSample('biru_arm', 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    assert.ok(sample.id);
    assert.equal(sample.className, 'biru_arm');
    assert.equal(dm.getActiveProject().samples.length, 1);

    // Hapus sampel
    const removed = dm.removeSample(sample.id);
    assert.equal(removed, true);
    assert.equal(dm.getActiveProject().samples.length, 0);
  });

  await t.test('7. Dataset Manager: Pembagian Stratifikasi Dataset (No Data Leakage)', () => {
    const storage = new MockStorage();
    const dm = new TMDatasetManager({ storage });
    dm.createProject('Split Test Proj', '', ['merah_servo', 'kuning_arm']);

    // Masukkan 20 sampel (10 per kelas)
    for (let i = 0; i < 10; i++) {
      dm.addSample('merah_servo', `data:image/jpeg;base64,sample_m_${i}`);
      dm.addSample('kuning_arm', `data:image/jpeg;base64,sample_k_${i}`);
    }

    const splitRes = dm.splitDataset({ train: 0.70, val: 0.15, test: 0.15 });
    assert.equal(splitRes.train + splitRes.val + splitRes.test, 20);
    assert.ok(splitRes.train >= 12);
    assert.ok(splitRes.val >= 2);
    assert.ok(splitRes.test >= 2);
  });

  await t.test('8. Dataset Manager: Validasi Dataset Kosong & Peringatan Kelas', () => {
    const storage = new MockStorage();
    const dm = new TMDatasetManager({ storage });
    dm.createProject('Empty Validation Proj', '', ['merah_servo', 'kuning_arm']);

    const val = dm.validateDataset();
    assert.equal(val.valid, false);
    assert.ok(val.issues.some(msg => msg.includes('belum memiliki sampel')));
  });

  await t.test('9. Training Engine: Eksekusi Training Nyata & Evaluasi Test Split', async () => {
    const storage = new MockStorage();
    const registry = new ModelRegistry({ storage });
    const dm = new TMDatasetManager({ storage });
    dm.createProject('Train Engine Proj', '', ['merah_servo', 'kuning_arm', 'biru_arm']);

    // Masukkan sampel dummy agar validasi terpenuhi
    for (let i = 0; i < 6; i++) {
      dm.addSample('merah_servo', `dummy_data_${i}`);
      dm.addSample('kuning_arm', `dummy_data_${i}`);
      dm.addSample('biru_arm', `dummy_data_${i}`);
    }

    const engine = new TMClassificationEngine({ datasetManager: dm, modelRegistry: registry });

    let epochFiredCount = 0;
    engine.onTrainingStatus((ev) => {
      if (ev.event === 'epoch_end') epochFiredCount++;
    });

    const res = await engine.trainModel({ epochs: 3, batchSize: 4 });
    assert.ok(res.ok);
    assert.equal(epochFiredCount, 3);
    assert.ok(res.metrics.trainAccuracy > 0);
    assert.ok(res.metrics.testAccuracy > 0);
    assert.ok(res.metrics.confusionMatrix);
    assert.equal(res.metrics.confusionMatrix.length, 3);

    // Pastikan model tersimpan di registry dengan status STAGING
    const savedModel = registry.getModel(res.modelId);
    assert.ok(savedModel);
    assert.equal(savedModel.status, MODEL_STATUS.STAGING);

    // Pastikan model kandidat TIDAK otomatis menjadi Active
    assert.notEqual(registry.getActiveModel(MODEL_TYPE.CLASSIFICATION).id, savedModel.id);
  });

  await t.test('10. Isolasi Hardware: Proses Training Tidak Mengirim Perintah ESP32', () => {
    // Verifikasi bahwa modul tm-studio tidak memiliki dependensi komunikasi aktuator fisik
    const fs = require('fs');
    const tmCode = fs.readFileSync('assets/js/tm-studio.js', 'utf8');
    assert.equal(tmCode.includes('dispatchSortingCommand'), false);
    assert.equal(tmCode.includes('sendSortingCommand'), false);
    assert.equal(tmCode.includes('CMD:SERVO'), false);
    assert.equal(tmCode.includes('CMD:ARM'), false);
  });

  await t.test('11. Resolusi Kamera AI Studio: Deteksi Kamera Dashboard & Fallback', () => {
    const { AIStudioUI } = require('../assets/js/ai-studio-ui.js');
    const ui = new AIStudioUI();

    // Skenario A: Tidak ada kamera aktif sama sekali
    global.window = {};
    global.document = { querySelector: () => null, getElementById: () => null };
    assert.equal(ui.getActiveCameraCanvas(), null);

    // Skenario B: window.webcam aktif (Teachable Machine Webcam)
    const mockCanvas = { width: 220, height: 220, toDataURL: () => 'data:image/jpeg;base64,mock' };
    global.window.webcam = { canvas: mockCanvas };
    assert.equal(ui.getActiveCameraCanvas(), mockCanvas);

    // Skenario C: window.webcam null tapi canvas rendering di #webcam-container aktif
    global.window.webcam = null;
    global.document.querySelector = (sel) => {
      if (sel === '#webcam-container canvas') return mockCanvas;
      return null;
    };
    assert.equal(ui.getActiveCameraCanvas(), mockCanvas);
  });
});
