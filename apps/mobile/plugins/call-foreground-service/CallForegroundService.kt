package com.connecto.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder

class CallForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) { stopSelf(startId); return START_NOT_STICKY }
    val callback = intent.getIntExtra("callback", -1)
    val video = intent.getBooleanExtra("video", false)
    try {
      val channel = "connecto_ongoing_calls"
      if (Build.VERSION.SDK_INT >= 26) {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(channel, "Ongoing calls", NotificationManager.IMPORTANCE_LOW))
      }
      val appIntent = Intent(this, MainActivity::class.java).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse(if (packageName.endsWith(".staging")) "connecto-staging://call/voice" else "connecto://call/voice")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      val pending = PendingIntent.getActivity(this, 0, appIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else Notification.Builder(this)
      val notification = builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle(if (video) "Connecto video call in progress" else "Connecto voice call in progress")
        .setContentText("Tap to return to your call")
        .setContentIntent(pending).setOngoing(true).setCategory(Notification.CATEGORY_CALL).build()
      if (Build.VERSION.SDK_INT >= 30) {
        var types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        if (video) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        startForeground(4101, notification, types)
      } else startForeground(4101, notification)
      CallForegroundCallbacks.complete(callback)
    } catch (error: Exception) {
      CallForegroundCallbacks.complete(callback, error)
      stopSelf(startId)
    }
    return START_NOT_STICKY
  }
}
