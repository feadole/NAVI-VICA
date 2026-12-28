package expo.modules.vicasession

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VicaSessionModule : Module() {
  private val main = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("VicaSession")
    Events("onLockStop")
    Function("is64Bit") { -> android.os.Process.is64Bit() }

    AsyncFunction("start") { token: Int, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null || activity.isFinishing || activity.isDestroyed) {
        promise.resolve(false)
      } else {
        VicaSessionService.request(activity, this@VicaSessionModule, token, promise)
      }
    }.runOnQueue(Queues.MAIN)

    Function("isActive") { token: Int ->
      VicaSessionService.isActive(this@VicaSessionModule, token)
    }

    Function("stop") { ->
      main.post { VicaSessionService.cancel(this@VicaSessionModule) }
      Unit
    }

    OnDestroy {
      main.post { VicaSessionService.cancel(this@VicaSessionModule) }
    }
  }

  fun stopped(token: Int) {
    // The React runtime may have been torn down while Android removed the task.
    runCatching { sendEvent("onLockStop", mapOf("token" to token)) }
  }
}
