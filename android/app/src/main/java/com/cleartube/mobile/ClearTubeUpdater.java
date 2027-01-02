package com.cleartube.mobile;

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
            ret.put("message", "Enable 'Install unknown apps' for ClearTube, then tap Update again.");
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
                    conn.setRequestProperty("User-Agent", "ClearTube-Updater");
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
                File outFile = new File(ctx.getCacheDir(), "cleartube-update.apk");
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

    private static final String PREFS_NAME = "cleartube_state_prefs";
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
        final String fileName = call.getString("fileName", "cleartube-backup.json");
        try {
            Context ctx = getContext();
            // 1. Check native SharedPreferences first (survives updates & WebView cache clears)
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
            // 2. Check MediaStore Downloads/ClearTube/<fileName> (Android 10+)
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
            // 3. Direct File fallback (public Downloads & app-external ClearTube dir)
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
        final String fileName = call.getString("fileName", "cleartube-backup.json");
        try {
            Context ctx = getContext();
            // Always mirror to native SharedPreferences so in-place updates never lose state
            ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString(PREFS_KEY, json).apply();
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver cr = ctx.getContentResolver();
                // Replace previous backup created by this install if present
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
        final String fileName = call.getString("fileName", "cleartube-backup.json");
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

    private File getOfflineDir() {
        File dir = new File(getContext().getFilesDir(), "offline");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private org.json.JSONArray readOfflineMeta() {
        try {
            SharedPreferences sp = getContext().getSharedPreferences("cleartube_offline", Context.MODE_PRIVATE);
            String raw = sp.getString("items", "[]");
            return new org.json.JSONArray(raw);
        } catch (Exception e) {
            return new org.json.JSONArray();
        }
    }

    private void writeOfflineMeta(org.json.JSONArray arr) {
        SharedPreferences sp = getContext().getSharedPreferences("cleartube_offline", Context.MODE_PRIVATE);
        sp.edit().putString("items", arr.toString()).apply();
    }

    @PluginMethod
    public void listOffline(PluginCall call) {
        try {
            org.json.JSONArray src = readOfflineMeta();
            org.json.JSONArray clean = new org.json.JSONArray();
            File dir = getOfflineDir();
            boolean changed = false;
            for (int i = 0; i < src.length(); i++) {
                org.json.JSONObject item = src.optJSONObject(i);
                if (item == null) continue;
                String vid = item.optString("videoId", "");
                File f = new File(dir, vid + ".mp4");
                if (vid.isEmpty() || !f.exists() || f.length() < 1024) {
                    changed = true;
                    continue;
                }
                item.put("filePath", f.getAbsolutePath());
                item.put("sizeBytes", f.length());
                clean.put(item);
            }
            if (changed) writeOfflineMeta(clean);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("items", clean);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("List offline failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deleteOffline(PluginCall call) {
        final String videoId = call.getString("videoId", "");
        if (videoId == null || !videoId.matches("^[A-Za-z0-9_-]{4,24}$")) {
            call.reject("Invalid videoId");
            return;
        }
        try {
            File f = new File(getOfflineDir(), videoId + ".mp4");
            if (f.exists()) f.delete();
            org.json.JSONArray src = readOfflineMeta();
            org.json.JSONArray next = new org.json.JSONArray();
            for (int i = 0; i < src.length(); i++) {
                org.json.JSONObject item = src.optJSONObject(i);
                if (item != null && !videoId.equals(item.optString("videoId"))) next.put(item);
            }
            writeOfflineMeta(next);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Delete offline failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadOffline(PluginCall call) {
        final String videoId = call.getString("videoId", "");
        final String rawUrl = call.getString("url", "");
        final String title = call.getString("title", "Video");
        final String channel = call.getString("channel", "");
        final String thumbnail = call.getString("thumbnail", "");
        final String duration = call.getString("duration", "");
        final long durationSec = call.getInt("durationSec", 0);

        if (videoId == null || !videoId.matches("^[A-Za-z0-9_-]{4,24}$")) {
            call.reject("Invalid videoId");
            return;
        }
        if (rawUrl == null || !rawUrl.startsWith("https://")) {
            call.reject("Invalid HTTPS video URL");
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            File tmpFile = new File(getOfflineDir(), videoId + ".tmp");
            File outFile = new File(getOfflineDir(), videoId + ".mp4");
            try {
                URL url = new URL(rawUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
                long total = conn.getContentLengthLong();
                long readTotal = 0;
                int lastPct = -1;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        readTotal += n;
                        if (total > 0) {
                            int pct = (int) Math.min(100, (readTotal * 100L) / total);
                            if (pct != lastPct && (pct % 4 == 0 || pct == 100)) {
                                lastPct = pct;
                                JSObject ev = new JSObject();
                                ev.put("videoId", videoId);
                                ev.put("percent", pct);
                                notifyListeners("offlineProgress", ev);
                            }
                        }
                    }
                    out.flush();
                }
                if (tmpFile.length() < 4096) throw new Exception("Downloaded file is empty or blocked");
                if (outFile.exists()) outFile.delete();
                if (!tmpFile.renameTo(outFile)) throw new Exception("Could not save video file");

                org.json.JSONArray src = readOfflineMeta();
                org.json.JSONArray next = new org.json.JSONArray();
                org.json.JSONObject entry = new org.json.JSONObject();
                entry.put("videoId", videoId);
                entry.put("title", title);
                entry.put("channel", channel);
                entry.put("thumbnail", thumbnail);
                entry.put("duration", duration);
                entry.put("durationSec", durationSec);
                entry.put("sizeBytes", outFile.length());
                entry.put("filePath", outFile.getAbsolutePath());
                entry.put("savedAt", System.currentTimeMillis());
                next.put(entry);
                for (int i = 0; i < src.length(); i++) {
                    org.json.JSONObject item = src.optJSONObject(i);
                    if (item != null && !videoId.equals(item.optString("videoId"))) next.put(item);
                }
                writeOfflineMeta(next);

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("item", entry);
                call.resolve(ret);
            } catch (Exception e) {
                if (tmpFile.exists()) tmpFile.delete();
                call.reject("Download failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }
}
