package com.mwh.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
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
        private const val ACTION_ADD_12 = "com.mwh.app.ACTION_ADD_12"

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
            val workday = json.optString("workday", "")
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

        var dayHours = 0.0
        var nightHours = 0.0
        var totalDayHours = 0.0
        var totalNightHours = 0.0
        var totalEarnings = 0.0
        var dateStr = ""

        val notes = mutableListOf<NoteItem>()

        if (raw != null) {
            try {
                val json = JSONObject(raw)
                dayHours = json.optDouble("dayHours", 0.0)
                nightHours = json.optDouble("nightHours", 0.0)
                totalDayHours = json.optDouble("totalDayHours", 0.0)
                totalNightHours = json.optDouble("totalNightHours", 0.0)
                totalEarnings = json.optDouble("totalEarnings", 0.0)
                dateStr = json.optString("date", "")

                val notesArray = json.optJSONArray("notesPreview")
                if (notesArray != null) {
                    val count = minOf(notesArray.length(), 3)
                    for (i in 0 until count) {
                        val note = notesArray.optJSONObject(i) ?: continue
                        val day = note.optInt("day", 0)
                        val isToday = note.optBoolean("isToday", false)
                        val color = note.optString("color", "#888888")
                        val noteDate = note.optString("date", "")
                        val icon = note.optString("icon", "📝")
                        val isRead = note.optBoolean("isRead", false)
                        notes.add(NoteItem(day, isToday, color, noteDate, icon, isRead))
                    }
                }
            } catch (e: Exception) {}
        }

        val dateLabel = if (dateStr.isNotEmpty()) formatShortDate(dateStr) else {
            SimpleDateFormat("d MMM", Locale.forLanguageTag("ru")).format(Date())
        }
        views.setTextViewText(R.id.widget_date, dateLabel)
        views.setTextViewText(R.id.widget_day, "☀ ${dayHours.toInt()}ч")
        views.setTextViewText(R.id.widget_night, "🌙 ${nightHours.toInt()}ч")
        views.setTextViewText(R.id.widget_day_total, " (${totalDayHours.toInt()}ч)")
        views.setTextViewText(R.id.widget_night_total, " (${totalNightHours.toInt()}ч)")
        views.setTextViewText(R.id.widget_earnings, formatMoney(totalEarnings))

        if (dayHours > 0) views.setTextColor(R.id.widget_day, Color.parseColor("#4CAF50"))
        else views.setTextColor(R.id.widget_day, Color.parseColor("#666666"))

        if (nightHours > 0) views.setTextColor(R.id.widget_night, Color.parseColor("#9C27B0"))
        else views.setTextColor(R.id.widget_night, Color.parseColor("#666666"))

        views.setTextColor(R.id.widget_day_total, Color.parseColor("#4CAF50"))
        views.setTextColor(R.id.widget_night_total, Color.parseColor("#9C27B0"))
        // 🔧 Часы: иконка и цвет по смене
        val isNight = isNightNow()
        views.setTextViewText(R.id.widget_clock_icon, if (isNight) "🌙" else "☀")
        val clockColor = if (isNight) Color.parseColor("#9C27B0") else Color.parseColor("#4CAF50")
        views.setTextColor(R.id.widget_clock_icon, clockColor)
        views.setTextColor(R.id.widget_clock, clockColor)
        // 🔧 Показываем подсветку только под текущей сменой
        views.setViewVisibility(R.id.widget_day_underline, if (isNight) View.GONE else View.VISIBLE)
        views.setViewVisibility(R.id.widget_night_underline, if (isNight) View.VISIBLE else View.GONE)

        val noteIds = intArrayOf(R.id.widget_note_1, R.id.widget_note_2, R.id.widget_note_3)
        for (i in 0 until 3) {
            val viewId = noteIds[i]
            if (i < notes.size) {
                val n = notes[i]
                // 🔧 ИСПРАВЛЕНО: icon вместо 📝
                views.setTextViewText(viewId, "${n.icon} ${n.day}")
                views.setTextViewTextSize(viewId, android.util.TypedValue.COMPLEX_UNIT_SP, if (n.isToday) 14f else 13f)
                views.setTextColor(viewId, if (n.isRead) Color.parseColor("#555555") else Color.parseColor(n.color))
                views.setViewVisibility(viewId, View.VISIBLE)

                if (n.date.isNotEmpty()) {
                    val noteIntent = Intent(context, MainActivity::class.java).apply {
                        action = Intent.ACTION_MAIN
                        addCategory(Intent.CATEGORY_LAUNCHER)
                        putExtra("open_note_date", n.date)
                        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    }
                    val notePending = PendingIntent.getActivity(
                        context,
                        100 + i,
                        noteIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    views.setOnClickPendingIntent(viewId, notePending)
                }
            } else {
                views.setViewVisibility(viewId, View.GONE)
            }
        }

        // Кнопка +12ч
        val addIntent = Intent(context, WorkWidgetProvider::class.java).apply {
            action = ACTION_ADD_12
            component = ComponentName(context, WorkWidgetProvider::class.java)
        }
        val addPending = PendingIntent.getBroadcast(
            context, 1, addIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_btn_add, addPending)

        // Клик по корпусу — открыть приложение
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        if (launchIntent != null) {
            val launchPending = PendingIntent.getActivity(
                context, 2, launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, launchPending)
        }

        appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    data class NoteItem(val day: Int, val isToday: Boolean, val color: String, val date: String, val icon: String, val isRead: Boolean)
}