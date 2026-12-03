'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { DEFAULT_ROIS, DEFAULT_ROIS_4 } = require('./config-store');
const { matchSlots } = require('../shared/augment-matcher');

function resolveUnpackedPath(relativePath) {
  const base = path.resolve(__dirname, '../..', relativePath);
  return base.replace('app.asar', 'app.asar.unpacked');
}

/**
 * Persistent stdin/stdout JSON-line worker wrapping either Windows WinRT OCR or macOS Vision OCR.
 */
class NativeOcrWorker {
  constructor() {
    this.proc = null;
    this.rl = null;
    this.readyPromise = null;
    this.pending = [];
    this.platform = process.platform;
  }

  _start() {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise((resolve, reject) => {
      let cmd;
      let args;
      if (this.platform === 'win32') {
        const scriptPath = resolveUnpackedPath('src/main/ocr/win-ocr.ps1');
        cmd = 'powershell.exe';
        args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
      } else if (this.platform === 'darwin') {
        const binPath = resolveUnpackedPath('bin/mac-ocr');
        if (!fs.existsSync(binPath)) {
          this.readyPromise = null;
          return reject(new Error(`mac-ocr binary not found at ${binPath}. Run npm run build:mac-ocr.`));
        }
        cmd = binPath;
        args = ['--stdin'];
      } else {
        this.readyPromise = null;
        return reject(new Error(`Unsupported OCR platform: ${this.platform}`));
      }

      const proc = spawn(cmd, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc = proc;

      let readyResolved = false;
      const rl = readline.createInterface({ input: proc.stdout });
      this.rl = rl;

      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg;
        try {
          msg = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (!readyResolved) {
          readyResolved = true;
          if (msg.error) {
            this.stop();
            reject(new Error(msg.error));
          } else {
            resolve();
          }
          return;
        }
        const next = this.pending.shift();
        if (next) next.resolve(msg);
      });

      proc.on('exit', (code) => {
        const err = new Error(`OCR worker exited (code ${code})`);
        if (!readyResolved) {
          readyResolved = true;
          reject(err);
        }
        while (this.pending.length) {
          this.pending.shift().reject(err);
        }
        this.proc = null;
        this.rl = null;
        this.readyPromise = null;
      });

      proc.on('error', (err) => {
        if (!readyResolved) {
          readyResolved = true;
          reject(err);
        }
        this.stop();
      });
    });

    return this.readyPromise;
  }

  async recognize(imagePath, rois) {
    await this._start();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pending.findIndex((p) => p.resolve === resolve);
        if (idx >= 0) this.pending.splice(idx, 1);
        reject(new Error('OCR request timeout'));
      }, 8000);

      this.pending.push({
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      try {
        this.proc.stdin.write(`${JSON.stringify({ imagePath, rois })}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.pop();
        reject(err);
      }
    });
  }

  stop() {
    try {
      this.rl?.close();
      this.proc?.kill();
    } catch {
      // Ignore
    }
    this.proc = null;
    this.rl = null;
    this.readyPromise = null;
  }
}

class OcrEngine {
  constructor({ getConfig, getAugmentIndex }) {
    this.getConfig = getConfig;
    this.getAugmentIndex = getAugmentIndex;
    this.worker = new NativeOcrWorker();
    this.tmpFramePath = path.join(os.tmpdir(), `haidou-frame-${process.pid}.png`);
    this.busy = false;
  }

  /**
   * Capture target display via Electron desktopCapturer and save PNG to temp path.
   */
  async captureScreenPng(desktopCapturer, screen, displayId = null) {
    const displays = screen.getAllDisplays();
    const targetDisplay =
      displays.find((d) => String(d.id) === String(displayId)) || screen.getPrimaryDisplay();

    // Cap capture width at 1920px for blazing fast OCR while keeping crisp game fonts
    const scale = Math.min(1, 1920 / Math.max(1, targetDisplay.size.width * targetDisplay.scaleFactor));
    const width = Math.round(targetDisplay.size.width * targetDisplay.scaleFactor * scale);
    const height = Math.round(targetDisplay.size.height * targetDisplay.scaleFactor * scale);

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
    });

    const source =
      sources.find((s) => String(s.display_id) === String(targetDisplay.id)) || sources[0];
    if (!source) throw new Error('未能获取屏幕采集源（macOS 请检查系统设置 -> 隐私与安全性 -> 录屏权限）');

    const pngBuffer = source.thumbnail.toPNG();
    if (!pngBuffer || pngBuffer.length < 100) {
      throw new Error('屏幕截屏为空，请检查系统屏幕录制权限');
    }
    fs.writeFileSync(this.tmpFramePath, pngBuffer);
    return {
      imagePath: this.tmpFramePath,
      dataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
      display: targetDisplay,
    };
  }

  async _recognizeWithRois(imagePath, rois, index) {
    const res = await this.worker.recognize(imagePath, rois);
    if (res.error) throw new Error(res.error);
    const rawTexts = Array.isArray(res.texts) ? res.texts : [];
    const matches = matchSlots(rawTexts, index);
    const matched = matches.filter(Boolean);
    const avgConfidence = matched.length
      ? matched.reduce((sum, m) => sum + (m.confidence || 0), 0) / matched.length
      : 0;
    return {
      rawTexts,
      matches,
      matchedCount: matched.length,
      slotCount: rois.length,
      rois,
      avgConfidence,
      elapsedMs: res.elapsedMs ?? 0,
      timestamp: Date.now(),
    };
  }

  async recognizeImageFile(imagePath, roisOverride = null) {
    const index = this.getAugmentIndex();

    // Explicit ROIs (e.g. from Calibrator testing a specific 3-card or 4-card set)
    if (Array.isArray(roisOverride) && roisOverride.length > 0) {
      const res = await this._recognizeWithRois(imagePath, roisOverride, index);
      const { avgConfidence: _drop, ...out } = res;
      return out;
    }

    // Auto mode: run standard 3-card ROIs first (zero extra latency on normal 3-card rounds).
    // If < 3 matches, also check 4-card region/portal layout on the exact same frame and pick the better fit.
    const cfg = this.getConfig() || {};
    const rois3 = Array.isArray(cfg.rois) && cfg.rois.length === 3 ? cfg.rois : DEFAULT_ROIS;
    const rois4 = Array.isArray(cfg.rois4) && cfg.rois4.length === 4 ? cfg.rois4 : DEFAULT_ROIS_4;

    const res3 = await this._recognizeWithRois(imagePath, rois3, index);
    if (res3.matchedCount >= 3) {
      const { avgConfidence: _drop, ...out } = res3;
      return out;
    }

    const res4 = await this._recognizeWithRois(imagePath, rois4, index);
    const totalElapsedMs = (res3.elapsedMs || 0) + (res4.elapsedMs || 0);
    const prefer4 =
      res4.matchedCount > res3.matchedCount ||
      (res4.matchedCount === res3.matchedCount &&
        res4.matchedCount > 0 &&
        res4.avgConfidence > res3.avgConfidence);

    const winner = prefer4 ? res4 : res3;
    const { avgConfidence: _drop, ...out } = winner;
    return {
      ...out,
      elapsedMs: totalElapsedMs,
      timestamp: Date.now(),
    };
  }

  async scanScreen(desktopCapturer, screen) {
    if (this.busy) return null;
    this.busy = true;
    try {
      const cfg = this.getConfig();
      const captured = await this.captureScreenPng(desktopCapturer, screen, cfg.displayId);
      return await this.recognizeImageFile(captured.imagePath);
    } finally {
      this.busy = false;
    }
  }

  stop() {
    this.worker.stop();
    try {
      if (fs.existsSync(this.tmpFramePath)) fs.unlinkSync(this.tmpFramePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

module.exports = { OcrEngine, NativeOcrWorker };
