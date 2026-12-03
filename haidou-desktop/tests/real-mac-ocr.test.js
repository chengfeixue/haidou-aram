'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_ROIS } = require('../src/main/config-store');
const { buildAugmentIndex, matchThreeSlots } = require('../src/shared/augment-matcher');

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../web/data/catalog.json'), 'utf-8'),
);
const index = buildAugmentIndex(catalog);

test('end-to-end macOS Apple Vision OCR recognizes 3 Chinese augment cards accurately', {
  skip: process.platform !== 'darwin',
}, () => {
  const binPath = path.resolve(__dirname, '../bin/mac-ocr');
  assert.ok(fs.existsSync(binPath), 'bin/mac-ocr must be compiled first');

  const tmpPng = path.join(os.tmpdir(), `haidou-ocr-e2e-${process.pid}.png`);
  const tmpSwift = path.join(os.tmpdir(), `haidou-gen-img-${process.pid}.swift`);

  // Render a realistic 1600x900 ARAM Mayhem 3-card augment image with CoreGraphics + AppKit
  fs.writeFileSync(
    tmpSwift,
    `import AppKit
let w = 1600, h = 900
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor(calibratedRed: 0.04, green: 0.07, blue: 0.13, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: w, height: h).fill()

let cards: [(CGFloat, String)] = [(344, "珠光护手"), (669, "关键暴击"), (992, "歌利亚巨人")]
let para = NSMutableParagraphStyle()
para.alignment = .center
let attrs: [NSAttributedString.Key: Any] = [
  .font: NSFont(name: "PingFangSC-Semibold", size: 34) ?? NSFont.boldSystemFont(ofSize: 34),
  .foregroundColor: NSColor.white,
  .paragraphStyle: para
]
for (x, title) in cards {
  NSColor(calibratedRed: 0.08, green: 0.13, blue: 0.22, alpha: 1).setFill()
  NSRect(x: x, y: 260, width: 264, height: 400).fill()
  // AppKit origin is bottom-left: y=0.37..0.455 from top -> y=490..567 from bottom
  (title as NSString).draw(in: NSRect(x: x, y: 505, width: 264, height: 55), withAttributes: attrs)
}
NSGraphicsContext.restoreGraphicsState()
let png = rep.representation(using: .png, properties: [:])!
try! png.write(to: URL(fileURLWithPath: "${tmpPng}"))
`,
  );

  try {
    execFileSync('swift', [tmpSwift], { stdio: 'pipe' });
    const out = execFileSync(binPath, [tmpPng, JSON.stringify(DEFAULT_ROIS)], {
      encoding: 'utf-8',
    });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.error ?? null, null);
    assert.equal(parsed.texts.length, 3);
    assert.ok(parsed.elapsedMs < 3000, `OCR took too long: ${parsed.elapsedMs}ms`);
    console.log(`  [mac-ocr e2e] elapsed=${parsed.elapsedMs}ms texts=${JSON.stringify(parsed.texts)}`);

    const matches = matchThreeSlots(parsed.texts, index);
    assert.deepEqual(
      matches.map((m) => m?.name),
      ['珠光护手', '关键暴击', '歌利亚巨人'],
      `Raw OCR texts were: ${JSON.stringify(parsed.texts)}`,
    );
  } finally {
    if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
    if (fs.existsSync(tmpSwift)) fs.unlinkSync(tmpSwift);
  }
});
