package com.mwh.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "NoteIntentPlugin")
class NoteIntentPlugin : Plugin() {

    companion object {
        @JvmField
        @Volatile
        var pendingNoteDate: String? = null
    }

    @PluginMethod
    fun getPendingNoteDate(call: PluginCall) {
        val res = JSObject()
        res.put("date", pendingNoteDate ?: "")
        pendingNoteDate = null
        call.resolve(res)
    }
}