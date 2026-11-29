package com.berzik.chesslabels;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle s) {
    registerPlugin(StockfishPlugin.class);
    super.onCreate(s);
  }
}