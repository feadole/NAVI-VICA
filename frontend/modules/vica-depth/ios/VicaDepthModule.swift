import ARKit
import AVFoundation
import CoreVideo
import ExpoModulesCore
import QuartzCore
import SceneKit
import UIKit

private func canReadDepth() -> Bool {
  ARWorldTrackingConfiguration.isSupported &&
    ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
}

public final class VicaDepthModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VicaDepth")
    Constant("supported") { canReadDepth() }
    View(VicaDepthView.self) {
      Events("onReading")
    }
  }
}

private final class VicaDepthView: ExpoView, ARSCNViewDelegate {
  let onReading = EventDispatcher()
  private var preview: ARSCNView?
  private var timer: Timer?
  private var requesting = false
  private var lastTimestamp: TimeInterval = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(resign), name: UIApplication.willResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(activate), name: UIApplication.didBecomeActiveNotification, object: nil)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      stop()
    } else {
      // Allow the event prop to be installed before a synchronous denial.
      DispatchQueue.main.async { [weak self] in self?.activate() }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview?.frame = bounds
  }

  @objc private func activate() {
    guard window != nil, preview == nil, !requesting,
          UIApplication.shared.applicationState == .active else { return }
    guard canReadDepth() else { return emit("unavailable") }
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized:
      start()
    case .notDetermined:
      requesting = true
      AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
        DispatchQueue.main.async {
          guard let self else { return }
          self.requesting = false
          guard self.window != nil else { return }
          if granted {
            self.activate()
          } else {
            self.emit("denied")
          }
        }
      }
    default:
      emit("denied")
    }
  }

  private func start() {
    let view = ARSCNView(frame: bounds)
    view.scene = SCNScene()
    view.delegate = self
    view.isUserInteractionEnabled = false
    preview = view
    addSubview(view)
    let configuration = ARWorldTrackingConfiguration()
    configuration.frameSemantics.insert(.sceneDepth)
    configuration.providesAudioData = false
    view.session.run(configuration)
    emit("tracking")
    // Poll the current frame at 5 Hz. Never enqueue frames, images, or maps
    // on the React bridge or keep a reference to them after this tick.
    timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
      self?.sample()
    }
  }

  @objc private func resign() {
    if preview != nil {
      stop()
      emit("interrupted")
    }
  }

  private func stop() {
    timer?.invalidate()
    timer = nil
    preview?.delegate = nil
    preview?.session.pause()
    preview?.removeFromSuperview()
    preview = nil
    lastTimestamp = 0
  }

  deinit {
    timer?.invalidate()
    NotificationCenter.default.removeObserver(self)
  }

  // Session callbacks can arrive after a camera switch or an interruption.
  nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.preview?.session === session else { return }
      self.stop()
      self.emit("unavailable")
    }
  }

  nonisolated func sessionWasInterrupted(_ session: ARSession) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.preview?.session === session else { return }
      self.resign()
    }
  }

  private func emit(_ status: String) {
    onReading(["status": status, "timestampMs": Date().timeIntervalSince1970 * 1000])
  }

  private func sample() {
    guard window != nil, let view = preview, !bounds.isEmpty,
          let frame = view.session.currentFrame,
          case .normal = frame.camera.trackingState else { return emit("tracking") }
    let age = CACurrentMediaTime() - frame.timestamp
    guard age >= 0, age <= 0.25, frame.timestamp > lastTimestamp else { return emit("uncertain") }
    lastTimestamp = frame.timestamp
    guard let depth = frame.sceneDepth, let confidence = depth.confidenceMap,
          let orientation = window?.windowScene?.interfaceOrientation, orientation != .unknown else {
      return emit("uncertain")
    }
    let transform = frame.displayTransform(for: orientation, viewportSize: view.bounds.size)
    let center = CGPoint(x: 0.5, y: 0.5).applying(transform.inverted())
    guard let values = Self.samplePatch(depth.depthMap, confidence, center) else { return emit("uncertain") }
    onReading([
      "status": "samples",
      "timestampMs": (Date().timeIntervalSince1970 - age) * 1000,
      "samples": values
    ])
  }

  // ARKit supplies optical-axis depth in meters and a separate confidence
  // image. The reticle is deliberately limited to the optical center.
  private static func samplePatch(_ map: CVPixelBuffer, _ confidence: CVPixelBuffer, _ center: CGPoint) -> [Double]? {
    let width = CVPixelBufferGetWidth(map)
    let height = CVPixelBufferGetHeight(map)
    guard CVPixelBufferGetPixelFormatType(map) == kCVPixelFormatType_DepthFloat32,
          CVPixelBufferGetPixelFormatType(confidence) == kCVPixelFormatType_OneComponent8,
          CVPixelBufferGetWidth(confidence) == width,
          CVPixelBufferGetHeight(confidence) == height,
          (0...1).contains(center.x), (0...1).contains(center.y) else { return nil }
    let cx = Int(center.x * CGFloat(width))
    let cy = Int(center.y * CGFloat(height))
    guard cx >= 2, cy >= 2, cx + 2 < width, cy + 2 < height else { return nil }
    guard CVPixelBufferLockBaseAddress(map, .readOnly) == kCVReturnSuccess else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
    guard CVPixelBufferLockBaseAddress(confidence, .readOnly) == kCVReturnSuccess else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(confidence, .readOnly) }
    guard let depths = CVPixelBufferGetBaseAddress(map),
          let levels = CVPixelBufferGetBaseAddress(confidence) else { return nil }
    var samples = [Double]()
    samples.reserveCapacity(25)
    for y in (cy - 2)...(cy + 2) {
      let row = depths.advanced(by: y * CVPixelBufferGetBytesPerRow(map)).assumingMemoryBound(to: Float32.self)
      let scores = levels.advanced(by: y * CVPixelBufferGetBytesPerRow(confidence)).assumingMemoryBound(to: UInt8.self)
      for x in (cx - 2)...(cx + 2) {
        if scores[x] != UInt8(ARConfidenceLevel.high.rawValue) {
          samples.append(0) // Masked point, never a measured zero.
        } else {
          guard row[x].isFinite, row[x] > 0 else { return nil }
          samples.append(Double(row[x]))
        }
      }
    }
    return samples
  }
}
