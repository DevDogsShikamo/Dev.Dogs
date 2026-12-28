package com.devdogsco.pruebas;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle estado) {
        registerPlugin(BytePlugin.class); // before super: that is where the page starts
        super.onCreate(estado);
    }
}
