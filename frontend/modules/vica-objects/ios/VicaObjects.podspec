Pod::Spec.new do |s|
  s.name = 'VicaObjects'
  s.version = '1.0.0'
  s.summary = 'Local object detection for NAVI-VICA'
  s.author = 'Adole Faith'
  s.homepage = 'https://github.com/feadole/NAVI-VICA'
  s.source = { :git => s.homepage + '.git' }
  s.license = { :type => 'Proprietary' }
  s.platform = :ios, '15.1'
  s.swift_version = '5.9'
  s.static_framework = true
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.dependency 'ExpoModulesCore'
  s.dependency 'onnxruntime-objc', '1.21.0'
end
