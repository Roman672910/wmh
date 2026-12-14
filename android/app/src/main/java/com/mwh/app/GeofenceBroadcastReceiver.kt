package com.mwh.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent

class GeofenceBroadcastReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "GeofenceReceiver"
        const val PREFS_NAME = "mwh_widget"
        const val KEY_IS_AT_WORK = "isAtWork"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val event = GeofencingEvent.fromIntent(intent)
        if (event == null || event.hasError()) {
            Log.e(TAG, "GeofencingEvent error: ${event?.errorCode}")
            return
        }

        val transitionType = event.geofenceTransition
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        when (transitionType) {
            Geofence.GEOFENCE_TRANSITION_ENTER -> {
                Log.d(TAG, "Вход в зону")
                prefs.edit().putBoolean(KEY_IS_AT_WORK, true).apply()
                WorkWidgetProvider.updateAllWidgets(context)
            }
            Geofence.GEOFENCE_TRANSITION_EXIT -> {
                Log.d(TAG, "Выход из зоны")
                prefs.edit().putBoolean(KEY_IS_AT_WORK, false).apply()
                WorkWidgetProvider.updateAllWidgets(context)
            }
        }
    }
}