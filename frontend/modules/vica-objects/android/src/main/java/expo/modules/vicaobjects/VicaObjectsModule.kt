package expo.modules.vicaobjects

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import java.nio.FloatBuffer
import kotlin.math.min
import kotlin.math.roundToInt

private const val SIDE = 640
private const val AREA = SIDE * SIDE
private const val COUNT = 8400

class VicaObjectsModule : Module() {
  // Keep CPU inference off the shared Expo queue used by voice and haptics.
  private val inference = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private var session: OrtSession? = null

  override fun definition() = ModuleDefinition {
    Name("VicaObjects")

    AsyncFunction("detect") { model: String, jpeg: String, aspect: Double ->
      scan(model, jpeg, aspect)
    }.runOnQueue(inference)

    AsyncFunction("release") { -> release() }.runOnQueue(inference)
    OnDestroy {
      inference.cancel()
      release()
    }
  }

  @Synchronized
  private fun release() {
    session?.close()
    session = null
  }

  @Synchronized
  private fun scan(model: String, jpeg: String, aspect: Double): Map<String, Any> {
    val uri = Uri.parse(model)
    require(uri.scheme == "file" && uri.lastPathSegment == "vica-yolov9t-619a8a29.onnx")
    val env = OrtEnvironment.getEnvironment()
    val detector = session ?: OrtSession.SessionOptions().use { options ->
      options.setIntraOpNumThreads(2)
      env.createSession(requireNotNull(uri.path), options)
    }.also { session = it }
    val (rgb, frame) = prepare(jpeg, aspect)
    OnnxTensor.createTensor(env, FloatBuffer.wrap(rgb), longArrayOf(1, 3, 640, 640)).use { input ->
      detector.run(mapOf(detector.inputNames.single() to input)).use { result ->
        val output = result[0] as OnnxTensor
        require(output.info.type == OnnxJavaType.FLOAT && output.info.shape.contentEquals(longArrayOf(1, 84, 8400)))
        val values = output.floatBuffer
        val rows = mutableListOf<List<Double>>()
        for (i in 0 until COUNT) {
          var score = 0f
          var label = 0
          for (c in 0 until 80) {
            val value = values[(c+4)*COUNT+i]
            if (value > score) { score = value; label = c }
          }
          if (score in .30f..1f) {
            rows.add(listOf(label.toDouble(), score.toDouble(), values[i].toDouble(),
              values[COUNT+i].toDouble(), values[2*COUNT+i].toDouble(), values[3*COUNT+i].toDouble()))
          }
        }
        return mapOf("frame" to frame, "rows" to rows)
      }
    }
  }

  // Expo Camera's processed JPEG is already orientation-corrected. Match the
  // center crop of its preview, then letterbox to the detector's input.
  private fun prepare(jpeg: String, aspect: Double): Pair<FloatArray, List<Int>> {
    val bytes = Base64.decode(jpeg, Base64.DEFAULT)
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
    require(opts.outWidth > 0 && opts.outHeight > 0)
    opts.inJustDecodeBounds = false
    opts.inSampleSize = 1
    while (min(opts.outWidth, opts.outHeight) / opts.inSampleSize >= 2 * SIDE) opts.inSampleSize *= 2
    val image = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts))
    val target = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888)
    try {
      val w = image.width.toDouble()
      val h = image.height.toDouble()
      val ratio = if (aspect.isFinite() && aspect > 0) aspect else w / h
      val cropW = min(w, h*ratio)
      val cropH = min(h, w/ratio)
      val scale = SIDE / maxOf(cropW, cropH)
      val width = (cropW*scale).roundToInt().coerceIn(1, SIDE)
      val height = (cropH*scale).roundToInt().coerceIn(1, SIDE)
      val left = (SIDE - width) / 2
      val top = (SIDE - height) / 2
      val dx = (left + width/2.0 - w*scale/2).toFloat()
      val dy = (top + height/2.0 - h*scale/2).toFloat()
      val canvas = Canvas(target)
      canvas.drawColor(0xFF727272.toInt())
      canvas.clipRect(left, top, left+width, top+height)
      canvas.drawBitmap(image, null, RectF(dx, dy, dx+(w*scale).toFloat(), dy+(h*scale).toFloat()),
        Paint(Paint.FILTER_BITMAP_FLAG))
      val pixels = IntArray(AREA)
      target.getPixels(pixels, 0, SIDE, 0, 0, SIDE, SIDE)
      val rgb = FloatArray(3*AREA)
      for (i in pixels.indices) {
        rgb[i] = ((pixels[i] shr 16) and 255) / 255f
        rgb[i+AREA] = ((pixels[i] shr 8) and 255) / 255f
        rgb[i+2*AREA] = (pixels[i] and 255) / 255f
      }
      return rgb to listOf(left, top, width, height)
    } finally {
      image.recycle()
      target.recycle()
    }
  }
}
