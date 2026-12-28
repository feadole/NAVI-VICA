Pod::Spec.new do |s|
  s.name           = 'VicaDepth'
  s.version        = '1.0.0'
  s.summary        = 'Center-point LiDAR readings for NAVI-VICA'
  s.homepage       = 'https://github.com/feadole/NAVI-VICA'
  s.author         = 'Adole Faith'
  s.license        = { :type => 'Proprietary' }
  s.source         = { :git => 'https://github.com/feadole/NAVI-VICA.git' }
  s.platform       = :ios, '15.1'
  s.static_framework = true
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ARKit', 'AVFoundation', 'CoreVideo', 'SceneKit', 'QuartzCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.swift'
end
