package com.mwh.app

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject

class NotificationActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_DELETE = "com.mwh.app.ACTION_NOTE_DELETE"
        const val EXTRA_DATE = "note_date"
        const val PREFS_NAME = "mwh_widget"
        const val WIDGET_DATA_KEY = "widget_data"
        const val NOTES_ALL_KEY = "notes_all"
        const val PENDING_ACTION_KEY = "pending_note_action"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_DELETE) return

        val dateStr = intent.getStringExtra(EXTRA_DATE) ?: return

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        // 🔧 Удаляем заметку из notes_all (дубль notes в SharedPreferences)
        try {
            val notesRaw = prefs.getString(NOTES_ALL_KEY, null)
            if (notesRaw != null) {
                val notesJson = JSONObject(notesRaw)
                notesJson.remove(dateStr)
                prefs.edit().putString(NOTES_ALL_KEY, notesJson.toString()).apply()
            }
        } catch (e: Exception) {
            android.util.Log.e("NotificationActionReceiver", "notes_all error: ${e.message}")
        }

        // 🔧 Обновляем widget_data: убираем удалённую заметку из notesPreview
        try {
            val widgetRaw = prefs.getString(WIDGET_DATA_KEY, null)
            if (widgetRaw != null) {
                val widgetJson = JSONObject(widgetRaw)
                val notesPreview = widgetJson.optJSONArray("notesPreview")
                if (notesPreview != null) {
                    val newArray = org.json.JSONArray()
                    for (i in 0 until notesPreview.length()) {
                        val note = notesPreview.optJSONObject(i) ?: continue
                        val noteDate = note.optString("date", "")
                        if (noteDate != dateStr) {
                            newArray.put(note)
                        }
                    }
                    widgetJson.put("notesPreview", newArray)
                    prefs.edit().putString(WIDGET_DATA_KEY, widgetJson.toString()).apply()
                }
            }
        } catch (e: Exception) {
            android.util.Log.e("NotificationActionReceiver", "widget_data error: ${e.message}")
        }

        // Пишем pending_note_action (чтобы JS при следующем processWidgetCommands
        // синхронизировал localStorage: удалил notes[date], notesIcons[date], notesRead[date])
        prefs.edit().putString(PENDING_ACTION_KEY, "delete:$dateStr").apply()

        // Закрываем уведомление
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.cancel(NotificationReceiver.NOTIFICATION_ID)

        // Обновляем виджет
        WorkWidgetProvider.updateAllWidgets(context)
    }
}