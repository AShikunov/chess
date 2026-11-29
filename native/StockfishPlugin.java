package com.berzik.chesslabels;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;

@CapacitorPlugin(name = "Stockfish")
public class StockfishPlugin extends Plugin {
  private Process p;
  private BufferedWriter w;

  @PluginMethod
  public void start(PluginCall c) {
    try {
      if (p != null) p.destroy();
      String bin = getContext().getApplicationInfo().nativeLibraryDir + "/libstockfish.so";
      final Process q = new ProcessBuilder(bin).redirectErrorStream(true).start();
      p = q;
      w = new BufferedWriter(new OutputStreamWriter(q.getOutputStream()));
      new Thread(() -> {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(q.getInputStream()))) {
          String l;
          while ((l = r.readLine()) != null) {
            JSObject o = new JSObject(); o.put("line", l);
            notifyListeners("out", o);
          }
        } catch (Exception e) {}
      }).start();
      c.resolve();
    } catch (Exception e) { c.reject(String.valueOf(e.getMessage())); }
  }

  @PluginMethod
  public void send(PluginCall c) {
    try {
      synchronized (this) { w.write(c.getString("cmd") + "\n"); w.flush(); }
      c.resolve();
    } catch (Exception e) { c.reject(String.valueOf(e.getMessage())); }
  }
}