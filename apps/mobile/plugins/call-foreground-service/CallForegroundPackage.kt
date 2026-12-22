package com.connecto.mobile

import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.bridge.NativeModule
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

internal object CallForegroundCallbacks {
  private val next = AtomicInteger()
  private val promises = ConcurrentHashMap<Int, Promise>()
  fun register(promise: Promise): Int {
    val id = next.incrementAndGet()
    promises[id] = promise
    Handler(Looper.getMainLooper()).postDelayed({
      promises.remove(id)?.reject("CALL_SERVICE_TIMEOUT", "Call service did not start")
    }, 8000)
    return id
  }
  fun complete(id: Int, error: Exception? = null) {
    val promise = promises.remove(id) ?: return
    if (error == null) promise.resolve(null)
    else promise.reject("CALL_SERVICE_FAILED", "Call service could not start", error)
  }
}

class CallForegroundModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "ConnectoCallForeground"
  @ReactMethod fun start(video: Boolean, promise: Promise) {
    if (context.currentActivity == null) {
      promise.reject("CALL_SERVICE_NO_ACTIVITY", "Call activity is unavailable")
      return
    }
    val id = CallForegroundCallbacks.register(promise)
    val intent = Intent(context, CallForegroundService::class.java)
      .putExtra("video", video).putExtra("callback", id)
    try {
      if (android.os.Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
      else context.startService(intent)
    } catch (error: Exception) {
      CallForegroundCallbacks.complete(id, error)
    }
  }
  @ReactMethod fun stop(promise: Promise) {
    context.stopService(Intent(context, CallForegroundService::class.java))
    promise.resolve(null)
  }
}

class CallForegroundPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(CallForegroundModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
