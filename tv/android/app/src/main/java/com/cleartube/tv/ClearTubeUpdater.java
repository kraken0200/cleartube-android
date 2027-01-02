package com.cleartube.tv;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "ClearTubeUpdater")
public class ClearTubeUpdater extends Plugin {

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        try {
            getActivity().runOnUiThread(() -> {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("on", on);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("setKeepScreenOn failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        try {
            getActivity().runOnUiThread(() -> getActivity().finish());
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Exit failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void showKeyboard(PluginCall call) {
        try {
            getActivity().runOnUiThread(() -> {
                View v = getBridge().getWebView();
                if (v != null) {
                    // Only request WebView focus if it doesn't already have focus,
                    // otherwise Android TV/Firestick steals focus from the HTML <input>!
                    if (!v.hasFocus()) v.requestFocus();
                    InputMethodManager imm = (InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(v, InputMethodManager.SHOW_IMPLICIT);
                    }
                }
            });
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Show keyboard failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void hideKeyboard(PluginCall call) {
        try {
            getActivity().runOnUiThread(() -> {
                View v = getBridge().getWebView();
                if (v != null) {
                    InputMethodManager imm = (InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) imm.hideSoftInputFromWindow(v.getWindowToken(), 0);
                }
            });
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Hide keyboard failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            ret.put("versionCode", code);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String rawUrl = call.getString("url", "");
        if (rawUrl == null || !rawUrl.startsWith("https://")) {
            call.reject("Invalid HTTPS APK URL");
            return;
        }
        final Context ctx = getContext();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent perm = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            perm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(perm);
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("needsPermission", true);
            ret.put("message", "Enable 'Install unknown apps' for ClearTube TV, then tap Update again.");
            call.resolve(ret);
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = rawUrl;
                int redirects = 0;
                while (redirects < 8) {
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "ClearTube-TV-Updater");
                    conn.connect();
                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) throw new Exception("Empty redirect");
                        currentUrl = loc;
                        redirects++;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        throw new Exception("HTTP " + code);
                    }
                    break;
                }

                long total = conn.getContentLengthLong();
                File outFile = new File(ctx.getCacheDir(), "cleartube-tv-update.apk");
                if (outFile.exists()) outFile.delete();

                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(outFile);
                byte[] buf = new byte[16384];
                long readTotal = 0;
                int lastPct = -1;
                int n;
                if (total <= 0) {
                    JSObject ev = new JSObject();
                    ev.put("percent", -1);
                    notifyListeners("updateProgress", ev);
                }
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    readTotal += n;
                    if (total > 0) {
                        int pct = (int) Math.min(100, (readTotal * 100L) / total);
                        if (pct != lastPct && (pct % 2 == 0 || pct == 100)) {
                            lastPct = pct;
                            JSObject ev = new JSObject();
                            ev.put("percent", pct);
                            notifyListeners("updateProgress", ev);
                        }
                    }
                }
                out.flush();
                out.close();
                in.close();

                if (outFile.length() < 500000) {
                    throw new Exception("Downloaded APK is incomplete (" + outFile.length() + " bytes)");
                }

                Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                ctx.startActivity(install);

                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Update failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private static final String PREFS_NAME = "cleartube_tv_state_prefs";
    private static final String PREFS_KEY = "store_json";

    private String readAllUtf8(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
        return bos.toString(StandardCharsets.UTF_8.name());
    }

    @PluginMethod
    public void savePrefs(PluginCall call) {
        final String json = call.getString("data", "");
        try {
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putString(PREFS_KEY, json).apply();
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Prefs save failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void loadBackup(PluginCall call) {
        final String fileName = call.getString("fileName", "cleartube-tv-backup.json");
        try {
            Context ctx = getContext();
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String prefJson = sp.getString(PREFS_KEY, "");
            if (prefJson != null && prefJson.trim().length() > 10) {
                JSObject ret = new JSObject();
                ret.put("found", true);
                ret.put("source", "prefs");
                ret.put("data", prefJson);
                call.resolve(ret);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = ctx.getContentResolver();
                try (Cursor cur = cr.query(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    new String[]{MediaStore.Downloads._ID},
                    MediaStore.Downloads.DISPLAY_NAME + "=?",
                    new String[]{fileName},
                    MediaStore.Downloads.DATE_MODIFIED + " DESC"
                )) {
                    if (cur != null && cur.moveToFirst()) {
                        long id = cur.getLong(0);
                        Uri uri = Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id));
                        try (InputStream is = cr.openInputStream(uri)) {
                            if (is != null) {
                                String txt = readAllUtf8(is);
                                if (txt.trim().length() > 10) {
                                    JSObject ret = new JSObject();
                                    ret.put("found", true);
                                    ret.put("source", "downloads");
                                    ret.put("data", txt);
                                    call.resolve(ret);
                                    return;
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }
            File[] candidates = new File[]{
                new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "ClearTube/" + fileName),
                new File(ctx.getExternalFilesDir(null), "ClearTube/" + fileName)
            };
            for (File f : candidates) {
                if (f != null && f.exists() && f.canRead() && f.length() > 10) {
                    try (FileInputStream fis = new FileInputStream(f)) {
                        String txt = readAllUtf8(fis);
                        if (txt.trim().length() > 10) {
                            JSObject ret = new JSObject();
                            ret.put("found", true);
                            ret.put("source", "file");
                            ret.put("data", txt);
                            call.resolve(ret);
                            return;
                        }
                    } catch (Exception ignored) {}
                }
            }
            JSObject ret = new JSObject();
            ret.put("found", false);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("found", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void saveBackup(PluginCall call) {
        final String json = call.getString("data", "");
        final String fileName = call.getString("fileName", "cleartube-tv-backup.json");
        try {
            Context ctx = getContext();
            ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString(PREFS_KEY, json).apply();
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = ctx.getContentResolver();
                try (Cursor cur = cr.query(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    new String[]{MediaStore.Downloads._ID},
                    MediaStore.Downloads.DISPLAY_NAME + "=?",
                    new String[]{fileName}, null
                )) {
                    if (cur != null) {
                        while (cur.moveToNext()) {
                            long id = cur.getLong(0);
                            cr.delete(Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id)), null, null);
                        }
                    }
                } catch (Exception ignored) {}
                ContentValues vals = new ContentValues();
                vals.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                vals.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                vals.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ClearTube");
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, vals);
                if (uri != null) {
                    try (OutputStream os = cr.openOutputStream(uri)) {
                        if (os != null) os.write(bytes);
                    }
                }
            } else {
                File dir = new File(ctx.getExternalFilesDir(null), "ClearTube");
                if (!dir.exists()) dir.mkdirs();
                try (FileOutputStream os = new FileOutputStream(new File(dir, fileName))) {
                    os.write(bytes);
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("location", "Downloads/ClearTube/" + fileName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Backup failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deleteBackup(PluginCall call) {
        final String fileName = call.getString("fileName", "cleartube-tv-backup.json");
        try {
            Context ctx = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = ctx.getContentResolver();
                try (Cursor cur = cr.query(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    new String[]{MediaStore.Downloads._ID},
                    MediaStore.Downloads.DISPLAY_NAME + "=?",
                    new String[]{fileName}, null
                )) {
                    if (cur != null) {
                        while (cur.moveToNext()) {
                            long id = cur.getLong(0);
                            cr.delete(Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id)), null, null);
                        }
                    }
                } catch (Exception ignored) {}
            } else {
                File f = new File(new File(ctx.getExternalFilesDir(null), "ClearTube"), fileName);
                if (f.exists()) f.delete();
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Delete backup failed: " + e.getMessage());
        }
    }
}
