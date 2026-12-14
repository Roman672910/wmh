package com.mwh.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

class ReminderReceiver : BroadcastReceiver() {

    companion object {
        const val CHANNEL_ID = "work_reminder_channel"
        const val CHANNEL_NAME = "Напоминания о часах"
        const val NOTIFICATION_ID = 1001

        private const val PREFS_NAME = "mwh_widget"
        private const val KEY_IS_AT_WORK = "isAtWork"
        private const val WIDGET_DATA_KEY = "widget_data"

        private const val SETTINGS_PREFS = "mwh_settings"
        private const val KEY_REMIND1_HOUR = "remind1Hour"
        private const val KEY_REMIND1_MIN = "remind1Min"
        private const val KEY_REMIND2_HOUR = "remind2Hour"
        private const val KEY_REMIND2_MIN = "remind2Min"

        private const val ACTION_REMIND = "com.mwh.app.ACTION_REMIND"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_REMIND) return

        // 1. Проверяем условие: isAtWork && !hasHoursToday
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val isAtWork = prefs.getBoolean(KEY_IS_AT_WORK, false)

        var hasHoursToday = false
        val raw = prefs.getString(WIDGET_DATA_KEY, null)
        if (raw != null) {
            try {
                val json = org.json.JSONObject(raw)
                hasHoursToday = json.optBoolean("hasHoursToday", false)
            } catch (e: Exception) {}
        }

        if (isAtWork && !hasHoursToday) {
            showNotification(context)
        } else {
            android.util.Log.d("ReminderReceiver", "Напоминание пропущено: isAtWork=$isAtWork, hasHoursToday=$hasHoursToday")
        }

        // 2. Перепланируем следующее напоминание (ежедневно)
        reschedule(context)
    }

    private fun reschedule(context: Context) {
        val settingsPrefs = context.getSharedPreferences(SETTINGS_PREFS, Context.MODE_PRIVATE)

        // Читаем время из настроек (по умолчанию 14:00 и 02:00)
        val hour1 = settingsPrefs.getInt(KEY_REMIND1_HOUR, 14)
        val min1 = settingsPrefs.getInt(KEY_REMIND1_MIN, 0)
        val hour2 = settingsPrefs.getInt(KEY_REMIND2_HOUR, 2)
        val min2 = settingsPrefs.getInt(KEY_REMIND2_MIN, 0)

        AlarmScheduler.schedule(context, hour1, min1, hour2, min2)
        android.util.Log.d("ReminderReceiver", "Перепланировано: $hour1:$min1 и $hour2:$min2")
    }

    private fun showNotification(context: Context) {
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            )
            notificationManager.createNotificationChannel(channel)
        }

        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val pendingIntent = if (launchIntent != null) {
            PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        } else null

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Учёт рабочих часов")
            .setContentText("Не забудьте внести часы за сегодня")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .addAction(0, "Открыть", pendingIntent)
            .build()

        notificationManager.notify(NOTIFICATION_ID, notification)
        android.util.Log.d("ReminderReceiver", "Уведомление показано")
    }
}