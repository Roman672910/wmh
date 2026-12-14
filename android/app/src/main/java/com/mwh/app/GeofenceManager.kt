package com.mwh.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.os.Build
import android.os.Looper
import androidx.core.app.ActivityCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingClient
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

class GeofenceManager(private val context: Context) {

    private val geofencingClient: GeofencingClient = LocationServices.getGeofencingClient(context)
    private val fusedLocationClient: FusedLocationProviderClient = LocationServices.getFusedLocationProviderClient(context)

    private val geofencePendingIntent: PendingIntent by lazy {
        val intent = Intent(context, GeofenceBroadcastReceiver::class.java)
        PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
    }

    @SuppressLint("MissingPermission")
    fun register(lat: Double, lon: Double, radius: Float) {
        if (!hasLocationPermission()) {
            android.util.Log.e("GeofenceManager", "Нет разрешения на геолокацию")
            return
        }

        // Сбрасываем статус перед регистрацией
        val prefs = context.getSharedPreferences("mwh_widget", Context.MODE_PRIVATE)
        prefs.edit().putBoolean("isAtWork", false).apply()

        removeAll()

        val geofence = Geofence.Builder()
            .setRequestId("work_place")
            .setCircularRegion(lat, lon, radius)
            .setExpirationDuration(Geofence.NEVER_EXPIRE)
            .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER or Geofence.GEOFENCE_TRANSITION_EXIT)
            .build()

        val request = GeofencingRequest.Builder()
            .setInitialTrigger(GeofencingRequest.INITIAL_TRIGGER_ENTER)
            .addGeofence(geofence)
            .build()

        geofencingClient.addGeofences(request, geofencePendingIntent)
            .addOnSuccessListener {
                android.util.Log.d("GeofenceManager", "Геофенс зарегистрирован: $lat, $lon, радиус $radius м")
                // Проверяем текущее местоположение
                checkCurrentLocation(lat, lon, radius)
            }
            .addOnFailureListener { e ->
                android.util.Log.e("GeofenceManager", "Ошибка регистрации геофенса: ${e.message}")
            }
    }

    /**
     * Проверяет текущее местоположение и, если в зоне, ставит isAtWork = true.
     */
    @SuppressLint("MissingPermission")
    private fun checkCurrentLocation(centerLat: Double, centerLon: Double, radius: Float) {
        if (!hasLocationPermission()) return

        val locationRequest = LocationRequest.Builder(
            Priority.PRIORITY_HIGH_ACCURACY,
            10000L
        ).build()

        val callback = object : LocationCallback() {
            override fun onLocationResult(locationResult: LocationResult) {
                val location: Location? = locationResult.lastLocation
                if (location != null) {
                    val distance = calculateDistance(
                        centerLat, centerLon,
                        location.latitude, location.longitude
                    )
                    val isAtWork = distance <= radius
                    android.util.Log.d("GeofenceManager", "Расстояние до работы: $distance м, isAtWork=$isAtWork")

                    val prefs = context.getSharedPreferences("mwh_widget", Context.MODE_PRIVATE)
                    prefs.edit().putBoolean("isAtWork", isAtWork).apply()
                    WorkWidgetProvider.updateAllWidgets(context)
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

    /**
     * Расстояние между двумя точками (в метрах).
     */
    private fun calculateDistance(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Float {
        val results = FloatArray(1)
        Location.distanceBetween(lat1, lon1, lat2, lon2, results)
        return results[0]
    }

    fun removeAll() {
        geofencingClient.removeGeofences(geofencePendingIntent)
            .addOnSuccessListener {
                android.util.Log.d("GeofenceManager", "Геофенсы удалены")
            }
            .addOnFailureListener { e ->
                android.util.Log.e("GeofenceManager", "Ошибка удаления геофенсов: ${e.message}")
            }
    }

    private fun hasLocationPermission(): Boolean {
        val fine = ActivityCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ActivityCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED

        if (!fine && !coarse) return false

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val background = ActivityCompat.checkSelfPermission(
                context, Manifest.permission.ACCESS_BACKGROUND_LOCATION
            ) == PackageManager.PERMISSION_GRANTED
            return background
        }
        return true
    }
}