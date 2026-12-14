package com.mwh.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.os.Looper
import androidx.core.app.ActivityCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

@CapacitorPlugin(name = "GeofencePlugin")
class GeofencePlugin : Plugin() {

    private lateinit var manager: GeofenceManager
    private lateinit var fusedLocationClient: FusedLocationProviderClient

    override fun load() {
        super.load()
        manager = GeofenceManager(context)
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(context)
    }

    @PluginMethod
    fun register(call: PluginCall) {
        val lat = call.getDouble("lat")
        val lon = call.getDouble("lon")
        val radius = call.getDouble("radius")

        if (lat == null || lon == null || radius == null) {
            call.reject("Missing lat, lon, or radius")
            return
        }

        try {
            manager.register(lat, lon, radius.toFloat())
            call.resolve()
        } catch (e: Exception) {
            call.reject("Error registering geofence: ${e.message}")
        }
    }

    @PluginMethod
    fun removeAll(call: PluginCall) {
        try {
            manager.removeAll()
            call.resolve()
        } catch (e: Exception) {
            call.reject("Error removing geofences: ${e.message}")
        }
    }

    @PluginMethod
    fun scheduleReminders(call: PluginCall) {
        val hour1 = call.getInt("hour1") ?: 14
        val min1 = call.getInt("min1") ?: 0
        val hour2 = call.getInt("hour2") ?: 2
        val min2 = call.getInt("min2") ?: 0

        try {
            val prefs = context.getSharedPreferences("mwh_settings", Context.MODE_PRIVATE)
            prefs.edit()
                .putInt("remind1Hour", hour1)
                .putInt("remind1Min", min1)
                .putInt("remind2Hour", hour2)
                .putInt("remind2Min", min2)
                .apply()

            AlarmScheduler.schedule(context, hour1, min1, hour2, min2)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Error scheduling reminders: ${e.message}")
        }
    }

    @PluginMethod
    fun cancelReminders(call: PluginCall) {
        try {
            AlarmScheduler.cancelAll(context)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Error cancelling reminders: ${e.message}")
        }
    }

    /**
     * Возвращает расстояние (в метрах) от текущего местоположения до указанной точки.
     */
    @SuppressLint("MissingPermission")
    @PluginMethod
    fun getDistanceToWork(call: PluginCall) {
        val lat = call.getDouble("lat")
        val lon = call.getDouble("lon")

        if (lat == null || lon == null) {
            call.reject("Missing lat or lon")
            return
        }

        if (!hasLocationPermission()) {
            call.reject("Нет разрешения на геолокацию")
            return
        }

        val locationRequest = LocationRequest.Builder(
            Priority.PRIORITY_HIGH_ACCURACY,
            5000L
        ).build()

        val callback = object : LocationCallback() {
            override fun onLocationResult(locationResult: LocationResult) {
                val location: Location? = locationResult.lastLocation
                if (location != null) {
                    val results = FloatArray(1)
                    Location.distanceBetween(lat, lon, location.latitude, location.longitude, results)
                    val distance = results[0].toDouble()

                    val result = JSObject()
                    result.put("distance", distance)
                    result.put("lat", location.latitude)
                    result.put("lon", location.longitude)
                    call.resolve(result)
                } else {
                    call.reject("Нет текущего местоположения")
                }
                fusedLocationClient.removeLocationUpdates(this)
            }
        }

        fusedLocationClient.requestLocationUpdates(
            locationRequest,
            callback,
            Looper.getMainLooper()
        )
    }

    private fun hasLocationPermission(): Boolean {
        val fine = ActivityCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ActivityCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }
}