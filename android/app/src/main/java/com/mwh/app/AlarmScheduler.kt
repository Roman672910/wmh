package com.mwh.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.Calendar

class AlarmScheduler(private val context: Context) {

    companion object {
        private const val REQUEST_CODE_1 = 100
        private const val REQUEST_CODE_2 = 101
        private const val ACTION_REMIND = "com.mwh.app.ACTION_REMIND"

        /**
         * Планирует два ежедневных напоминания на указанное время.
         * @param hour1 час первого напоминания (0-23)
         * @param minute1 минута первого напоминания (0-59)
         * @param hour2 час второго напоминания
         * @param minute2 минута второго напоминания
         */
        fun schedule(context: Context, hour1: Int, minute1: Int, hour2: Int, minute2: Int) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

            scheduleOne(alarmManager, context, hour1, minute1, REQUEST_CODE_1)
            scheduleOne(alarmManager, context, hour2, minute2, REQUEST_CODE_2)
        }

        private fun scheduleOne(
            alarmManager: AlarmManager,
            context: Context,
            hour: Int,
            minute: Int,
            requestCode: Int
        ) {
            val intent = Intent(context, ReminderReceiver::class.java).apply {
                action = ACTION_REMIND
            }
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            // Вычисляем ближайшее время срабатывания
            val calendar = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, hour)
                set(Calendar.MINUTE, minute)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis()) {
                    add(Calendar.DAY_OF_MONTH, 1)
                }
            }

            // Для Android 12+ нужен setExactAndAllowWhileIdle (точное время)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (alarmManager.canScheduleExactAlarms()) {
                    alarmManager.setExactAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        calendar.timeInMillis,
                        pendingIntent
                    )
                } else {
                    // Если разрешения нет — используем неточный будильник
                    alarmManager.setAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        calendar.timeInMillis,
                        pendingIntent
                    )
                }
            } else {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    calendar.timeInMillis,
                    pendingIntent
                )
            }
        }

        /**
         * Отменяет все запланированные напоминания.
         */
        fun cancelAll(context: Context) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

            val intent = Intent(context, ReminderReceiver::class.java).apply {
                action = ACTION_REMIND
            }

            val pendingIntent1 = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE_1,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val pendingIntent2 = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE_2,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            alarmManager.cancel(pendingIntent1)
            alarmManager.cancel(pendingIntent2)
        }
    }
}