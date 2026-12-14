package com.mwh.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Color
import android.widget.RemoteViews
import android.widget.Toast
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

class WorkWidgetProvider : AppWidgetProvider() {

    companion object {
        private const val PREFS_NAME = "mwh_widget"
        private const val WIDGET_DATA_KEY = "widget_data"
        private const val KEY_IS_AT_WORK = "isAtWork"

        private const val ACTION_ADD_12 = "com.mwh.app.ACTION_ADD_12"
        private const val ACTION_TOGGLE_BLINK = "com.mwh.app.ACTION_TOGGLE_BLINK"

        private const val BLINK_PREFS = "widget_blink_state"
        private const val BLINK_STATE_KEY = "is_blink_on"

        fun updateAllWidgets(context: Context) {
            val intent = Intent(context, WorkWidgetProvider::class.java)
            intent.action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            val ids = AppWidgetManager.getInstance(context)
                .getAppWidgetIds(ComponentName(context, WorkWidgetProvider::class.java))
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
            context.sendBroadcast(intent)
        }

        private fun isNightNow(): Boolean {
            val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            return hour >= 21 || hour < 9
        }

        private fun formatShortDate(dateStr: String): String {
            return try {
                val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.forLanguageTag("ru"))
                val date: Date = sdf.parse(dateStr) ?: return ""
                val out = SimpleDateFormat("d MMM", Locale.forLanguageTag("ru"))
                out.format(date)
            } catch (e: Exception) {
                ""
            }
        }

        private fun formatMoney(amount: Double): String {
            val rounded = Math.round(amount).toLong()
            val formatted = String.format(Locale.forLanguageTag("ru"), "%,d", rounded)
                .replace('\u00A0', ' ')
                .replace(',', ' ')
            return "$formatted ₽"
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)

        when (intent.action) {
            ACTION_ADD_12 -> handleAdd12(context)
            ACTION_TOGGLE_BLINK -> {
                // Пульсация отключена
            }
        }
    }

    private fun handleAdd12(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(WIDGET_DATA_KEY, null)

        if (raw == null) {
            Toast.makeText(context, "Нет данных виджета", Toast.LENGTH_SHORT).show()
            return
        }

        try {
            val json = JSONObject(raw)
            val shiftByTime = if (isNightNow()) "night" else "day"

            var dayHours = json.optDouble("dayHours", 0.0)
            var nightHours = json.optDouble("nightHours", 0.0)

            if (shiftByTime == "night") {
                if (nightHours > 0.0) {
                    Toast.makeText(context, "Ночная смена уже стоит", Toast.LENGTH_SHORT).show()
                    return
                }
                nightHours = 12.0
            } else {
                if (dayHours > 0.0) {
                    Toast.makeText(context, "Дневная смена уже стоит", Toast.LENGTH_SHORT).show()
                    return
                }
                dayHours = 12.0
            }

            val dayRate = json.optDouble("dayRate", 300.0)
            val nightRate = json.optDouble("nightRate", 360.0)

            val totalDayHours = json.optDouble("totalDayHours", 0.0) + if (shiftByTime == "day") 12.0 else 0.0
            val totalNightHours = json.optDouble("totalNightHours", 0.0) + if (shiftByTime == "night") 12.0 else 0.0
            val totalEarnings = totalDayHours * dayRate + totalNightHours * nightRate
            val hasHoursToday = dayHours > 0 || nightHours > 0

            json.put("dayHours", dayHours)
            json.put("nightHours", nightHours)
            json.put("totalDayHours", totalDayHours)
            json.put("totalNightHours", totalNightHours)
            json.put("totalEarnings", totalEarnings)
            json.put("hasHoursToday", hasHoursToday)
            json.put("shiftByTime", shiftByTime)

            prefs.edit().putString(WIDGET_DATA_KEY, json.toString()).apply()
            updateAllWidgets(context)

            Toast.makeText(context, "Поставлено 12ч (${if (shiftByTime == "night") "ночь" else "день"})", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(context, "Ошибка: ${e.message}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
        val views = RemoteViews(context.packageName, R.layout.widget_layout)

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(WIDGET_DATA_KEY, null)

        val isAtWork = prefs.getBoolean(KEY_IS_AT_WORK, false)

        var dayHours = 0.0
        var nightHours = 0.0
        var totalDayHours = 0.0
        var totalNightHours = 0.0
        var totalEarnings = 0.0
        var hasHoursToday = false
        var dateStr = ""

        if (raw != null) {
            try {
                val json = JSONObject(raw)
                dayHours = json.optDouble("dayHours", 0.0)
                nightHours = json.optDouble("nightHours", 0.0)
                totalDayHours = json.optDouble("totalDayHours", 0.0)
                totalNightHours = json.optDouble("totalNightHours", 0.0)
                totalEarnings = json.optDouble("totalEarnings", 0.0)
                hasHoursToday = json.optBoolean("hasHoursToday", false)
                dateStr = json.optString("date", "")
            } catch (e: Exception) {}
        }

        val dateLabel = if (dateStr.isNotEmpty()) formatShortDate(dateStr) else {
            SimpleDateFormat("d MMM", Locale.forLanguageTag("ru")).format(Date())
        }
        views.setTextViewText(R.id.widget_date, dateLabel)

        // Сегодняшние часы
        views.setTextViewText(R.id.widget_day, "☀ ${dayHours.toInt()}ч")
        views.setTextViewText(R.id.widget_night, "🌙 ${nightHours.toInt()}ч")

        // Общие часы в скобках
        views.setTextViewText(R.id.widget_day_total, " (${totalDayHours.toInt()}ч)")
        views.setTextViewText(R.id.widget_night_total, " (${totalNightHours.toInt()}ч)")

        // Сумма
        views.setTextViewText(R.id.widget_earnings, formatMoney(totalEarnings))

        // Цвет сегодняшних часов: серый если 0, иначе цветной
        if (dayHours > 0) {
            views.setTextColor(R.id.widget_day, Color.parseColor("#4CAF50"))
        } else {
            views.setTextColor(R.id.widget_day, Color.parseColor("#666666"))
        }
        if (nightHours > 0) {
            views.setTextColor(R.id.widget_night, Color.parseColor("#9C27B0"))
        } else {
            views.setTextColor(R.id.widget_night, Color.parseColor("#666666"))
        }

        // Общие часы всегда цветные
        views.setTextColor(R.id.widget_day_total, Color.parseColor("#4CAF50"))
        views.setTextColor(R.id.widget_night_total, Color.parseColor("#9C27B0"))

        // Фон
        views.setInt(R.id.widget_root, "setBackgroundResource", R.drawable.widget_bg)

        // Статус
        if (isAtWork) {
            views.setTextViewText(R.id.widget_status, "Вы на работе")
            views.setTextColor(R.id.widget_status, Color.parseColor("#4CAF50"))
        } else {
            views.setTextViewText(R.id.widget_status, "Вы не на работе")
            views.setTextColor(R.id.widget_status, Color.parseColor("#888888"))
        }

        // Кнопка +12ч
        val addIntent = Intent(context, WorkWidgetProvider::class.java).apply {
            action = ACTION_ADD_12
            component = ComponentName(context, WorkWidgetProvider::class.java)
        }
        val addPending = PendingIntent.getBroadcast(
            context,
            1,
            addIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_btn_add, addPending)

        // Клик по корпусу — открыть приложение
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        if (launchIntent != null) {
            val launchPending = PendingIntent.getActivity(
                context,
                2,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, launchPending)
        }

        appWidgetManager.updateAppWidget(appWidgetId, views)
    }
}