package com.mwh.app

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "NotificationPlugin",
    permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")]
)
class NotificationPlugin : Plugin() {

    @PluginMethod
    fun schedule(call: PluginCall) {
        val date = call.getString("date") ?: return call.reject("Missing date")
        val text = call.getString("text") ?: ""
        val icon = call.getString("icon") ?: "📝"
        val hour = call.getInt("hour") ?: 9
        val minute = call.getInt("minute") ?: 0

        NotificationScheduler.schedule(context, date, hour, minute, text, icon)
        call.resolve()
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        val date = call.getString("date") ?: return call.reject("Missing date")
        NotificationScheduler.cancel(context, date)
        call.resolve()
    }

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            val res = JSObject()
            res.put("granted", true)
            return call.resolve(res)
        }
        if (getPermissionState("notifications") == com.getcapacitor.PermissionState.GRANTED) {
            val res = JSObject()
            res.put("granted", true)
            return call.resolve(res)
        }
        requestPermissionForAlias("notifications", call, "notifPermCallback")
    }

    @PermissionCallback
    private fun notifPermCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == com.getcapacitor.PermissionState.GRANTED
        val res = JSObject()
        res.put("granted", granted)
        call.resolve(res)
    }

    @PluginMethod
    fun checkExactAlarmPermission(call: PluginCall) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val can = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) alarmManager.canScheduleExactAlarms() else true
        val res = JSObject()
        res.put("canExact", can)
        call.resolve(res)
    }

    @PluginMethod
    fun openExactAlarmSettings(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }
        call.resolve()
    }
}