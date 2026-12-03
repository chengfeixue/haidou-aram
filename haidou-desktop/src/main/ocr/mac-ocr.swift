import Foundation
import CoreGraphics
import ImageIO
import Vision

struct Roi: Decodable {
    let x: Double
    let y: Double
    let w: Double
    let h: Double
}

struct OcrRequest: Decodable {
    let imagePath: String
    let rois: [Roi]
}

struct OcrResponse: Encodable {
    let texts: [String]
    let elapsedMs: Int
    let error: String?
}

func recognizeImage(_ cgImage: CGImage) -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = false

    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    do {
        try handler.perform([request])
    } catch {
        return ""
    }

    guard let observations = request.results else { return "" }
    let lines = observations.compactMap { $0.topCandidates(1).first?.string }
    return lines.joined(separator: "\n")
}

func processRequest(_ req: OcrRequest) -> OcrResponse {
    let start = DispatchTime.now()
    let url = URL(fileURLWithPath: req.imagePath)
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
          let fullImage = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
        return OcrResponse(texts: [], elapsedMs: 0, error: "Failed to load image: \(req.imagePath)")
    }

    let W = Double(fullImage.width)
    let H = Double(fullImage.height)
    var texts: [String] = []

    for roi in req.rois {
        let rx = max(0.0, min(W - 2.0, (roi.x * W).rounded()))
        let ry = max(0.0, min(H - 2.0, (roi.y * H).rounded()))
        let rw = max(2.0, min(W - rx, (roi.w * W).rounded()))
        let rh = max(2.0, min(H - ry, (roi.h * H).rounded()))
        let rect = CGRect(x: rx, y: ry, width: rw, height: rh)
        if let cropped = fullImage.cropping(to: rect) {
            texts.append(recognizeImage(cropped))
        } else {
            texts.append("")
        }
    }

    let elapsed = Int((DispatchTime.now().uptimeNanoseconds - start.uptimeNanoseconds) / 1_000_000)
    return OcrResponse(texts: texts, elapsedMs: elapsed, error: nil)
}

func emit(_ response: OcrResponse) {
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(response), let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

let args = CommandLine.arguments
if args.count >= 2 && args[1] == "--stdin" {
    print("{\"ready\":true}")
    fflush(stdout)
    while let line = readLine() {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { continue }
        guard let data = trimmed.data(using: .utf8),
              let req = try? JSONDecoder().decode(OcrRequest.self, from: data) else {
            emit(OcrResponse(texts: [], elapsedMs: 0, error: "Invalid JSON request"))
            continue
        }
        emit(processRequest(req))
    }
} else if args.count >= 3 {
    let imgPath = args[1]
    guard let roiData = args[2].data(using: .utf8),
          let rois = try? JSONDecoder().decode([Roi].self, from: roiData) else {
        emit(OcrResponse(texts: [], elapsedMs: 0, error: "Invalid ROIs JSON"))
        exit(1)
    }
    emit(processRequest(OcrRequest(imagePath: imgPath, rois: rois)))
} else {
    emit(OcrResponse(texts: [], elapsedMs: 0, error: "Usage: mac-ocr --stdin | mac-ocr <imagePath> <roisJson>"))
    exit(1)
}
