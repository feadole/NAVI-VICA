import ExpoModulesCore
import Foundation
import CoreGraphics
import ImageIO
import onnxruntime_objc

private let side = 640
private let area = side * side
private let count = 8400
private enum DetectionError: Error { case invalidInput, invalidOutput }

public final class VicaObjectsModule: Module {
  private let queue = DispatchQueue(label: "app.navivica.objects", qos: .userInitiated)
  private var environment: ORTEnv?
  private var session: ORTSession?

  public func definition() -> ModuleDefinition {
    Name("VicaObjects")

    AsyncFunction("detect") { (model: String, jpeg: String, aspect: Double) throws -> [String: Any] in
      try autoreleasepool {
        try self.scan(model: model, jpeg: jpeg, aspect: aspect)
      }
    }.runOnQueue(queue)

    AsyncFunction("release") {
      self.session = nil
      self.environment = nil
    }.runOnQueue(queue)
  }

  private func detector(_ model: String) throws -> ORTSession {
    if let session = session { return session }
    guard let url = URL(string: model), url.isFileURL,
          url.lastPathComponent == "vica-yolov9t-619a8a29.onnx" else {
      throw DetectionError.invalidInput
    }
    let env = try ORTEnv(loggingLevel: .error)
    let options = try ORTSessionOptions()
    try options.setIntraOpNumThreads(2)
    let loaded = try ORTSession(env: env, modelPath: url.path, sessionOptions: options)
    environment = env
    session = loaded
    return loaded
  }

  private func scan(model: String, jpeg: String, aspect: Double) throws -> [String: Any] {
    let ort = try detector(model)
    let (rgb, frame) = try prepare(jpeg: jpeg, aspect: aspect)
    let input = try ORTValue(tensorData: rgb, elementType: .float, shape: [1, 3, 640, 640])
    guard let inputName = try ort.inputNames().first, let outputName = try ort.outputNames().first else {
      throw DetectionError.invalidOutput
    }
    let outputs = try ort.run(withInputs: [inputName: input], outputNames: [outputName], runOptions: nil)
    guard let output = outputs[outputName] else { throw DetectionError.invalidOutput }
    let info = try output.tensorTypeAndShapeInfo()
    guard info.elementType == .float, info.shape.map({ $0.intValue }) == [1, 84, count] else {
      throw DetectionError.invalidOutput
    }
    let buffer = try output.tensorData()
    guard buffer.length == count * 84 * MemoryLayout<Float>.size else { throw DetectionError.invalidOutput }
    // ORT owns the backing memory, so retain its value for the whole read.
    return withExtendedLifetime(output) {
      let values = buffer.bytes.assumingMemoryBound(to: Float.self)
      var rows = [[Double]]()
      for i in 0..<count {
        var label = 0
        var score: Float = 0
        for c in 0..<80 {
          let value = values[(c+4)*count+i]
          if value > score { score = value; label = c }
        }
        if score >= 0.30 && score <= 1 {
          rows.append([Double(label), Double(score), Double(values[i]), Double(values[count+i]),
                       Double(values[2*count+i]), Double(values[3*count+i])])
        }
      }
      return ["frame": frame, "rows": rows] as [String: Any]
    }
  }

  // Decode with EXIF orientation applied, center-crop to the visible preview,
  // then pad in gray. RGB planes use the exact same scale as the web worker.
  private func prepare(jpeg: String, aspect: Double) throws -> (NSMutableData, [Int]) {
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 1920
    ]
    guard let data = Data(base64Encoded: jpeg),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
          let space = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8,
             bytesPerRow: side*4, space: space,
             bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.noneSkipLast.rawValue),
          let buffer = NSMutableData(length: area * 3 * MemoryLayout<Float>.size) else {
      throw DetectionError.invalidInput
    }
    let w = Double(image.width), h = Double(image.height)
    let ratio = aspect.isFinite && aspect > 0 ? aspect : w / h
    let cropW = min(w, h*ratio), cropH = min(h, w/ratio)
    let scale = Double(side) / max(cropW, cropH)
    let width = min(side, max(1, Int((cropW * scale).rounded())))
    let height = min(side, max(1, Int((cropH * scale).rounded())))
    let left = (side - width) / 2, top = (side - height) / 2
    let bottom = side - top - height
    let gray: CGFloat = 114.0 / 255.0
    context.setFillColor(red: gray, green: gray, blue: gray, alpha: 1)
    context.fill(CGRect(x: 0, y: 0, width: side, height: side))
    context.clip(to: CGRect(x: left, y: bottom, width: width, height: height))
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(
      x: Double(left) + (Double(width) - w*scale)/2,
      y: Double(bottom) + (Double(height) - h*scale)/2,
      width: w*scale, height: h*scale))
    guard let dataPointer = context.data else { throw DetectionError.invalidInput }
    let pixels = dataPointer.assumingMemoryBound(to: UInt8.self)
    let rgb = buffer.mutableBytes.assumingMemoryBound(to: Float.self)
    withExtendedLifetime(context) {
      for i in 0..<area {
        rgb[i] = Float(pixels[4*i]) / 255
        rgb[i+area] = Float(pixels[4*i+1]) / 255
        rgb[i+2*area] = Float(pixels[4*i+2]) / 255
      }
    }
    return (buffer, [left, top, width, height])
  }
}
