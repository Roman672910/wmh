package com.mwh.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock

class BlinkAlarmReceiver : BroadcastReceiver() {

    companion object {
        private const val ACTION_TOGGLE_BLINK = "com.mwh.app.ACTION_TOGGLE_BLINK"
        private const val REQUEST_CODE = 42
        private const val BLINK_INTERVAL_MS = 3000L // мигаем каждые 3 секунды

        /**
         * Запускает периодическое мигание.
         */
        fun startBlinking(context: Context) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, BlinkAlarmReceiver::class.java)
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            // Используем setExactAndAllowWhileIdle для точного срабатывания даже в Doze
            // Но т.к. мигание частое (3 сек), это может быть ограничено системой.
            // Для простоты используем setRepeating (менее точно, но проще).
            alarmManager.setRepeating(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + BLINK_INTERVAL_MS,
                BLINK_INTERVAL_MS,
                pendingIntent
            )
        }

        /**
         * Останавливает мигание.
         */
        fun stopBlinking(context: Context) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, BlinkAlarmReceiver::class.java)
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            alarmManager.cancel(pendingIntent)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        // Переключаем состояние мигания в WorkWidgetProvider
        val toggleIntent = Intent(context, WorkWidgetProvider::class.java).apply {
            action = ACTION_TOGGLE_BLINK
        }
        context.sendBroadcast(toggleIntent)
    }
}