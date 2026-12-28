package expo.modules.vicasession

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import expo.modules.kotlin.Promise

// This service keeps an explicitly requested, already authorized microphone
// session in the foreground. It never records audio or restarts the recognizer.
class VicaSessionService : Service() {
  private class Session(val owner: VicaSessionModule, val token: Int, var pending: Promise?) {
    @Volatile var service: VicaSessionService? = null
  }

  companion object {
    private const val CHANNEL = "vica_conversation"
    private const val NOTIFICATION = 52817
    private const val START = "expo.modules.vicasession.START"
    private const val STOP = "expo.modules.vicasession.STOP"
    private const val TOKEN = "token"
    // All state transitions run on Android's main thread. The JS recognition
    // handler can synchronously check the live token before accepting a result.
    @Volatile private var session: Session? = null

    fun isActive(owner: VicaSessionModule, token: Int): Boolean {
      val s = session ?: return false
      return s.owner === owner && s.token == token && s.service != null
    }

    private fun allowed(context: Context): Boolean {
      if (Build.VERSION.SDK_INT < 33 ||
          context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
          context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (!manager.areNotificationsEnabled()) return false
      if (manager.getNotificationChannel(CHANNEL) == null) {
        manager.createNotificationChannel(NotificationChannel(
          CHANNEL, "VICA voice sessions", NotificationManager.IMPORTANCE_LOW
        ))
      }
      val channel = manager.getNotificationChannel(CHANNEL) ?: return false
      return channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun request(context: Context, owner: VicaSessionModule, token: Int, promise: Promise) {
      if (session != null || Build.VERSION.SDK_INT < 33 || !runCatching { allowed(context) }.getOrDefault(false)) {
        promise.resolve(false)
        return
      }
      val s = Session(owner, token, promise)
      session = s
      try {
        val intent = Intent(context, VicaSessionService::class.java).setAction(START).putExtra(TOKEN, token)
        checkNotNull(context.startForegroundService(intent))
        Handler(Looper.getMainLooper()).postDelayed({
          if (session === s && s.pending != null) end(s, false)
        }, 4000L)
      } catch (_: RuntimeException) {
        end(s, false)
      }
    }

    fun cancel(owner: VicaSessionModule) {
      session?.takeIf { it.owner === owner }?.let { end(it, false) }
    }

    private fun end(s: Session, notify: Boolean) {
      if (session !== s) return
      session = null
      val service = s.service
      s.service = null
      s.pending?.resolve(false)
      s.pending = null
      if (notify && service != null) s.owner.stopped(s.token)
      service?.stopForeground(STOP_FOREGROUND_REMOVE)
      service?.stopSelf()
    }
  }

  private val visibilityChanged = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val s = session ?: return
      if (s.service === this@VicaSessionService && !runCatching { allowed(context) }.getOrDefault(false)) {
        end(s, true)
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    if (Build.VERSION.SDK_INT >= 33) {
      val filter = IntentFilter(NotificationManager.ACTION_APP_BLOCK_STATE_CHANGED).apply {
        addAction(NotificationManager.ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED)
      }
      registerReceiver(visibilityChanged, filter, RECEIVER_NOT_EXPORTED)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val s = session
    if (s == null || Build.VERSION.SDK_INT < 33) {
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (intent == null || intent.getIntExtra(TOKEN, -1) != s.token) return START_NOT_STICKY
    if (intent.action == STOP) {
      end(s, true)
    } else if (intent.action == START && s.pending != null) {
      try {
        check(allowed(this))
        val stop = PendingIntent.getService(this, s.token,
          Intent(this, VicaSessionService::class.java).setAction(STOP).putExtra(TOKEN, s.token),
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.let {
          PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
        }
        val notification = Notification.Builder(this, CHANNEL)
          .setSmallIcon(android.R.drawable.ic_btn_speak_now)
          .setContentTitle("NAVI-VICA voice session")
          .setContentText("Microphone access is on. Tap Stop to end this session.")
          .setContentIntent(launch)
          .setDeleteIntent(stop)
          .setOngoing(true)
          .setOnlyAlertOnce(true)
          .setCategory(Notification.CATEGORY_SERVICE)
          .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
          .addAction(Notification.Action.Builder(null, "Stop", stop).build())
          .build()
        startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        s.service = this
        s.pending?.resolve(true)
        s.pending = null
      } catch (_: RuntimeException) {
        end(s, false)
        stopSelf(startId)
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    if (Build.VERSION.SDK_INT >= 33) unregisterReceiver(visibilityChanged)
    val s = session
    if (s?.service === this) end(s, true)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
