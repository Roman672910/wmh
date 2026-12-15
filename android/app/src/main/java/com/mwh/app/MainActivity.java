package com.mwh.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NotificationPlugin.class);
        registerPlugin(NoteIntentPlugin.class);
        super.onCreate(savedInstanceState);
        handleNoteIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNoteIntent(intent);
    }

    private void handleNoteIntent(Intent intent) {
        if (intent == null) return;
        String noteDate = intent.getStringExtra("open_note_date");
        if (noteDate != null && !noteDate.isEmpty()) {
            NoteIntentPlugin.pendingNoteDate = noteDate;
        }
    }
}