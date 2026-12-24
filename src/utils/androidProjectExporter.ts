import JSZip from 'jszip';
import { CURRENT_APP_VERSION } from './appVersion';

export interface AndroidExportOptions {
  mode?: 'offline-bundle' | 'remote-url';
  appUrl?: string;
  adMobAppId?: string;
}

const APP_VERSION_CODE = 6;
const APP_VERSION_NAME = CURRENT_APP_VERSION;
const ANDROID_PACKAGE = 'com.hisabbondhu';

export const ANDROID_APK_WORKFLOW_YAML = `name: Build HisabBondhu APK v${APP_VERSION_NAME}

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Unpack Source ZIP and Verify Project
        id: prep
        run: |
          ZIP_FILE=$(ls -1 *.zip 2>/dev/null | head -n 1 || true)
          if [ -n "$ZIP_FILE" ]; then
            unzip -o "$ZIP_FILE"
          fi
          if [ -f build.gradle.kts ] && [ -f app/build.gradle.kts ]; then
            echo "ready=true" >> "$GITHUB_OUTPUT"
          else
            echo "ready=false" >> "$GITHUB_OUTPUT"
            echo "Upload HisabBondhu-v2-Android-Source.zip to main branch to build APK."
          fi
      - uses: actions/setup-node@v4
        if: steps.prep.outputs.ready == 'true'
        with:
          node-version: '22'
      - name: Build Bundled Web App and OTA Bundle
        if: steps.prep.outputs.ready == 'true'
        run: |
          if [ -f web/package.json ]; then
            cd web
            npm install --legacy-peer-deps --no-audit --no-fund
            DISABLE_PWA=true npm run build
            rm -rf dist/assets/aistudio
            cd ..
            rm -rf app/src/main/assets
            mkdir -p app/src/main/assets
            cp -r web/dist/* app/src/main/assets/
            test -f app/src/main/assets/index.html
            rm -f HisabBondhu-OTA.zip
            (cd app/src/main/assets && zip -r ../../../HisabBondhu-OTA.zip .)
          fi
      - uses: actions/setup-java@v4
        if: steps.prep.outputs.ready == 'true'
        with:
          distribution: 'temurin'
          java-version: '17'
      - name: Cache Android Debug Keystore
        if: steps.prep.outputs.ready == 'true'
        uses: actions/cache@v4
        with:
          path: ~/.android
          key: hisabbondhu-android-key-\${{ github.repository }}
      - uses: gradle/actions/setup-gradle@v4
        if: steps.prep.outputs.ready == 'true'
        with:
          gradle-version: '8.9'
      - name: Run Ledger Unit Tests
        if: steps.prep.outputs.ready == 'true'
        run: gradle testDebugUnitTest
      - name: Build Release APK
        if: steps.prep.outputs.ready == 'true'
        env:
          KEYSTORE_PATH: \${{ secrets.KEYSTORE_PATH }}
          KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}
        run: |
          gradle assembleRelease
          APK_SRC=$(ls -1 app/build/outputs/apk/release/*.apk | head -n 1)
          cp "$APK_SRC" "HisabBondhu-v${APP_VERSION_NAME}.apk"
      - uses: actions/upload-artifact@v4
        if: steps.prep.outputs.ready == 'true'
        with:
          name: HisabBondhu-v${APP_VERSION_NAME}-APK
          path: HisabBondhu-v${APP_VERSION_NAME}.apk
      - uses: actions/upload-artifact@v4
        if: steps.prep.outputs.ready == 'true' && hashFiles('HisabBondhu-OTA.zip') != ''
        with:
          name: HisabBondhu-v${APP_VERSION_NAME}-OTA-Bundle
          path: HisabBondhu-OTA.zip
      - name: Publish GitHub Release (Direct Update Link)
        if: steps.prep.outputs.ready == 'true'
        continue-on-error: true
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          TAG="v${APP_VERSION_NAME}"
          FILES="HisabBondhu-v${APP_VERSION_NAME}.apk"
          if [ -f HisabBondhu-OTA.zip ]; then
            FILES="$FILES HisabBondhu-OTA.zip"
          fi
          if gh release view "$TAG" >/dev/null 2>&1; then
            gh release upload "$TAG" $FILES --clobber
          else
            gh release create "$TAG" $FILES --title "HisabBondhu $TAG" --notes "Direct APK and In-App OTA Update Bundle for HisabBondhu $TAG" --latest
          fi
`;

const webSourceLoaders = import.meta.glob(
  [
    '/index.html',
    '/package.json',
    '/tsconfig.json',
    '/vite.config.ts',
    '/firebase-applet-config.json',
    '/src/**/*.{ts,tsx,css}',
    '!/src/utils/androidProjectExporter.ts',
  ],
  { query: '?raw', import: 'default' }
) as Record<string, () => Promise<string>>;

const PUBLIC_ASSET_PATHS = [
  '/app-logo.png',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
];

function escapeKotlinString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$');
}

export function getDefaultAndroidAppUrl(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const { origin, hostname } = window.location;
  if (
    hostname.startsWith('ais-dev-') ||
    hostname.startsWith('ais-pre-') ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1'
  ) {
    return '';
  }
  return origin;
}

const KOTLIN_OTA_HELPER_METHODS = `    private fun interceptOtaRequest(url: Uri): WebResourceResponse? {
        return try {
            val otaDir = File(filesDir, "ota_web")
            val indexFile = File(otaDir, "index.html")
            if (!indexFile.exists()) return null

            var rel = (url.path ?: "/").trimStart('/')
            if (rel.isEmpty()) rel = "index.html"

            var target = File(otaDir, rel)
            val rootPath = otaDir.canonicalPath
            val targetPath = target.canonicalPath
            if (targetPath != rootPath && !targetPath.startsWith(rootPath + File.separator)) {
                return null
            }

            if (!target.exists() || target.isDirectory) {
                if (!rel.contains('.')) {
                    target = indexFile
                } else {
                    return null
                }
            }

            val lower = target.name.lowercase()
            val mime = when {
                lower.endsWith(".html") || lower.endsWith(".htm") -> "text/html"
                lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript"
                lower.endsWith(".css") -> "text/css"
                lower.endsWith(".json") || lower.endsWith(".webmanifest") -> "application/json"
                lower.endsWith(".svg") -> "image/svg+xml"
                lower.endsWith(".png") -> "image/png"
                lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
                lower.endsWith(".webp") -> "image/webp"
                lower.endsWith(".ico") -> "image/x-icon"
                lower.endsWith(".woff2") -> "font/woff2"
                lower.endsWith(".woff") -> "font/woff"
                lower.endsWith(".ttf") -> "font/ttf"
                lower.endsWith(".txt") -> "text/plain"
                else -> "application/octet-stream"
            }
            val encoding = if (
                mime.startsWith("text/") ||
                mime == "application/javascript" ||
                mime == "application/json" ||
                mime == "image/svg+xml"
            ) {
                "UTF-8"
            } else {
                null
            }
            val cacheControl = if (lower.endsWith(".html")) "no-cache" else "public, max-age=31536000"
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Cache-Control" to cacheControl
            )
            WebResourceResponse(mime, encoding, 200, "OK", headers, FileInputStream(target))
        } catch (_: Throwable) {
            null
        }
    }

    private fun emitOtaProgress(stage: String, percent: Int, message: String) {
        val quotedStage = JSONObject.quote(stage)
        val quotedMsg = JSONObject.quote(message)
        runOnUiThread {
            try {
                webView?.evaluateJavascript(
                    "window.__hisabOtaCallback && window.__hisabOtaCallback($quotedStage, $percent, $quotedMsg);",
                    null
                )
            } catch (_: Throwable) {
            }
        }
    }

    private fun downloadFileFollowingRedirects(
        startUrl: String,
        destFile: File,
        onProgress: (Int) -> Unit
    ) {
        var currentUrl = startUrl
        var redirects = 0
        var conn: HttpURLConnection? = null
        while (redirects < 6) {
            val connection = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 30000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "HisabBondhu-Android")
            }
            val code = connection.responseCode
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 || code == 308
            ) {
                val loc = connection.getHeaderField("Location")
                connection.disconnect()
                if (loc.isNullOrBlank()) {
                    throw IllegalStateException("ডাউনলোড লিংক পাওয়া যায়নি")
                }
                currentUrl = URL(URL(currentUrl), loc).toString()
                redirects += 1
                continue
            }
            conn = connection
            break
        }

        val activeConn = conn ?: throw IllegalStateException("সার্ভারে সংযোগ করা যায়নি")
        try {
            val status = activeConn.responseCode
            if (status < 200 || status >= 300) {
                throw IllegalStateException("আপডেট ডাউনলোড ব্যর্থ (HTTP $status)")
            }
            val totalBytes = activeConn.contentLengthLong
            val maxBytes = 50L * 1024L * 1024L
            var downloaded = 0L
            var lastReported = 10

            activeConn.inputStream.use { input ->
                FileOutputStream(destFile).use { output ->
                    val buffer = ByteArray(8192)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        downloaded += read
                        if (downloaded > maxBytes) {
                            throw IllegalStateException("আপডেট ফাইলের সাইজ অনেক বড়")
                        }
                        output.write(buffer, 0, read)
                        val pct = if (totalBytes > 0L) {
                            (10 + ((downloaded * 70L) / totalBytes).toInt()).coerceIn(10, 80)
                        } else {
                            (10 + ((downloaded / 32768L).toInt() * 4)).coerceIn(10, 78)
                        }
                        if (pct >= lastReported + 4) {
                            lastReported = pct
                            onProgress(pct)
                        }
                    }
                }
            }
        } finally {
            activeConn.disconnect()
        }
    }

    private fun unzipSafely(zipFile: File, destDir: File) {
        val destCanonical = destDir.canonicalPath
        ZipInputStream(BufferedInputStream(FileInputStream(zipFile))).use { zis ->
            var entry = zis.nextEntry
            val buffer = ByteArray(8192)
            while (entry != null) {
                val outFile = File(destDir, entry.name)
                val outCanonical = outFile.canonicalPath
                if (outCanonical != destCanonical && !outCanonical.startsWith(destCanonical + File.separator)) {
                    throw SecurityException("অনিরাপদ ZIP পাথ")
                }
                if (entry.isDirectory) {
                    outFile.mkdirs()
                } else {
                    outFile.parentFile?.mkdirs()
                    FileOutputStream(outFile).use { fos ->
                        while (true) {
                            val count = zis.read(buffer)
                            if (count <= 0) break
                            fos.write(buffer, 0, count)
                        }
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }
    }`;

const KOTLIN_OTA_BRIDGE_METHODS = `        @JavascriptInterface
        fun getOtaVersion(): String {
            return try {
                val f = File(filesDir, "ota_version.txt")
                if (f.exists()) f.readText().trim() else ""
            } catch (_: Throwable) {
                ""
            }
        }

        @JavascriptInterface
        fun clearOtaUpdate() {
            try {
                File(filesDir, "ota_web").deleteRecursively()
                File(filesDir, "ota_version.txt").delete()
            } catch (_: Throwable) {
            }
        }

        @JavascriptInterface
        fun installOtaUpdate(zipUrl: String, targetVersion: String) {
            val cleanUrl = zipUrl.trim()
            if (!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("http://")) {
                emitOtaProgress("error", 0, "সঠিক https:// আপডেট লিংক দিন")
                return
            }
            if (!otaUpdating.compareAndSet(false, true)) {
                return
            }
            Thread {
                val tmpZip = File(cacheDir, "ota_bundle.zip")
                val tmpDir = File(filesDir, "ota_tmp")
                val bakDir = File(filesDir, "ota_bak")
                val otaDir = File(filesDir, "ota_web")
                try {
                    emitOtaProgress("downloading", 10, "নতুন আপডেট ডাউনলোড হচ্ছে...")
                    downloadFileFollowingRedirects(cleanUrl, tmpZip) { pct ->
                        emitOtaProgress("downloading", pct, "আপডেট ডাউনলোড হচ্ছে... $pct%")
                    }

                    if (!tmpZip.exists() || tmpZip.length() < 512L) {
                        throw IllegalStateException("আপডেট ফাইলটি সম্পূর্ণ ডাউনলোড হয়নি।")
                    }

                    val magic = ByteArray(2)
                    FileInputStream(tmpZip).use { it.read(magic) }
                    if (magic[0] != 0x50.toByte() || magic[1] != 0x4B.toByte()) {
                        throw IllegalStateException("লিংক থেকে সঠিক .zip পাওয়া যায়নি। GitHub Releases-এর সরাসরি HisabBondhu-OTA.zip লিংক ব্যবহার করুন।")
                    }

                    emitOtaProgress("installing", 85, "অ্যাপ আপডেট ইনস্টল হচ্ছে...")
                    if (tmpDir.exists()) tmpDir.deleteRecursively()
                    tmpDir.mkdirs()
                    unzipSafely(tmpZip, tmpDir)

                    var sourceRoot = tmpDir
                    if (!File(sourceRoot, "index.html").exists()) {
                        val children = sourceRoot.listFiles()?.filter { it.isDirectory } ?: emptyList()
                        if (children.size == 1 && File(children[0], "index.html").exists()) {
                            sourceRoot = children[0]
                        }
                    }

                    if (!File(sourceRoot, "index.html").exists()) {
                        throw IllegalStateException("আপডেট ফাইলের ভেতরে index.html পাওয়া যায়নি।")
                    }

                    if (sourceRoot != tmpDir) {
                        val promoted = File(filesDir, "ota_promoted")
                        if (promoted.exists()) promoted.deleteRecursively()
                        if (!sourceRoot.renameTo(promoted)) {
                            throw IllegalStateException("আপডেট ফাইল প্রস্তুত করা যায়নি।")
                        }
                        tmpDir.deleteRecursively()
                        promoted.renameTo(tmpDir)
                    }

                    if (bakDir.exists()) bakDir.deleteRecursively()
                    if (otaDir.exists()) {
                        otaDir.renameTo(bakDir)
                    }
                    if (!tmpDir.renameTo(otaDir)) {
                        if (bakDir.exists()) bakDir.renameTo(otaDir)
                        throw IllegalStateException("নতুন আপডেট সক্রিয় করা যায়নি।")
                    }
                    if (bakDir.exists()) bakDir.deleteRecursively()

                    val cleanVer = targetVersion.trim()
                    if (cleanVer.isNotBlank()) {
                        File(filesDir, "ota_version.txt").writeText(cleanVer)
                    }

                    emitOtaProgress("done", 100, "আপডেট সম্পন্ন! অ্যাপ চালু হচ্ছে...")
                    runOnUiThread {
                        try {
                            webView?.clearCache(true)
                            webView?.postDelayed({
                                try {
                                    loadApp()
                                } catch (_: Throwable) {
                                }
                            }, 650L)
                        } catch (_: Throwable) {
                        }
                    }
                } catch (err: Throwable) {
                    val msg = err.message ?: "আপডেট সম্পন্ন করা যায়নি।"
                    emitOtaProgress("error", 0, msg)
                } finally {
                    try {
                        tmpZip.delete()
                    } catch (_: Throwable) {
                    }
                    otaUpdating.set(false)
                }
            }.start()
        }`;

function buildMainActivityPureWebView(useBundledAssets: boolean, targetUrl: string): string {
  return `package ${ANDROID_PACKAGE}

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

class MainActivity : ComponentActivity() {

    companion object {
        private const val USE_BUNDLED_ASSETS = ${useBundledAssets}
        private const val APP_URL = "${escapeKotlinString(targetUrl)}"
        private const val ASSETS_HOST = "appassets.androidplatform.net"
    }

    private var rootContainer: FrameLayout? = null
    private var webView: WebView? = null
    private lateinit var offlineOverlay: LinearLayout
    private var printWebView: WebView? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var backPressedOnceAt: Long = 0L
    private var lastTopInsetDp: Float = 0f
    private var lastBottomInsetDp: Float = 0f
    private val otaUpdating = AtomicBoolean(false)

    private val assetLoader: WebViewAssetLoader by lazy {
        WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(applicationContext))
            .build()
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback != null) {
            val uris = try {
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            } catch (_: Throwable) {
                null
            }
            callback.onReceiveValue(uris)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#070C0A"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        rootContainer = root

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            lastTopInsetDp = bars.top / density
            lastBottomInsetDp = bars.bottom / density
            pushSafeAreaInsetsToWeb(webView)
            windowInsets
        }

        try {
            val createdWebView = WebView(this).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                setBackgroundColor(Color.parseColor("#070C0A"))
            }
            webView = createdWebView
            offlineOverlay = createOfflineOverlay()

            root.addView(createdWebView)
            root.addView(offlineOverlay)
            setContentView(root)

            configureWebView(createdWebView)
            setupBackNavigation()
            loadApp()
        } catch (err: Throwable) {
            showStartupFallback(root, err)
        }
    }

    private fun pushSafeAreaInsetsToWeb(wv: WebView?) {
        if (wv == null) return
        val topPx = String.format(Locale.US, "%.2f", lastTopInsetDp)
        val bottomPx = String.format(Locale.US, "%.2f", lastBottomInsetDp)
        val js = """
            (function(){
              var r = document.documentElement;
              if (!r) return;
              r.style.setProperty('--android-safe-top', '${'$'}{topPx}px');
              r.style.setProperty('--android-safe-bottom', '${'$'}{bottomPx}px');
            })();
        """.trimIndent()
        try {
            wv.evaluateJavascript(js, null)
        } catch (_: Throwable) {
        }
    }

    private fun showStartupFallback(root: FrameLayout, err: Throwable) {
        try {
            root.removeAllViews()
            val box = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(64, 64, 64, 64)
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                addView(TextView(this@MainActivity).apply {
                    text = "অ্যাপ চালু করতে সমস্যা হয়েছে"
                    setTextColor(Color.WHITE)
                    textSize = 18f
                    gravity = Gravity.CENTER
                })
                addView(TextView(this@MainActivity).apply {
                    text = "ফোনের Android System WebView আপডেট বা চালু আছে কি না যাচাই করুন।\\n\\n" +
                        (err.message ?: err.javaClass.simpleName)
                    setTextColor(Color.parseColor("#B8C5BD"))
                    textSize = 13f
                    gravity = Gravity.CENTER
                    setPadding(0, 20, 0, 0)
                })
            }
            root.addView(box)
            setContentView(root)
        } catch (_: Throwable) {
        }
    }

    private fun createOfflineOverlay(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setBackgroundColor(Color.parseColor("#080B0A"))
            setPadding(64, 64, 64, 64)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            addView(TextView(this@MainActivity).apply {
                text = "সার্ভারে সংযোগ করা যায়নি"
                setTextColor(Color.WHITE)
                textSize = 20f
                gravity = Gravity.CENTER
            })
            addView(TextView(this@MainActivity).apply {
                text = "ইন্টারনেট সংযোগ বা আপনার অ্যাপ URL যাচাই করে আবার চেষ্টা করুন।"
                setTextColor(Color.parseColor("#B8C5BD"))
                textSize = 14f
                gravity = Gravity.CENTER
                setPadding(0, 20, 0, 40)
            })
            addView(Button(this@MainActivity).apply {
                text = "পুনরায় চেষ্টা করুন"
                setBackgroundColor(Color.parseColor("#00D084"))
                setTextColor(Color.parseColor("#080B0A"))
                setPadding(48, 24, 48, 24)
                setOnClickListener { loadApp() }
            })
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(wv: WebView) {
        try {
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            cookieManager.setAcceptThirdPartyCookies(wv, true)
        } catch (_: Throwable) {
        }

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            cacheMode = if (USE_BUNDLED_ASSETS || isNetworkAvailable()) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
        }

        wv.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        val appHost = try {
            (Uri.parse(APP_URL).host ?: "").lowercase()
        } catch (_: Throwable) {
            ""
        }

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return try {
                    val url = request?.url ?: return null
                    if (USE_BUNDLED_ASSETS && url.host?.lowercase() == ASSETS_HOST) {
                        val otaResp = interceptOtaRequest(url)
                        if (otaResp != null) return otaResp
                        val direct = assetLoader.shouldInterceptRequest(url)
                        if (direct != null) return direct
                        val path = url.path ?: "/"
                        if (!path.contains('.')) {
                            return assetLoader.shouldInterceptRequest(
                                Uri.parse("https://$ASSETS_HOST/index.html")
                            )
                        }
                    }
                    super.shouldInterceptRequest(view, request)
                } catch (_: Throwable) {
                    null
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                return try {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: ""
                    val host = uri.host?.lowercase() ?: ""

                    if (scheme == "tel" || scheme == "sms" || scheme == "mailto" ||
                        scheme == "whatsapp" || scheme == "intent" ||
                        host == "wa.me" || host.endsWith(".whatsapp.com")
                    ) {
                        openExternalUri(uri)
                        return true
                    }

                    val isAllowedInApp = host == appHost ||
                        host == ASSETS_HOST ||
                        host.endsWith(".firebaseapp.com") ||
                        host.endsWith(".web.app") ||
                        host == "accounts.google.com"

                    if (isAllowedInApp) {
                        return false
                    }

                    openExternalUri(uri)
                    true
                } catch (_: Throwable) {
                    false
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                offlineOverlay.visibility = View.GONE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectAndroidDownloadHook(view)
                pushSafeAreaInsetsToWeb(view)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (!USE_BUNDLED_ASSETS && request?.isForMainFrame == true) {
                    offlineOverlay.visibility = View.VISIBLE
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (!USE_BUNDLED_ASSETS && request?.isForMainFrame == true) {
                    val code = errorResponse?.statusCode ?: 0
                    if (code >= 400) {
                        offlineOverlay.visibility = View.VISIBLE
                    }
                }
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Throwable) {
                    this@MainActivity.filePathCallback = null
                    Toast.makeText(
                        this@MainActivity,
                        "ফাইল নির্বাচন খোলা যায়নি",
                        Toast.LENGTH_SHORT
                    ).show()
                    false
                }
            }
        }
    }

    private fun injectAndroidDownloadHook(view: WebView?) {
        val script = """
            (function() {
              if (window.__mbkAndroidHooked) return;
              window.__mbkAndroidHooked = true;
              var origClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                try {
                  var href = this.getAttribute('href') || this.href || '';
                  var dl = this.getAttribute('download');
                  if (this.hasAttribute('download') && window.AndroidBridge && typeof window.AndroidBridge.saveBase64File === 'function') {
                    var filename = dl || ('HisabBondhu-' + Date.now() + '.png');
                    if (href.indexOf('data:') === 0) {
                      var parts = href.split(',');
                      var meta = parts[0] || '';
                      var mimeMatch = meta.match(/^data:([^;]+)/i);
                      var mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
                      window.AndroidBridge.saveBase64File(filename, mime, parts[1] || '');
                      return;
                    }
                    if (href.indexOf('blob:') === 0) {
                      fetch(href).then(function(r) { return r.blob(); }).then(function(blob) {
                        var reader = new FileReader();
                        reader.onloadend = function() {
                          var res = String(reader.result || '');
                          var b64 = res.split(',')[1] || '';
                          window.AndroidBridge.saveBase64File(filename, blob.type || 'application/octet-stream', b64);
                        };
                        reader.readAsDataURL(blob);
                      });
                      return;
                    }
                  }
                } catch (err) {}
                return origClick.apply(this, arguments);
              };
            })();
        """.trimIndent()
        try {
            view?.evaluateJavascript(script, null)
        } catch (_: Throwable) {
        }
    }

    private fun loadApp() {
        val wv = webView ?: return
        offlineOverlay.visibility = View.GONE
        if (!USE_BUNDLED_ASSETS) {
            try {
                wv.settings.cacheMode = if (isNetworkAvailable()) {
                    WebSettings.LOAD_DEFAULT
                } else {
                    WebSettings.LOAD_CACHE_ELSE_NETWORK
                }
            } catch (_: Throwable) {
            }
        }
        wv.loadUrl(APP_URL)
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = webView
                if (wv != null) {
                    try {
                        wv.evaluateJavascript(
                            "(function(){ return typeof window.__hisabHandleBack === 'function' && window.__hisabHandleBack() === true; })()"
                        ) { result ->
                            if (result == "true") {
                                return@evaluateJavascript
                            }
                            val currentHost = try {
                                (Uri.parse(wv.url ?: "").host ?: "").lowercase()
                            } catch (_: Throwable) {
                                ""
                            }
                            val appHost = try {
                                (Uri.parse(APP_URL).host ?: "").lowercase()
                            } catch (_: Throwable) {
                                ""
                            }
                            val isAppShell = currentHost == ASSETS_HOST || (appHost.isNotEmpty() && currentHost == appHost)
                            if (!isAppShell && wv.canGoBack()) {
                                wv.goBack()
                            } else {
                                handleAppExitPress()
                            }
                        }
                        return
                    } catch (_: Throwable) {
                    }
                }
                handleAppExitPress()
            }
        })
    }

    private fun handleAppExitPress() {
        val now = System.currentTimeMillis()
        if (now - backPressedOnceAt < 2000L) {
            finish()
        } else {
            backPressedOnceAt = now
            Toast.makeText(
                this@MainActivity,
                "অ্যাপ বন্ধ করতে আবার Back চাপুন",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    private fun openExternalUri(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Throwable) {
            Toast.makeText(this, "সংশ্লিষ্ট অ্যাপ পাওয়া যায়নি", Toast.LENGTH_SHORT).show()
        }
    }

    private fun isNetworkAvailable(): Boolean {
        return try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Throwable) {
            false
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun saveBase64File(filename: String, mimeType: String, base64Data: String) {
            try {
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val cleanBase64 = base64Data.substringAfter("base64,", base64Data)
                val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/HisabBondhu")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    if (uri != null) {
                        contentResolver.openOutputStream(uri)?.use { out ->
                            out.write(bytes)
                        }
                    }
                } else {
                    @Suppress("DEPRECATION")
                    val dir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "HisabBondhu"
                    )
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { out ->
                        out.write(bytes)
                    }
                }

                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Downloads/HisabBondhu ফোল্ডারে সেভ হয়েছে: $safeName",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } catch (_: Throwable) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "ফাইল সেভ করতে সমস্যা হয়েছে",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }

        @JavascriptInterface
        fun printHtml(html: String, jobTitle: String) {
            runOnUiThread {
                try {
                    val pwv = WebView(this@MainActivity)
                    pwv.webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, url: String?) {
                            try {
                                val pm = getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
                                val safeTitle = jobTitle.ifBlank { "HisabBondhu-Report" }
                                val adapter = pwv.createPrintDocumentAdapter(safeTitle)
                                pm.print(safeTitle, adapter, PrintAttributes.Builder().build())
                            } catch (_: Throwable) {
                            }
                        }
                    }
                    pwv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
                    printWebView = pwv
                } catch (_: Throwable) {
                }
            }
        }

        @JavascriptInterface
        fun configureBannerAd(enabled: Boolean, unitId: String) {
            // Native AdMob SDK is omitted unless an AdMob App ID is configured; Web AdBanner handles ads safely.
        }

        @JavascriptInterface
        fun setThemeMode(isDark: Boolean) {
            runOnUiThread {
                try {
                    val bg = Color.parseColor(if (isDark) "#070C0A" else "#F1F7F4")
                    window.decorView.setBackgroundColor(bg)
                    rootContainer?.setBackgroundColor(bg)
                    webView?.setBackgroundColor(bg)
                    val controller = WindowCompat.getInsetsController(window, window.decorView)
                    controller.isAppearanceLightStatusBars = !isDark
                    controller.isAppearanceLightNavigationBars = !isDark
                } catch (_: Throwable) {
                }
            }
        }

${KOTLIN_OTA_BRIDGE_METHODS}
    }

${KOTLIN_OTA_HELPER_METHODS}

    override fun onResume() {
        super.onResume()
        try {
            webView?.onResume()
        } catch (_: Throwable) {
        }
    }

    override fun onPause() {
        try {
            webView?.onPause()
        } catch (_: Throwable) {
        }
        super.onPause()
    }

    override fun onDestroy() {
        try {
            printWebView?.destroy()
        } catch (_: Throwable) {
        }
        printWebView = null
        try {
            webView?.destroy()
        } catch (_: Throwable) {
        }
        webView = null
        super.onDestroy()
    }
}
`;
}

function buildMainActivityWithAdMob(useBundledAssets: boolean, targetUrl: string): string {
  return `package ${ANDROID_PACKAGE}

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

class MainActivity : ComponentActivity() {

    companion object {
        private const val USE_BUNDLED_ASSETS = ${useBundledAssets}
        private const val APP_URL = "${escapeKotlinString(targetUrl)}"
        private const val ASSETS_HOST = "appassets.androidplatform.net"
        private const val AD_DISMISS_COOLDOWN_MS = 15L * 60L * 1000L
    }

    private var rootContainer: FrameLayout? = null
    private var webView: WebView? = null
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var adContainer: LinearLayout
    private lateinit var adSlot: FrameLayout
    private var adView: AdView? = null
    private var currentAdUnitId: String = ""
    private var adLoadedSuccessfully: Boolean = false
    private var adDismissedUntilMs: Long = 0L
    private var printWebView: WebView? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var backPressedOnceAt: Long = 0L
    private var lastTopInsetDp: Float = 0f
    private var lastBottomInsetDp: Float = 0f
    private var lastBottomInsetPx: Int = 0
    private val otaUpdating = AtomicBoolean(false)

    private val assetLoader: WebViewAssetLoader by lazy {
        WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(applicationContext))
            .build()
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback != null) {
            val uris = try {
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            } catch (_: Throwable) {
                null
            }
            callback.onReceiveValue(uris)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#070C0A"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        rootContainer = root

        try {
            val mainColumn = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }

            val createdWebView = WebView(this).apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    0,
                    1f
                )
                setBackgroundColor(Color.parseColor("#070C0A"))
            }
            webView = createdWebView
            adContainer = createAdContainer()
            offlineOverlay = createOfflineOverlay()

            mainColumn.addView(createdWebView)
            mainColumn.addView(adContainer)

            root.addView(mainColumn)
            root.addView(offlineOverlay)
            setContentView(root)

            ViewCompat.setOnApplyWindowInsetsListener(root) { _, windowInsets ->
                val bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
                )
                val density = resources.displayMetrics.density.coerceAtLeast(1f)
                lastTopInsetDp = bars.top / density
                lastBottomInsetDp = bars.bottom / density
                lastBottomInsetPx = bars.bottom
                adContainer.setPadding(0, 0, 0, lastBottomInsetPx)
                pushSafeAreaInsetsToWeb(webView)
                windowInsets
            }

            try {
                MobileAds.initialize(this) {}
            } catch (_: Throwable) {
            }

            configureWebView(createdWebView)
            setupBackNavigation()
            loadApp()
        } catch (err: Throwable) {
            showStartupFallback(root, err)
        }
    }

    private fun pushSafeAreaInsetsToWeb(wv: WebView?) {
        if (wv == null) return
        val topPx = String.format(Locale.US, "%.2f", lastTopInsetDp)
        val effectiveBottom = if (::adContainer.isInitialized && adContainer.visibility == View.VISIBLE) {
            0f
        } else {
            lastBottomInsetDp
        }
        val bottomPx = String.format(Locale.US, "%.2f", effectiveBottom)
        val js = """
            (function(){
              var r = document.documentElement;
              if (!r) return;
              r.style.setProperty('--android-safe-top', '${'$'}{topPx}px');
              r.style.setProperty('--android-safe-bottom', '${'$'}{bottomPx}px');
            })();
        """.trimIndent()
        try {
            wv.evaluateJavascript(js, null)
        } catch (_: Throwable) {
        }
    }

    private fun showStartupFallback(root: FrameLayout, err: Throwable) {
        try {
            root.removeAllViews()
            val box = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(64, 64, 64, 64)
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                addView(TextView(this@MainActivity).apply {
                    text = "অ্যাপ চালু করতে সমস্যা হয়েছে"
                    setTextColor(Color.WHITE)
                    textSize = 18f
                    gravity = Gravity.CENTER
                })
                addView(TextView(this@MainActivity).apply {
                    text = (err.message ?: err.javaClass.simpleName)
                    setTextColor(Color.parseColor("#B8C5BD"))
                    textSize = 13f
                    gravity = Gravity.CENTER
                    setPadding(0, 20, 0, 0)
                })
            }
            root.addView(box)
            setContentView(root)
        } catch (_: Throwable) {
        }
    }

    private fun createAdContainer(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setBackgroundColor(Color.parseColor("#111815"))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )

            val divider = View(this@MainActivity).apply {
                setBackgroundColor(Color.parseColor("#26352D"))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    2
                )
            }
            addView(divider)

            val headerRow = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(24, 6, 16, 4)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            }

            headerRow.addView(TextView(this@MainActivity).apply {
                text = "স্পনসর বিজ্ঞাপন"
                setTextColor(Color.parseColor("#7F9186"))
                textSize = 10f
                layoutParams = LinearLayout.LayoutParams(
                    0,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    1f
                )
            })

            headerRow.addView(TextView(this@MainActivity).apply {
                text = "✕"
                setTextColor(Color.parseColor("#B8C5BD"))
                textSize = 13f
                setPadding(24, 6, 16, 6)
                setOnClickListener {
                    adDismissedUntilMs = System.currentTimeMillis() + AD_DISMISS_COOLDOWN_MS
                    adContainer.visibility = View.GONE
                }
            })

            addView(headerRow)

            adSlot = FrameLayout(this@MainActivity).apply {
                setPadding(0, 2, 0, 8)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            }
            addView(adSlot)
        }
    }

    private fun createOfflineOverlay(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setBackgroundColor(Color.parseColor("#080B0A"))
            setPadding(64, 64, 64, 64)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            addView(TextView(this@MainActivity).apply {
                text = "সার্ভারে সংযোগ করা যায়নি"
                setTextColor(Color.WHITE)
                textSize = 20f
                gravity = Gravity.CENTER
            })
            addView(TextView(this@MainActivity).apply {
                text = "ইন্টারনেট সংযোগ বা আপনার অ্যাপ URL যাচাই করে আবার চেষ্টা করুন।"
                setTextColor(Color.parseColor("#B8C5BD"))
                textSize = 14f
                gravity = Gravity.CENTER
                setPadding(0, 20, 0, 40)
            })
            addView(Button(this@MainActivity).apply {
                text = "পুনরায় চেষ্টা করুন"
                setBackgroundColor(Color.parseColor("#00D084"))
                setTextColor(Color.parseColor("#080B0A"))
                setPadding(48, 24, 48, 24)
                setOnClickListener { loadApp() }
            })
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(wv: WebView) {
        try {
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            cookieManager.setAcceptThirdPartyCookies(wv, true)
        } catch (_: Throwable) {
        }

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            cacheMode = if (USE_BUNDLED_ASSETS || isNetworkAvailable()) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
        }

        wv.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        val appHost = try {
            (Uri.parse(APP_URL).host ?: "").lowercase()
        } catch (_: Throwable) {
            ""
        }

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return try {
                    val url = request?.url ?: return null
                    if (USE_BUNDLED_ASSETS && url.host?.lowercase() == ASSETS_HOST) {
                        val otaResp = interceptOtaRequest(url)
                        if (otaResp != null) return otaResp
                        val direct = assetLoader.shouldInterceptRequest(url)
                        if (direct != null) return direct
                        val path = url.path ?: "/"
                        if (!path.contains('.')) {
                            return assetLoader.shouldInterceptRequest(
                                Uri.parse("https://$ASSETS_HOST/index.html")
                            )
                        }
                    }
                    super.shouldInterceptRequest(view, request)
                } catch (_: Throwable) {
                    null
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                return try {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: ""
                    val host = uri.host?.lowercase() ?: ""

                    if (scheme == "tel" || scheme == "sms" || scheme == "mailto" ||
                        scheme == "whatsapp" || scheme == "intent" ||
                        host == "wa.me" || host.endsWith(".whatsapp.com")
                    ) {
                        openExternalUri(uri)
                        return true
                    }

                    val isAllowedInApp = host == appHost ||
                        host == ASSETS_HOST ||
                        host.endsWith(".firebaseapp.com") ||
                        host.endsWith(".web.app") ||
                        host == "accounts.google.com"

                    if (isAllowedInApp) {
                        return false
                    }

                    openExternalUri(uri)
                    true
                } catch (_: Throwable) {
                    false
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                offlineOverlay.visibility = View.GONE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectAndroidDownloadHook(view)
                pushSafeAreaInsetsToWeb(view)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (!USE_BUNDLED_ASSETS && request?.isForMainFrame == true) {
                    offlineOverlay.visibility = View.VISIBLE
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (!USE_BUNDLED_ASSETS && request?.isForMainFrame == true) {
                    val code = errorResponse?.statusCode ?: 0
                    if (code >= 400) {
                        offlineOverlay.visibility = View.VISIBLE
                    }
                }
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Throwable) {
                    this@MainActivity.filePathCallback = null
                    Toast.makeText(
                        this@MainActivity,
                        "ফাইল নির্বাচন খোলা যায়নি",
                        Toast.LENGTH_SHORT
                    ).show()
                    false
                }
            }
        }
    }

    private fun injectAndroidDownloadHook(view: WebView?) {
        val script = """
            (function() {
              if (window.__mbkAndroidHooked) return;
              window.__mbkAndroidHooked = true;
              var origClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                try {
                  var href = this.getAttribute('href') || this.href || '';
                  var dl = this.getAttribute('download');
                  if (this.hasAttribute('download') && window.AndroidBridge && typeof window.AndroidBridge.saveBase64File === 'function') {
                    var filename = dl || ('HisabBondhu-' + Date.now() + '.png');
                    if (href.indexOf('data:') === 0) {
                      var parts = href.split(',');
                      var meta = parts[0] || '';
                      var mimeMatch = meta.match(/^data:([^;]+)/i);
                      var mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
                      window.AndroidBridge.saveBase64File(filename, mime, parts[1] || '');
                      return;
                    }
                    if (href.indexOf('blob:') === 0) {
                      fetch(href).then(function(r) { return r.blob(); }).then(function(blob) {
                        var reader = new FileReader();
                        reader.onloadend = function() {
                          var res = String(reader.result || '');
                          var b64 = res.split(',')[1] || '';
                          window.AndroidBridge.saveBase64File(filename, blob.type || 'application/octet-stream', b64);
                        };
                        reader.readAsDataURL(blob);
                      });
                      return;
                    }
                  }
                } catch (err) {}
                return origClick.apply(this, arguments);
              };
            })();
        """.trimIndent()
        try {
            view?.evaluateJavascript(script, null)
        } catch (_: Throwable) {
        }
    }

    private fun loadApp() {
        val wv = webView ?: return
        offlineOverlay.visibility = View.GONE
        if (!USE_BUNDLED_ASSETS) {
            try {
                wv.settings.cacheMode = if (isNetworkAvailable()) {
                    WebSettings.LOAD_DEFAULT
                } else {
                    WebSettings.LOAD_CACHE_ELSE_NETWORK
                }
            } catch (_: Throwable) {
            }
        }
        wv.loadUrl(APP_URL)
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val wv = webView
                if (wv != null) {
                    try {
                        wv.evaluateJavascript(
                            "(function(){ return typeof window.__hisabHandleBack === 'function' && window.__hisabHandleBack() === true; })()"
                        ) { result ->
                            if (result == "true") {
                                return@evaluateJavascript
                            }
                            val currentHost = try {
                                (Uri.parse(wv.url ?: "").host ?: "").lowercase()
                            } catch (_: Throwable) {
                                ""
                            }
                            val appHost = try {
                                (Uri.parse(APP_URL).host ?: "").lowercase()
                            } catch (_: Throwable) {
                                ""
                            }
                            val isAppShell = currentHost == ASSETS_HOST || (appHost.isNotEmpty() && currentHost == appHost)
                            if (!isAppShell && wv.canGoBack()) {
                                wv.goBack()
                            } else {
                                handleAppExitPress()
                            }
                        }
                        return
                    } catch (_: Throwable) {
                    }
                }
                handleAppExitPress()
            }
        })
    }

    private fun handleAppExitPress() {
        val now = System.currentTimeMillis()
        if (now - backPressedOnceAt < 2000L) {
            finish()
        } else {
            backPressedOnceAt = now
            Toast.makeText(
                this@MainActivity,
                "অ্যাপ বন্ধ করতে আবার Back চাপুন",
                Toast.LENGTH_SHORT
            ).show()
        }
    }

    private fun openExternalUri(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Throwable) {
            Toast.makeText(this, "সংশ্লিষ্ট অ্যাপ পাওয়া যায়নি", Toast.LENGTH_SHORT).show()
        }
    }

    private fun isNetworkAvailable(): Boolean {
        return try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Throwable) {
            false
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun saveBase64File(filename: String, mimeType: String, base64Data: String) {
            try {
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val cleanBase64 = base64Data.substringAfter("base64,", base64Data)
                val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/HisabBondhu")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    if (uri != null) {
                        contentResolver.openOutputStream(uri)?.use { out ->
                            out.write(bytes)
                        }
                    }
                } else {
                    @Suppress("DEPRECATION")
                    val dir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "HisabBondhu"
                    )
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { out ->
                        out.write(bytes)
                    }
                }

                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Downloads/HisabBondhu ফোল্ডারে সেভ হয়েছে: $safeName",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } catch (_: Throwable) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "ফাইল সেভ করতে সমস্যা হয়েছে",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }

        @JavascriptInterface
        fun printHtml(html: String, jobTitle: String) {
            runOnUiThread {
                try {
                    val pwv = WebView(this@MainActivity)
                    pwv.webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, url: String?) {
                            try {
                                val pm = getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
                                val safeTitle = jobTitle.ifBlank { "HisabBondhu-Report" }
                                val adapter = pwv.createPrintDocumentAdapter(safeTitle)
                                pm.print(safeTitle, adapter, PrintAttributes.Builder().build())
                            } catch (_: Throwable) {
                            }
                        }
                    }
                    pwv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
                    printWebView = pwv
                } catch (_: Throwable) {
                }
            }
        }

        @JavascriptInterface
        fun configureBannerAd(enabled: Boolean, unitId: String) {
            val cleanUnitId = unitId.trim()
            runOnUiThread {
                if (!enabled || cleanUnitId.isBlank() || !isNetworkAvailable()) {
                    adContainer.visibility = View.GONE
                    pushSafeAreaInsetsToWeb(webView)
                    if (!enabled) {
                        adSlot.removeAllViews()
                        adView?.destroy()
                        adView = null
                        currentAdUnitId = ""
                        adLoadedSuccessfully = false
                    }
                    return@runOnUiThread
                }

                if (System.currentTimeMillis() < adDismissedUntilMs) {
                    adContainer.visibility = View.GONE
                    pushSafeAreaInsetsToWeb(webView)
                    return@runOnUiThread
                }

                if (adView != null && currentAdUnitId == cleanUnitId) {
                    if (adLoadedSuccessfully) {
                        adContainer.visibility = View.VISIBLE
                        pushSafeAreaInsetsToWeb(webView)
                    }
                    return@runOnUiThread
                }

                adSlot.removeAllViews()
                adView?.destroy()
                adLoadedSuccessfully = false
                currentAdUnitId = cleanUnitId

                try {
                    val newAd = AdView(this@MainActivity).apply {
                        adUnitId = cleanUnitId
                        setAdSize(AdSize.BANNER)
                        layoutParams = FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.WRAP_CONTENT,
                            FrameLayout.LayoutParams.WRAP_CONTENT,
                            Gravity.CENTER_HORIZONTAL
                        )
                        adListener = object : AdListener() {
                            override fun onAdLoaded() {
                                adLoadedSuccessfully = true
                                if (System.currentTimeMillis() >= adDismissedUntilMs) {
                                    adContainer.visibility = View.VISIBLE
                                    pushSafeAreaInsetsToWeb(webView)
                                }
                            }

                            override fun onAdFailedToLoad(error: LoadAdError) {
                                adLoadedSuccessfully = false
                                adContainer.visibility = View.GONE
                                pushSafeAreaInsetsToWeb(webView)
                            }
                        }
                    }
                    adView = newAd
                    adSlot.addView(newAd)
                    newAd.loadAd(AdRequest.Builder().build())
                } catch (_: Throwable) {
                    adLoadedSuccessfully = false
                    adContainer.visibility = View.GONE
                    pushSafeAreaInsetsToWeb(webView)
                }
            }
        }

        @JavascriptInterface
        fun setThemeMode(isDark: Boolean) {
            runOnUiThread {
                try {
                    val bg = Color.parseColor(if (isDark) "#070C0A" else "#F1F7F4")
                    window.decorView.setBackgroundColor(bg)
                    rootContainer?.setBackgroundColor(bg)
                    webView?.setBackgroundColor(bg)
                    val controller = WindowCompat.getInsetsController(window, window.decorView)
                    controller.isAppearanceLightStatusBars = !isDark
                    controller.isAppearanceLightNavigationBars = !isDark
                } catch (_: Throwable) {
                }
            }
        }

${KOTLIN_OTA_BRIDGE_METHODS}
    }

${KOTLIN_OTA_HELPER_METHODS}

    override fun onResume() {
        super.onResume()
        try {
            webView?.onResume()
            adView?.resume()
        } catch (_: Throwable) {
        }
    }

    override fun onPause() {
        try {
            adView?.pause()
            webView?.onPause()
        } catch (_: Throwable) {
        }
        super.onPause()
    }

    override fun onDestroy() {
        try {
            adView?.destroy()
        } catch (_: Throwable) {
        }
        adView = null
        try {
            printWebView?.destroy()
        } catch (_: Throwable) {
        }
        printWebView = null
        try {
            webView?.destroy()
        } catch (_: Throwable) {
        }
        webView = null
        super.onDestroy()
    }
}
`;
}

export async function generateAndroidProjectZip(
  options: AndroidExportOptions = {}
): Promise<Blob> {
  const zip = new JSZip();
  const mode = options.mode ?? 'offline-bundle';
  const rawUrl = (options.appUrl || '').trim().replace(/\/+$/, '');
  const useBundledAssets =
    mode === 'offline-bundle' ||
    (!rawUrl.startsWith('https://') && !rawUrl.startsWith('http://'));

  const targetUrl = useBundledAssets
    ? 'https://appassets.androidplatform.net/index.html'
    : rawUrl;

  const rawAppId = (options.adMobAppId || '').trim();
  const hasNativeAdMob = /^ca-app-pub-[0-9]+~[0-9]+$/.test(rawAppId);

  const fetchedPublicAssets = new Map<string, ArrayBuffer>();
  await Promise.all(
    PUBLIC_ASSET_PATHS.map(async (assetPath) => {
      try {
        const res = await fetch(assetPath);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          fetchedPublicAssets.set(assetPath, buf);
        }
      } catch {
        // Optional static icon
      }
    })
  );

  if (useBundledAssets) {
    const entries = Object.entries(webSourceLoaders);
    await Promise.all(
      entries.map(async ([filePath, loader]) => {
        const content = await loader();
        const relative = filePath.replace(/^\/+/, '');
        zip.file(`web/${relative}`, content);
      })
    );

    zip.file(
      'web/src/utils/androidProjectExporter.ts',
      `export interface AndroidExportOptions {
  mode?: 'offline-bundle' | 'remote-url';
  appUrl?: string;
  adMobAppId?: string;
}

export const ANDROID_APK_WORKFLOW_YAML = ${JSON.stringify(ANDROID_APK_WORKFLOW_YAML)};

export function getDefaultAndroidAppUrl(): string {
  return '';
}

export async function generateAndroidProjectZip(
  _options: AndroidExportOptions = {}
): Promise<Blob> {
  return new Blob();
}
`
    );

    for (const [assetPath, buf] of fetchedPublicAssets.entries()) {
      zip.file(`web/public/${assetPath.replace(/^\/+/, '')}`, buf);
    }
  }

  zip.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "HisabBondhu"
include(":app")
`
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`
  );

  zip.file(
    'gradle/wrapper/gradle-wrapper.properties',
    `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`
  );

  zip.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`
  );

  const adMobDependency = hasNativeAdMob
    ? `    implementation("com.google.android.gms:play-services-ads:23.6.0")\n`
    : '';

  zip.file(
    'app/build.gradle.kts',
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${ANDROID_PACKAGE}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${ANDROID_PACKAGE}"
        minSdk = 24
        targetSdk = 34
        versionCode = ${APP_VERSION_CODE}
        versionName = "${APP_VERSION_NAME}"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            val hasReleaseKey = !System.getenv("KEYSTORE_PATH").isNullOrBlank()
            signingConfig = if (hasReleaseKey) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
${adMobDependency}    testImplementation("junit:junit:4.13.2")
}
`
  );

  zip.file(
    'app/proguard-rules.pro',
    `-keepattributes JavascriptInterface
-keep class ${ANDROID_PACKAGE}.MainActivity { *; }
-keep class ${ANDROID_PACKAGE}.MainActivity$AndroidBridge { *; }
-keepclassmembers class ${ANDROID_PACKAGE}.** {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class ${ANDROID_PACKAGE}.domain.** { *; }
`
  );

  const adMobMetaData = hasNativeAdMob
    ? `        <meta-data
            android:name="com.google.android.gms.ads.APPLICATION_ID"
            android:value="${rawAppId}" />\n`
    : '';

  zip.file(
    'app/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission
        android:name="android.permission.WRITE_EXTERNAL_STORAGE"
        android:maxSdkVersion="28" />

    <queries>
        <intent>
            <action android:name="android.intent.action.DIAL" />
            <data android:scheme="tel" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="smsto" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="হিসাব বন্ধু"
        android:supportsRtl="false"
        android:usesCleartextTraffic="true"
        android:theme="@style/AppTheme">
${adMobMetaData}        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize|screenLayout"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`
  );

  zip.file(
    'app/src/main/res/values/colors.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#007A33</color>
    <color name="app_bg">#070C0A</color>
</resources>
`
  );

  zip.file(
    'app/src/main/res/values/styles.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/app_bg</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>
</resources>
`
  );

  zip.file(
    'app/src/main/res/values-v35/styles.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/app_bg</item>
    </style>
</resources>
`
  );

  const icon512 = fetchedPublicAssets.get('/pwa-512x512.png') || fetchedPublicAssets.get('/app-logo.png');
  const icon192 = fetchedPublicAssets.get('/pwa-192x192.png') || icon512;
  const icon180 = fetchedPublicAssets.get('/apple-touch-icon.png') || icon192;

  if (icon512 && icon192 && icon180) {
    zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', icon512);
    zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png', icon512);
    zip.file('app/src/main/res/mipmap-xxhdpi/ic_launcher.png', icon192);
    zip.file('app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png', icon192);
    zip.file('app/src/main/res/mipmap-xhdpi/ic_launcher.png', icon192);
    zip.file('app/src/main/res/mipmap-xhdpi/ic_launcher_round.png', icon192);
    zip.file('app/src/main/res/mipmap-hdpi/ic_launcher.png', icon180);
    zip.file('app/src/main/res/mipmap-hdpi/ic_launcher_round.png', icon180);
    zip.file('app/src/main/res/mipmap-mdpi/ic_launcher.png', icon180);
    zip.file('app/src/main/res/mipmap-mdpi/ic_launcher_round.png', icon180);
  } else {
    const fallbackIconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp"
    android:height="48dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <path
        android:fillColor="#007A33"
        android:pathData="M0,0 h512 v512 h-512 z" />
    <path
        android:fillColor="#17211B"
        android:strokeColor="#00D084"
        android:strokeWidth="14"
        android:pathData="M168,112 h176 a32,32 0 0 1 32,32 v224 a32,32 0 0 1 -32,32 h-176 a32,32 0 0 1 -32,-32 v-224 a32,32 0 0 1 32,-32 z" />
</vector>
`;
    zip.file('app/src/main/res/mipmap-anydpi/ic_launcher.xml', fallbackIconXml);
    zip.file('app/src/main/res/mipmap-anydpi/ic_launcher_round.xml', fallbackIconXml);
  }

  zip.file(
    `app/src/main/java/com/hisabbondhu/domain/LedgerEngine.kt`,
    `package ${ANDROID_PACKAGE}.domain

data class LedgerTxn(
    val transactionId: String,
    val transactionType: String,
    val amountPoisha: Long,
    val transactionDate: String,
    val createdTimestamp: Long,
    val status: String
)

data class BalanceResult(
    val bakiPoisha: Long,
    val advancePoisha: Long,
    val totalBakiPoisha: Long,
    val totalJomaPoisha: Long
)

object LedgerEngine {
    fun computeBalance(transactions: List<LedgerTxn>): BalanceResult {
        val active = transactions
            .filter { it.status != "CANCELLED" }
            .sortedWith(compareBy({ it.transactionDate }, { it.createdTimestamp }, { it.transactionId }))

        var baki = 0L
        var advance = 0L
        var totalBaki = 0L
        var totalJoma = 0L

        for (txn in active) {
            val amount = txn.amountPoisha.coerceAtLeast(0L)
            if (txn.transactionType == "BAKI") {
                totalBaki += amount
                if (advance > 0L) {
                    if (advance >= amount) {
                        advance -= amount
                    } else {
                        baki += (amount - advance)
                        advance = 0L
                    }
                } else {
                    baki += amount
                }
            } else if (txn.transactionType == "JOMA") {
                totalJoma += amount
                if (baki > 0L) {
                    if (baki >= amount) {
                        baki -= amount
                    } else {
                        advance += (amount - baki)
                        baki = 0L
                    }
                } else {
                    advance += amount
                }
            }
        }

        return BalanceResult(
            bakiPoisha = baki.coerceAtLeast(0L),
            advancePoisha = advance.coerceAtLeast(0L),
            totalBakiPoisha = totalBaki,
            totalJomaPoisha = totalJoma
        )
    }
}
`
  );

  zip.file(
    `app/src/test/java/com/hisabbondhu/LedgerEngineTest.kt`,
    `package ${ANDROID_PACKAGE}

import ${ANDROID_PACKAGE}.domain.LedgerEngine
import ${ANDROID_PACKAGE}.domain.LedgerTxn
import org.junit.Assert.assertEquals
import org.junit.Test

class LedgerEngineTest {
    @Test
    fun testBaki520ThenJoma30Equals490() {
        val list = listOf(
            LedgerTxn("1", "BAKI", 52000L, "2026-12-01", 1L, "ACTIVE"),
            LedgerTxn("2", "JOMA", 3000L, "2026-12-01", 2L, "ACTIVE")
        )
        val res = LedgerEngine.computeBalance(list)
        assertEquals(49000L, res.bakiPoisha)
        assertEquals(0L, res.advancePoisha)
    }

    @Test
    fun testAdvanceAdjustmentFlow() {
        val list = listOf(
            LedgerTxn("1", "BAKI", 10000L, "2026-12-01", 1L, "ACTIVE"),
            LedgerTxn("2", "JOMA", 30000L, "2026-12-01", 2L, "ACTIVE"),
            LedgerTxn("3", "BAKI", 15000L, "2026-12-02", 3L, "ACTIVE")
        )
        val res = LedgerEngine.computeBalance(list)
        assertEquals(0L, res.bakiPoisha)
        assertEquals(5000L, res.advancePoisha)
    }
}
`
  );

  zip.file(
    `app/src/main/java/com/hisabbondhu/MainActivity.kt`,
    hasNativeAdMob
      ? buildMainActivityWithAdMob(useBundledAssets, targetUrl)
      : buildMainActivityPureWebView(useBundledAssets, targetUrl)
  );

  zip.file(
    '.github/workflows/android-apk.yml',
    ANDROID_APK_WORKFLOW_YAML
  );

  zip.file(
    'README.md',
    `# হিসাব বন্ধু – HisabBondhu (v${APP_VERSION_NAME})

Package ID: \`${ANDROID_PACKAGE}\` (Build Mode: ${useBundledAssets ? 'Offline Bundled Assets' : safeText(targetUrl)}, Native AdMob: ${hasNativeAdMob ? 'Enabled' : 'Disabled — Pure WebView'})

## নতুন করে APK তৈরির নিয়ম (গুরুত্বপূর্ণ)
1. GitHub-এ **নতুন একটি খালি Public Repository** তৈরি করুন (অথবা পুরনো রিপোজিটরির ফাইল আপডেট করুন)।
2. এই ZIP ফাইলটি সরাসরি Repository-র মূল ফোল্ডারে আপলোড করুন (অথবা **Unzip** করে \`app\`, \`web\`, \`.github\`, \`build.gradle.kts\` ফাইলগুলো আপলোড করুন)—GitHub Actions স্বয়ংক্রিয়ভাবে ZIP আনজিপ করে নেয়।
3. **Actions** ট্যাব থেকে \`Build HisabBondhu APK v${APP_VERSION_NAME}\` চালান এবং \`HisabBondhu-v${APP_VERSION_NAME}-APK\` ডাউনলোড করুন (Releases পাতায় \`HisabBondhu-OTA.zip\` স্বয়ংক্রিয়ভাবে তৈরি হবে)।
4. ফোনে অ্যাপটি ইনস্টল করে চালু করুন।
`
  );

  return await zip.generateAsync({ type: 'blob' });
}

function safeText(v: string): string {
  return v.replace(/`/g, '');
}
