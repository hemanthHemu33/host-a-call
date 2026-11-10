package com.connecto.mobile

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest
import com.google.android.gms.auth.api.identity.Identity

class PhoneNumberHintModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private var pendingPromise: Promise? = null

  private val activityEventListener: ActivityEventListener =
    object : BaseActivityEventListener() {
      override fun onActivityResult(
        activity: Activity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?,
      ) {
        if (requestCode != PHONE_NUMBER_HINT_REQUEST) return

        val promise = pendingPromise ?: return
        pendingPromise = null

        if (resultCode != Activity.RESULT_OK || data == null) {
          promise.resolve(null)
          return
        }

        try {
          promise.resolve(Identity.getSignInClient(activity).getPhoneNumberFromIntent(data))
        } catch (error: Exception) {
          promise.reject("PHONE_NUMBER_HINT_FAILED", error.message, error)
        }
      }
    }

  init {
    reactApplicationContext.addActivityEventListener(activityEventListener)
  }

  override fun getName() = "ConnectoPhoneNumberHint"

  @ReactMethod
  fun requestPhoneNumberHint(promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.reject("PHONE_NUMBER_HINT_UNAVAILABLE", "The Android activity is unavailable.")
      return
    }

    if (pendingPromise != null) {
      promise.reject("PHONE_NUMBER_HINT_IN_PROGRESS", "The phone number chooser is already open.")
      return
    }

    pendingPromise = promise
    val request = GetPhoneNumberHintIntentRequest.builder().build()

    Identity.getSignInClient(activity)
      .getPhoneNumberHintIntent(request)
      .addOnSuccessListener { pendingIntent ->
        try {
          activity.startIntentSenderForResult(
            pendingIntent.intentSender,
            PHONE_NUMBER_HINT_REQUEST,
            null,
            0,
            0,
            0,
          )
        } catch (error: Exception) {
          pendingPromise = null
          promise.reject("PHONE_NUMBER_HINT_FAILED", error.message, error)
        }
      }
      .addOnFailureListener { error ->
        pendingPromise = null
        promise.reject("PHONE_NUMBER_HINT_UNAVAILABLE", error.message, error)
      }
  }

  companion object {
    private const val PHONE_NUMBER_HINT_REQUEST = 41731
  }
}
